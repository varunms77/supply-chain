import { InventoryItem } from '../models/InventoryItem';
import { StockForecast } from '../models/StockForecast';
import {
  computeStockProjection,
  getIncomingShipmentsForItem,
} from './stockoutService';
import { runForecastForItem } from './forecastService';

export interface WhatIfSimulationInput {
  productId: string;
  warehouseId: string;
  demandIncreasePct?: number;
  shipmentDelayDays?: number;
  supplierCannotDeliver?: boolean;
  stockDecreasePct?: number;
}

export async function runWhatIfSimulation(input: WhatIfSimulationInput) {
  const item = await InventoryItem.findByProductAndWarehouse(
    input.productId,
    input.warehouseId
  );
  if (!item) {
    throw Object.assign(
      new Error(`Inventory item "${input.productId}" not found in warehouse "${input.warehouseId}".`),
      { statusCode: 404 }
    );
  }

  let forecasts = await StockForecast.find({
    productId: item.productId,
    warehouseId: item.warehouseId,
    horizonDays: 14,
  });
  let forecast = forecasts[0];
  if (!forecast) {
    forecast = await runForecastForItem(item, 14);
  }

  const { projections } = await getIncomingShipmentsForItem(item);

  const baseline = computeStockProjection({
    item,
    forecastDailyDemand: forecast.predictedDailyDemand || item.averageDailyDemand,
    incomingProjections: projections,
  });

  const demandMult = 1 + (input.demandIncreasePct ?? 0) / 100;
  const stockMult = Math.max(0, 1 - (input.stockDecreasePct ?? 0) / 100);
  const extraDelayDays = input.shipmentDelayDays ?? 0;
  const ignoreIncoming = Boolean(input.supplierCannotDeliver);

  const simulated = computeStockProjection({
    item,
    forecastDailyDemand: forecast.predictedDailyDemand || item.averageDailyDemand,
    incomingProjections: projections,
    demandMultiplier: demandMult,
    extraDelayDays,
    stockMultiplier: stockMult,
    ignoreIncoming,
  });

  const additionalReorderRequirement = Math.max(
    0,
    simulated.recommendedReorderQty - baseline.recommendedReorderQty
  );

  const actions: string[] = [];
  if (simulated.recommendedReorderQty > 0) {
    actions.push(
      `Place expedited replenishment order for ${simulated.recommendedReorderQty} ${item.unit} (${additionalReorderRequirement} additional over baseline).`
    );
  }
  if (input.supplierCannotDeliver) {
    actions.push(
      'Activate secondary paper supplier from approved vendor pool due to simulated primary supplier disruption.'
    );
  }
  if (simulated.daysUntilStockout !== null && simulated.daysUntilStockout <= item.leadTimeDays) {
    actions.push(
      `Transfer safety buffer from nearby distribution hub before day ${simulated.daysUntilStockout} stockout.`
    );
  }
  if (actions.length === 0) {
    actions.push('Current safety stock absorbs the simulated stress scenario without stockout.');
  }

  return {
    simulated: true,
    note: 'SIMULATED WHAT-IF OUTCOME — Actual operational inventory records were NOT modified.',
    scenario: {
      demandIncreasePct: input.demandIncreasePct ?? 0,
      shipmentDelayDays: extraDelayDays,
      supplierCannotDeliver: ignoreIncoming,
      stockDecreasePct: input.stockDecreasePct ?? 0,
    },
    baseline: {
      availableStock: baseline.availableStock,
      forecastDailyDemand: baseline.forecastDailyDemand,
      riskLevel: baseline.riskLevel,
      daysUntilStockout: baseline.daysUntilStockout,
      estimatedStockoutDate: baseline.predictedStockoutDate,
      recommendedReorderQty: baseline.recommendedReorderQty,
    },
    simulatedOutcome: {
      predictedStockLevel: simulated.availableStock,
      forecastDailyDemand: simulated.forecastDailyDemand,
      riskLevel: simulated.riskLevel,
      daysUntilStockout: simulated.daysUntilStockout,
      estimatedStockoutDate: simulated.predictedStockoutDate,
      shortageQuantity: simulated.shortageBeforeReplenishment,
      recommendedReorderQty: simulated.recommendedReorderQty,
      additionalReorderRequirement,
      recommendedCorrectiveAction: actions.join(' '),
      projectedSeries: simulated.projectedSeries,
    },
  };
}
