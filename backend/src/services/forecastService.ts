import { env } from '../config/env';
import { DemandHistory } from '../models/DemandHistory';
import { InventoryItem, IInventoryItem } from '../models/InventoryItem';
import { StockForecast, IStockForecast, IDailyForecastPoint } from '../models/StockForecast';
import { ForecastHorizonDays } from '../types/inventory';
import { emitInventoryEvent } from './socketService';

function computeBaselineFallback(
  item: IInventoryItem,
  history: Array<{ date: string; quantityConsumed: number }>,
  horizonDays: ForecastHorizonDays,
  reasonNote?: string
): Omit<IStockForecast, '_id' | 'id'> {
  const now = new Date();
  const n = history.length;

  if (n < 7) {
    const avg =
      n > 0
        ? history.reduce((acc, p) => acc + p.quantityConsumed, 0) / n
        : item.averageDailyDemand || 10;
    const dailyVal = Number(Math.max(1, avg).toFixed(2));
    const start = n > 0 ? new Date(history[n - 1].date) : now;
    const dailySeries: IDailyForecastPoint[] = [];
    for (let i = 1; i <= horizonDays; i++) {
      const d = new Date(start.getTime() + i * 86400000);
      dailySeries.push({
        date: d.toISOString().slice(0, 10),
        predictedDemand: dailyVal,
        confidenceLow: Number(Math.max(0, dailyVal * 0.75).toFixed(2)),
        confidenceHigh: Number((dailyVal * 1.25).toFixed(2)),
      });
    }

    return {
      productId: item.productId,
      warehouseId: item.warehouseId,
      forecastPeriodDays: horizonDays,
      predictedDailyDemand: dailyVal,
      totalPredictedDemand: Number((dailyVal * horizonDays).toFixed(2)),
      confidenceLow: Number((dailyVal * 0.75).toFixed(2)),
      confidenceHigh: Number((dailyVal * 1.25).toFixed(2)),
      dailySeries,
      modelName: 'Baseline Moving Average (Insufficient History)',
      baselineModelName: 'Moving Average',
      dataSufficiency: 'insufficient_baseline_used',
      dataWarning: `Only ${n} days of demand history available (< 28 days required for ML). Using baseline average.`,
      lastTrainedAt: now,
    };
  }

  // Evaluate Exponential Smoothing (alpha = 0.35) against held-out tail
  const alpha = 0.35;
  const testSize = Math.max(5, Math.round(n * 0.2));
  const splitIdx = Math.max(3, n - testSize);
  let level = history[0].quantityConsumed;
  for (let i = 1; i < splitIdx; i++) {
    level = alpha * history[i].quantityConsumed + (1 - alpha) * level;
  }

  let absErr = 0;
  let sqErr = 0;
  let testActualSum = 0;
  const testCount = n - splitIdx;

  for (let i = splitIdx; i < n; i++) {
    const actual = history[i].quantityConsumed;
    const err = actual - level;
    absErr += Math.abs(err);
    sqErr += err * err;
    testActualSum += actual;
    level = alpha * actual + (1 - alpha) * level;
  }

  const mae = Number((absErr / Math.max(1, testCount)).toFixed(3));
  const rmse = Number(Math.sqrt(sqErr / Math.max(1, testCount)).toFixed(3));
  const meanTest = testActualSum / Math.max(1, testCount) || 1;
  const forecastErrorPct = Number(((mae / meanTest) * 100).toFixed(2));

  const dailyVal = Number(Math.max(1, level).toFixed(2));
  const band = Math.max(1.5, 1.64 * rmse);
  const lastDate = new Date(history[n - 1].date);
  const dailySeries: IDailyForecastPoint[] = [];

  for (let i = 1; i <= horizonDays; i++) {
    const d = new Date(lastDate.getTime() + i * 86400000);
    dailySeries.push({
      date: d.toISOString().slice(0, 10),
      predictedDemand: dailyVal,
      confidenceLow: Number(Math.max(0, dailyVal - band).toFixed(2)),
      confidenceHigh: Number((dailyVal + band).toFixed(2)),
    });
  }

  return {
    productId: item.productId,
    warehouseId: item.warehouseId,
    forecastPeriodDays: horizonDays,
    predictedDailyDemand: dailyVal,
    totalPredictedDemand: Number((dailyVal * horizonDays).toFixed(2)),
    confidenceLow: Number(Math.max(0, dailyVal - band).toFixed(2)),
    confidenceHigh: Number((dailyVal + band).toFixed(2)),
    dailySeries,
    modelName: reasonNote
      ? `Exponential Smoothing Baseline (${reasonNote})`
      : 'Exponential Smoothing Baseline (alpha=0.35)',
    baselineModelName: 'Exponential Smoothing Baseline (alpha=0.35)',
    mae,
    rmse,
    baselineMae: mae,
    baselineRmse: rmse,
    forecastErrorPct,
    dataSufficiency: n >= 28 ? 'sufficient' : 'insufficient_baseline_used',
    dataWarning:
      n < 28
        ? `Historical demand has ${n} days (< 28 days required for Random Forest). Using evaluated Exponential Smoothing baseline.`
        : reasonNote,
    lastTrainedAt: now,
  };
}

