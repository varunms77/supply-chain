from datetime import datetime, timedelta, timezone
from typing import List, Optional

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error

app = FastAPI(
    title="PaperFlow AI — Demand Forecasting ML Service",
    version="2.0.0",
    description="Scikit-learn RandomForestRegressor + Exponential Smoothing/Moving Average baseline with held-out MAE/RMSE evaluation.",
)


class DemandPoint(BaseModel):
    date: str
    quantity_consumed: float = Field(ge=0)
    orders_count: int = Field(default=1, ge=0)


class ForecastRequest(BaseModel):
    product_id: str
    warehouse_id: str
    horizon_days: int = Field(default=14, ge=1, le=60)
    history: List[DemandPoint]
    fallback_daily_demand: float = Field(default=15.0, ge=0)


class DailyForecastPoint(BaseModel):
    date: str
    predicted_demand: float
    confidence_low: float
    confidence_high: float


class ForecastResponse(BaseModel):
    product_id: str
    warehouse_id: str
    forecast_period_days: int
    predicted_daily_demand: float
    total_predicted_demand: float
    confidence_low: float
    confidence_high: float
    daily_series: List[DailyForecastPoint]
    model_name: str
    baseline_model_name: str
    mae: Optional[float]
    rmse: Optional[float]
    baseline_mae: Optional[float]
    baseline_rmse: Optional[float]
    forecast_error_pct: Optional[float]
    data_sufficiency: str
    data_warning: Optional[str]
    last_trained_at: str


def exponential_smoothing_series(values: np.ndarray, alpha: float = 0.35) -> np.ndarray:
    if len(values) == 0:
        return np.array([])
    preds = np.zeros_like(values, dtype=float)
    level = float(values[0])
    preds[0] = level
    for i in range(1, len(values)):
        preds[i] = level
        level = alpha * float(values[i]) + (1.0 - alpha) * level
    return preds


def build_feature_matrix(df: pd.DataFrame) -> pd.DataFrame:
    feat = pd.DataFrame(index=df.index)
    feat["day_of_week"] = df["dt"].dt.dayofweek
    feat["is_weekend"] = (df["dt"].dt.dayofweek >= 5).astype(int)
    feat["day_of_month"] = df["dt"].dt.day
    feat["trend_idx"] = np.arange(len(df), dtype=float)
    feat["lag_1"] = df["y"].shift(1).bfill()
    feat["lag_7"] = df["y"].shift(7).bfill()
    feat["rolling_7"] = df["y"].shift(1).rolling(window=7, min_periods=1).mean().bfill()
    feat["rolling_14"] = df["y"].shift(1).rolling(window=14, min_periods=1).mean().bfill()
    feat["orders_rolling_7"] = (
        df["orders_count"].shift(1).rolling(window=7, min_periods=1).mean().bfill()
    )
    return feat


@app.get("/health")
def health():
    return {"status": "ok", "service": "paperflow-ml-forecaster", "version": "2.0.0"}


