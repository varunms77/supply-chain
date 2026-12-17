import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';
import { ForecastHorizonDays } from '../types/inventory';

export interface IDailyForecastPoint {
  date: string;
  predictedDemand: number;
  confidenceLow: number;
  confidenceHigh: number;
}

export interface IStockForecast {
  _id: string;
  id: string;
  productId: string;
  warehouseId: string;
  forecastPeriodDays: ForecastHorizonDays;
  predictedDailyDemand: number;
  totalPredictedDemand: number;
  confidenceLow: number;
  confidenceHigh: number;
  dailySeries: IDailyForecastPoint[];
  modelName: string;
  baselineModelName: string;
  mae?: number;
  rmse?: number;
  baselineMae?: number;
  baselineRmse?: number;
  forecastErrorPct?: number;
  dataSufficiency: 'sufficient' | 'insufficient_baseline_used';
  dataWarning?: string;
  lastTrainedAt: Date;
}

function mapRow(row: any): IStockForecast {
  return {
    _id: row.id,
    id: row.id,
    productId: row.product_id,
    warehouseId: row.warehouse_id,
    forecastPeriodDays: Number(row.forecast_period_days) as ForecastHorizonDays,
    predictedDailyDemand: Number(row.predicted_daily_demand),
    totalPredictedDemand: Number(row.total_predicted_demand),
    confidenceLow: Number(row.confidence_low),
    confidenceHigh: Number(row.confidence_high),
    dailySeries: Array.isArray(row.daily_series) ? row.daily_series : [],
    modelName: row.model_name,
    baselineModelName: row.baseline_model_name,
    mae: row.mae !== null && row.mae !== undefined ? Number(row.mae) : undefined,
    rmse: row.rmse !== null && row.rmse !== undefined ? Number(row.rmse) : undefined,
    baselineMae:
      row.baseline_mae !== null && row.baseline_mae !== undefined
        ? Number(row.baseline_mae)
        : undefined,
    baselineRmse:
      row.baseline_rmse !== null && row.baseline_rmse !== undefined
        ? Number(row.baseline_rmse)
        : undefined,
    forecastErrorPct:
      row.forecast_error_pct !== null && row.forecast_error_pct !== undefined
        ? Number(row.forecast_error_pct)
        : undefined,
    dataSufficiency: row.data_sufficiency,
    dataWarning: row.data_warning || undefined,
    lastTrainedAt: new Date(row.last_trained_at),
  };
}

export const StockForecast = {
  async upsert(input: Omit<IStockForecast, '_id' | 'id'>): Promise<IStockForecast> {
    const id = uuidv4();
    const res = await query(
      `INSERT INTO stock_forecasts (
        id, product_id, warehouse_id, forecast_period_days,
        predicted_daily_demand, total_predicted_demand,
        confidence_low, confidence_high, daily_series,
        model_name, baseline_model_name, mae, rmse,
        baseline_mae, baseline_rmse, forecast_error_pct,
        data_sufficiency, data_warning, last_trained_at
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6,
        $7, $8, $9::jsonb,
        $10, $11, $12, $13,
        $14, $15, $16,
        $17, $18, $19
      )
      ON CONFLICT (product_id, warehouse_id, forecast_period_days) DO UPDATE SET
        predicted_daily_demand = EXCLUDED.predicted_daily_demand,
        total_predicted_demand = EXCLUDED.total_predicted_demand,
        confidence_low = EXCLUDED.confidence_low,
        confidence_high = EXCLUDED.confidence_high,
        daily_series = EXCLUDED.daily_series,
        model_name = EXCLUDED.model_name,
        baseline_model_name = EXCLUDED.baseline_model_name,
        mae = EXCLUDED.mae,
        rmse = EXCLUDED.rmse,
        baseline_mae = EXCLUDED.baseline_mae,
        baseline_rmse = EXCLUDED.baseline_rmse,
        forecast_error_pct = EXCLUDED.forecast_error_pct,
        data_sufficiency = EXCLUDED.data_sufficiency,
        data_warning = EXCLUDED.data_warning,
        last_trained_at = EXCLUDED.last_trained_at
      RETURNING *`,
      [
        id,
        input.productId,
        input.warehouseId,
        input.forecastPeriodDays,
        input.predictedDailyDemand,
        input.totalPredictedDemand,
        input.confidenceLow,
        input.confidenceHigh,
        JSON.stringify(input.dailySeries),
        input.modelName,
        input.baselineModelName,
        input.mae ?? null,
        input.rmse ?? null,
        input.baselineMae ?? null,
        input.baselineRmse ?? null,
        input.forecastErrorPct ?? null,
        input.dataSufficiency,
        input.dataWarning || null,
        input.lastTrainedAt,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async find(filters: {
    productId?: string;
    warehouseId?: string;
    warehouseIds?: string[];
    horizonDays?: number;
  } = {}): Promise<IStockForecast[]> {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters.warehouseIds) {
      if (filters.warehouseIds.length === 0) return [];
      params.push(filters.warehouseIds);
      clauses.push(`warehouse_id = ANY($${params.length}::text[])`);
    }
    if (filters.productId) {
      params.push(filters.productId);
      clauses.push(`UPPER(product_id) = UPPER($${params.length})`);
    }
    if (filters.warehouseId && filters.warehouseId !== 'ALL') {
      params.push(filters.warehouseId);
      clauses.push(`warehouse_id = $${params.length}`);
    }
    if (filters.horizonDays) {
      params.push(filters.horizonDays);
      clauses.push(`forecast_period_days = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await query(
      `SELECT * FROM stock_forecasts ${where} ORDER BY last_trained_at DESC`,
      params
    );
    return res.rows.map(mapRow);
  },
};