export async function runForecastForItem(
  item: IInventoryItem,
  horizonDays: ForecastHorizonDays = 14
): Promise<IStockForecast> {
  const history = await DemandHistory.findSeries(item.productId, item.warehouseId, 90);
  let payload: Omit<IStockForecast, '_id' | 'id'> | null = null;

  if (env.mlServiceUrl) {
    try {
      const res = await fetch(`${env.mlServiceUrl.replace(/\/$/, '')}/forecast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: item.productId,
          warehouse_id: item.warehouseId,
          horizon_days: horizonDays,
          fallback_daily_demand: item.averageDailyDemand,
          history: history.map((h) => ({
            date: h.date,
            quantity_consumed: h.quantityConsumed,
            orders_count: h.ordersCount,
          })),
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const data = (await res.json()) as any;
        payload = {
          productId: item.productId,
          warehouseId: item.warehouseId,
          forecastPeriodDays: horizonDays,
          predictedDailyDemand: Number(data.predicted_daily_demand),
          totalPredictedDemand: Number(data.total_predicted_demand),
          confidenceLow: Number(data.confidence_low),
          confidenceHigh: Number(data.confidence_high),
          dailySeries: (data.daily_series || []).map((pt: any) => ({
            date: pt.date,
            predictedDemand: Number(pt.predicted_demand),
            confidenceLow: Number(pt.confidence_low),
            confidenceHigh: Number(pt.confidence_high),
          })),
          modelName: String(data.model_name),
          baselineModelName: String(data.baseline_model_name),
          mae: data.mae !== null && data.mae !== undefined ? Number(data.mae) : undefined,
          rmse: data.rmse !== null && data.rmse !== undefined ? Number(data.rmse) : undefined,
          baselineMae:
            data.baseline_mae !== null && data.baseline_mae !== undefined
              ? Number(data.baseline_mae)
              : undefined,
          baselineRmse:
            data.baseline_rmse !== null && data.baseline_rmse !== undefined
              ? Number(data.baseline_rmse)
              : undefined,
          forecastErrorPct:
            data.forecast_error_pct !== null && data.forecast_error_pct !== undefined
              ? Number(data.forecast_error_pct)
              : undefined,
          dataSufficiency: data.data_sufficiency,
          dataWarning: data.data_warning || undefined,
          lastTrainedAt: new Date(data.last_trained_at || Date.now()),
        };
      }
    } catch {
      // Fallback cleanly to evaluated baseline if ML microservice is not running
    }
  }

  if (!payload) {
    payload = computeBaselineFallback(
      item,
      history,
      horizonDays,
      'Node Statistical Fallback — Python ML Service Offline'
    );
  }

  const saved = await StockForecast.upsert(payload);
  emitInventoryEvent('inventory:forecastUpdated', item.warehouseId, {
    productId: item.productId,
    forecast: saved,
  });
  return saved;
}

export async function runForecastsForAll(options: {
  warehouseId?: string;
  warehouseIds?: string[];
  productId?: string;
  horizons?: ForecastHorizonDays[];
} = {}): Promise<IStockForecast[]> {
  const items = await InventoryItem.findAll({
    warehouseId: options.warehouseId,
    warehouseIds: options.warehouseIds,
  });
  const targetItems = options.productId
    ? items.filter((i) => i.productId.toUpperCase() === options.productId!.toUpperCase())
    : items;
  const horizons = options.horizons || [7, 14, 30];

  const results: IStockForecast[] = [];
  for (const item of targetItems) {
    for (const h of horizons) {
      results.push(await runForecastForItem(item, h));
    }
  }
  return results;
}