@app.post("/forecast", response_model=ForecastResponse)
def forecast(req: ForecastRequest):
    now_iso = datetime.now(timezone.utc).isoformat()
    horizon = req.horizon_days

    if not req.history or len(req.history) < 7:
        base_val = (
            float(np.mean([p.quantity_consumed for p in req.history]))
            if req.history
            else float(req.fallback_daily_demand)
        )
        base_val = max(1.0, round(base_val, 2))
        start_dt = (
            pd.to_datetime(req.history[-1].date)
            if req.history
            else pd.Timestamp(datetime.now(timezone.utc).date())
        )
        series = []
        for step in range(1, horizon + 1):
            d = (start_dt + timedelta(days=step)).strftime("%Y-%m-%d")
            low = round(max(0.0, base_val * 0.75), 2)
            high = round(base_val * 1.25, 2)
            series.append(
                DailyForecastPoint(
                    date=d,
                    predicted_demand=base_val,
                    confidence_low=low,
                    confidence_high=high,
                )
            )
        return ForecastResponse(
            product_id=req.product_id,
            warehouse_id=req.warehouse_id,
            forecast_period_days=horizon,
            predicted_daily_demand=base_val,
            total_predicted_demand=round(base_val * horizon, 2),
            confidence_low=round(base_val * 0.75, 2),
            confidence_high=round(base_val * 1.25, 2),
            daily_series=series,
            model_name="Baseline Moving Average (Insufficient History)",
            baseline_model_name="Moving Average",
            mae=None,
            rmse=None,
            baseline_mae=None,
            baseline_rmse=None,
            forecast_error_pct=None,
            data_sufficiency="insufficient_baseline_used",
            data_warning=f"Only {len(req.history)} days of demand history available (minimum 28 days required for ML training). Using baseline average.",
            last_trained_at=now_iso,
        )

    df = pd.DataFrame(
        [
            {
                "dt": pd.to_datetime(p.date),
                "y": float(p.quantity_consumed),
                "orders_count": float(p.orders_count),
            }
            for p in req.history
        ]
    ).sort_values("dt").reset_index(drop=True)

    n = len(df)
    test_size = max(5, int(round(n * 0.2)))
    if n - test_size < 7:
        test_size = max(2, n // 4)

    train_df = df.iloc[: n - test_size].copy()
    test_df = df.iloc[n - test_size :].copy()

    # 1. Baseline: Exponential Smoothing (alpha=0.35) evaluated on held-out test tail
    alpha = 0.35
    level = float(train_df["y"].iloc[0])
    for val in train_df["y"].iloc[1:]:
        level = alpha * float(val) + (1.0 - alpha) * level

    baseline_test_preds = []
    temp_level = level
    for actual in test_df["y"]:
        baseline_test_preds.append(temp_level)
        temp_level = alpha * float(actual) + (1.0 - alpha) * temp_level

    baseline_mae = float(mean_absolute_error(test_df["y"], baseline_test_preds))
    baseline_rmse = float(root_mean_squared_error(test_df["y"], baseline_test_preds))

    use_ml = n >= 28
    chosen_model_name = "Exponential Smoothing Baseline (alpha=0.35)"
    chosen_mae = baseline_mae
    chosen_rmse = baseline_rmse
    data_sufficiency = "sufficient" if use_ml else "insufficient_baseline_used"
    data_warning = (
        None
        if use_ml
        else f"Historical demand has {n} days (< 28 days required for Random Forest). Using evaluated Exponential Smoothing baseline."
    )

    rf_model: Optional[RandomForestRegressor] = None
    if use_ml:
        X_all = build_feature_matrix(df)
        X_train = X_all.iloc[: n - test_size]
        y_train = df["y"].iloc[: n - test_size]
        X_test = X_all.iloc[n - test_size :]
        y_test = df["y"].iloc[n - test_size :]

        rf_eval = RandomForestRegressor(
            n_estimators=120,
            max_depth=8,
            min_samples_leaf=2,
            random_state=42,
        )
        rf_eval.fit(X_train, y_train)
        rf_preds = rf_eval.predict(X_test)
        rf_mae = float(mean_absolute_error(y_test, rf_preds))
        rf_rmse = float(root_mean_squared_error(y_test, rf_preds))

        if rf_rmse <= baseline_rmse * 1.1:
            rf_model = RandomForestRegressor(
                n_estimators=150,
                max_depth=8,
                min_samples_leaf=2,
                random_state=42,
            )
            rf_model.fit(X_all, df["y"])
            chosen_model_name = "Random Forest Regressor (Scikit-learn)"
            chosen_mae = rf_mae
            chosen_rmse = rf_rmse
        else:
            chosen_model_name = "Exponential Smoothing Baseline (Beat RF on held-out RMSE)"
            chosen_mae = baseline_mae
            chosen_rmse = baseline_rmse

    # Generate future horizon predictions recursively
    history_y = list(df["y"].astype(float))
    history_orders = list(df["orders_count"].astype(float))
    last_dt = df["dt"].iloc[-1]
    mean_orders = float(np.mean(history_orders[-7:])) if history_orders else 1.0

    # Latest smoothed level for baseline fallback
    full_level = float(history_y[0])
    for v in history_y[1:]:
        full_level = alpha * v + (1.0 - alpha) * full_level

    # Uncertainty band derived directly from held-out RMSE (1.64 * RMSE ~ 90% interval)
    band = max(1.5, 1.64 * chosen_rmse)
    daily_series: List[DailyForecastPoint] = []

    for step in range(1, horizon + 1):
        next_dt = last_dt + timedelta(days=step)
        if rf_model is not None:
            lag_1 = history_y[-1]
            lag_7 = history_y[-7] if len(history_y) >= 7 else history_y[0]
            rolling_7 = float(np.mean(history_y[-7:]))
            rolling_14 = float(np.mean(history_y[-14:]))
            row = pd.DataFrame(
                [
                    {
                        "day_of_week": next_dt.dayofweek,
                        "is_weekend": int(next_dt.dayofweek >= 5),
                        "day_of_month": next_dt.day,
                        "trend_idx": float(n + step - 1),
                        "lag_1": lag_1,
                        "lag_7": lag_7,
                        "rolling_7": rolling_7,
                        "rolling_14": rolling_14,
                        "orders_rolling_7": mean_orders,
                    }
                ]
            )
            pred = max(0.0, float(rf_model.predict(row)[0]))
        else:
            # Mild weekday factor from historical data if available
            weekday_means = df.groupby(df["dt"].dt.dayofweek)["y"].mean()
            overall_mean = float(df["y"].mean()) or 1.0
            wf = float(weekday_means.get(next_dt.dayofweek, overall_mean)) / overall_mean
            pred = max(0.0, full_level * (0.7 + 0.3 * wf))

        history_y.append(pred)
        low = max(0.0, pred - band)
        high = pred + band
        daily_series.append(
            DailyForecastPoint(
                date=next_dt.strftime("%Y-%m-%d"),
                predicted_demand=round(pred, 2),
                confidence_low=round(low, 2),
                confidence_high=round(high, 2),
            )
        )

    avg_pred = float(np.mean([p.predicted_demand for p in daily_series]))
    total_pred = float(np.sum([p.predicted_demand for p in daily_series]))
    mean_actual_test = float(np.mean(test_df["y"])) or 1.0
    error_pct = round((chosen_mae / mean_actual_test) * 100.0, 2)

    return ForecastResponse(
        product_id=req.product_id,
        warehouse_id=req.warehouse_id,
        forecast_period_days=horizon,
        predicted_daily_demand=round(avg_pred, 2),
        total_predicted_demand=round(total_pred, 2),
        confidence_low=round(max(0.0, avg_pred - band), 2),
        confidence_high=round(avg_pred + band, 2),
        daily_series=daily_series,
        model_name=chosen_model_name,
        baseline_model_name="Exponential Smoothing Baseline (alpha=0.35)",
        mae=round(chosen_mae, 3),
        rmse=round(chosen_rmse, 3),
        baseline_mae=round(baseline_mae, 3),
        baseline_rmse=round(baseline_rmse, 3),
        forecast_error_pct=error_pct,
        data_sufficiency=data_sufficiency,
        data_warning=data_warning,
        last_trained_at=now_iso,
    )
