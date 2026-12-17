import { InventoryItem, IInventoryItem } from '../models/InventoryItem';
import { StockForecast } from '../models/StockForecast';
import { Shipment, IShipment } from '../models/Shipment';
import { Supplier } from '../models/Supplier';
import {
  ReorderRecommendation,
  IReorderRecommendation,
  ISupplierEvaluation,
} from '../models/ReorderRecommendation';
import { StockAlert } from '../models/StockAlert';
import { StockRiskLevel } from '../types/inventory';
import { runForecastForItem } from './forecastService';
import { emitInventoryEvent } from './socketService';

export interface IncomingShipmentProjection {
  shipmentId: string;
  trackingNumber: string;
  productName: string;
  quantity: number;
  status: string;
  delayStatus: string;
  delayMinutes: number;
  estimatedDelivery: string;
  daysUntilArrival: number;
}

export interface StockoutEvaluation {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  unit: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  incomingStock: number;
  reorderLevel: number;
  safetyStock: number;
  leadTimeDays: number;
  forecastDailyDemand: number;
  stockCoverageDays: number;
  riskLevel: StockRiskLevel;
  riskExplanation: string;
  predictedStockoutDate: string | null;
  daysUntilStockout: number | null;
  shortageBeforeReplenishment: number;
  reorderPoint: number;
  targetStock: number;
  recommendedReorderQty: number;
  recommendedReorderDate: string;
  expectedReplenishmentDate: string;
  incomingShipments: IncomingShipmentProjection[];
  projectedSeries: Array<{
    dayOffset: number;
    date: string;
    projectedStock: number;
    incomingArriving: number;
  }>;
}

export async function getIncomingShipmentsForItem(
  item: IInventoryItem
): Promise<{ shipments: IShipment[]; projections: IncomingShipmentProjection[] }> {
  const { shipments } = await Shipment.findMany({ limit: 100 });
  const now = Date.now();

  const matching = shipments.filter((s) => {
    if (s.currentStatus === 'Delivered' || s.currentStatus === 'Cancelled') return false;
    const sameWarehouse = s.destination?.warehouseId === item.warehouseId;
    if (!sameWarehouse) return false;
    const skuMatch =
      s.product?.sku && s.product.sku.toUpperCase() === item.sku.toUpperCase();
    const nameMatch =
      s.product?.name &&
      (s.product.name.toLowerCase() === item.productName.toLowerCase() ||
        s.product.name.toLowerCase().includes(item.productName.toLowerCase()) ||
        item.productName.toLowerCase().includes(s.product.name.toLowerCase()));
    return Boolean(skuMatch || nameMatch);
  });

  const projections: IncomingShipmentProjection[] = matching.map((s) => {
    const etaMs = new Date(s.estimatedDelivery).getTime();
    const daysUntilArrival = Math.max(0, Number(((etaMs - now) / 86400000).toFixed(1)));
    return {
      shipmentId: s.shipmentId,
      trackingNumber: s.trackingNumber,
      productName: s.product.name,
      quantity: s.quantity,
      status: s.currentStatus,
      delayStatus: s.delayStatus,
      delayMinutes: s.delayMinutes,
      estimatedDelivery: new Date(s.estimatedDelivery).toISOString(),
      daysUntilArrival,
    };
  });

  return { shipments: matching, projections };
}

export async function evaluateSuppliersForItem(
  item: IInventoryItem
): Promise<ISupplierEvaluation[]> {
  const allSuppliers = await Supplier.findAll();
  const { shipments } = await Shipment.findMany({ limit: 100 });

  const candidates =
    item.supplierIds.length > 0
      ? allSuppliers.filter((sup) => item.supplierIds.includes(sup.supplierId))
      : allSuppliers;

  const list = candidates.length > 0 ? candidates : allSuppliers;

  const evals: ISupplierEvaluation[] = list.map((sup) => {
    const supShipments = shipments.filter((s) => s.supplier?.supplierId === sup.supplierId);
    const delivered = supShipments.filter((s) => s.currentStatus === 'Delivered');
    const delayed = supShipments.filter(
      (s) => s.delayStatus === 'Delayed' || s.currentStatus === 'Delayed'
    ).length;
    const onTimeDelivered = delivered.filter(
      (s) =>
        !s.actualDelivery ||
        new Date(s.actualDelivery).getTime() <= new Date(s.expectedDelivery).getTime()
    ).length;

    const onTimeRatePct =
      delivered.length > 0
        ? Number(((onTimeDelivered / delivered.length) * 100).toFixed(1))
        : null;

    let note = `Recorded catalog reliability ${sup.reliabilityScore}%.`;
    if (supShipments.length > 0) {
      note += ` ${supShipments.length} tracked shipments (${delayed} currently/historically delayed).`;
    } else {
      note += ' No historical shipment records in current window.';
    }

    return {
      supplierId: sup.supplierId,
      name: sup.name,
      reliabilityScore: sup.reliabilityScore,
      historicalShipments: supShipments.length,
      onTimeRatePct,
      delayedShipments: delayed,
      note,
    };
  });

  return evals.sort((a, b) => {
    const scoreA = (a.onTimeRatePct ?? a.reliabilityScore) - a.delayedShipments * 5;
    const scoreB = (b.onTimeRatePct ?? b.reliabilityScore) - b.delayedShipments * 5;
    return scoreB - scoreA;
  });
}

export function computeStockProjection(params: {
  item: IInventoryItem;
  forecastDailyDemand: number;
  incomingProjections: IncomingShipmentProjection[];
  demandMultiplier?: number;
  extraDelayDays?: number;
  stockMultiplier?: number;
  ignoreIncoming?: boolean;
}): StockoutEvaluation {
  const { item } = params;
  const demandMult = params.demandMultiplier ?? 1;
  const extraDelay = params.extraDelayDays ?? 0;
  const stockMult = params.stockMultiplier ?? 1;

  const currentStock = Math.max(0, Math.round(item.currentStock * stockMult));
  const reservedStock = Math.min(currentStock, item.reservedStock);
  const availableStock = Math.max(0, currentStock - reservedStock);
  const dailyDemand = Math.max(0.5, Number((params.forecastDailyDemand * demandMult).toFixed(2)));

  const incomingList = params.ignoreIncoming
    ? []
    : params.incomingProjections.map((inc) => ({
        ...inc,
        daysUntilArrival: Number((inc.daysUntilArrival + extraDelay).toFixed(1)),
        estimatedDelivery: new Date(
          new Date(inc.estimatedDelivery).getTime() + extraDelay * 86400000
        ).toISOString(),
      }));

  const incomingTotal = incomingList.reduce((acc, s) => acc + s.quantity, 0);
  const horizon = Math.max(item.leadTimeDays + 10, 16);
  const now = new Date();

  let runningStock = availableStock;
  let daysUntilStockout: number | null = availableStock <= 0 ? 0 : null;
  let minProjectedDuringLeadTime = availableStock;
  let shortageDuringLead = 0;

  const projectedSeries: StockoutEvaluation['projectedSeries'] = [
    {
      dayOffset: 0,
      date: now.toISOString().slice(0, 10),
      projectedStock: Number(runningStock.toFixed(1)),
      incomingArriving: 0,
    },
  ];

  for (let day = 1; day <= horizon; day++) {
    const arrivingToday = incomingList
      .filter((s) => Math.max(1, Math.ceil(s.daysUntilArrival)) === day)
      .reduce((acc, s) => acc + s.quantity, 0);

    runningStock = runningStock + arrivingToday - dailyDemand;
    if (runningStock <= 0 && daysUntilStockout === null) {
      daysUntilStockout = day;
    }
    if (day <= item.leadTimeDays) {
      minProjectedDuringLeadTime = Math.min(minProjectedDuringLeadTime, runningStock);
      if (runningStock < 0) {
        shortageDuringLead = Math.max(shortageDuringLead, Math.ceil(Math.abs(runningStock)));
      }
    }

    const d = new Date(now.getTime() + day * 86400000);
    projectedSeries.push({
      dayOffset: day,
      date: d.toISOString().slice(0, 10),
      projectedStock: Number(Math.max(0, runningStock).toFixed(1)),
      incomingArriving: arrivingToday,
    });
  }

  const stockCoverageDays = Number((availableStock / dailyDemand).toFixed(1));
  const reviewPeriodDays = 7;
  const reorderPoint = Math.round(dailyDemand * item.leadTimeDays + item.safetyStock);
  const targetStock = Math.round(
    dailyDemand * reviewPeriodDays + dailyDemand * item.leadTimeDays + item.safetyStock
  );
  const recommendedReorderQty = Math.max(0, Math.round(targetStock - availableStock - incomingTotal));

  const hasDelayedIncoming = incomingList.some((s) => s.delayStatus === 'Delayed');
  let riskLevel: StockRiskLevel = 'Healthy';
  let riskExplanation = '';

  if (availableStock <= 0) {
    riskLevel = 'Out of Stock';
    riskExplanation = `Available stock is 0 ${item.unit} (${currentStock} physical minus ${reservedStock} reserved). Immediate replenishment required.`;
  } else if (daysUntilStockout !== null && daysUntilStockout <= item.leadTimeDays) {
    riskLevel = 'Critical';
    riskExplanation = `Projected stockout in ${daysUntilStockout} day(s) before ${item.leadTimeDays}-day supplier lead time completes. Available (${availableStock} ${item.unit}) covers ${stockCoverageDays} days at ${dailyDemand}/day${
      incomingTotal > 0 ? `, and ${incomingTotal} ${item.unit} incoming does not prevent the gap` : ''
    }.`;
  } else if (
    minProjectedDuringLeadTime < item.safetyStock ||
    availableStock <= reorderPoint
  ) {
    riskLevel = 'At Risk';
    riskExplanation = `Available stock (${availableStock} ${item.unit}, ${stockCoverageDays} days coverage) is at or below reorder point (${reorderPoint} ${item.unit}) or drops below safety stock (${item.safetyStock}) within lead time.`;
  } else if (
    hasDelayedIncoming ||
    stockCoverageDays <= item.leadTimeDays + 4 ||
    availableStock <= item.reorderLevel
  ) {
    riskLevel = 'Watchlist';
    riskExplanation = hasDelayedIncoming
      ? `Incoming shipment delay detected; coverage is ${stockCoverageDays} days against ${item.leadTimeDays}-day lead time.`
      : `Coverage (${stockCoverageDays} days) is nearing lead-time buffer (${item.leadTimeDays} days).`;
  } else {
    riskLevel = 'Healthy';
    riskExplanation = `Available stock (${availableStock} ${item.unit}, ${stockCoverageDays} days coverage) exceeds reorder point (${reorderPoint} ${item.unit}) with sufficient safety buffer.`;
  }

  const daysUntilReorder = Math.max(
    0,
    Math.floor((availableStock + incomingTotal - reorderPoint) / dailyDemand)
  );
  const recommendedReorderDate = new Date(now.getTime() + daysUntilReorder * 86400000);
  const expectedReplenishmentDate = new Date(
    recommendedReorderDate.getTime() + item.leadTimeDays * 86400000
  );
  const predictedStockoutDate =
    daysUntilStockout !== null
      ? new Date(now.getTime() + daysUntilStockout * 86400000).toISOString()
      : null;

  return {
    productId: item.productId,
    sku: item.sku,
    productName: item.productName,
    warehouseId: item.warehouseId,
    unit: item.unit,
    currentStock,
    reservedStock,
    availableStock,
    incomingStock: incomingTotal,
    reorderLevel: item.reorderLevel,
    safetyStock: item.safetyStock,
    leadTimeDays: item.leadTimeDays,
    forecastDailyDemand: dailyDemand,
    stockCoverageDays,
    riskLevel,
    riskExplanation,
    predictedStockoutDate,
    daysUntilStockout,
    shortageBeforeReplenishment: shortageDuringLead,
    reorderPoint,
    targetStock,
    recommendedReorderQty,
    recommendedReorderDate: recommendedReorderDate.toISOString(),
    expectedReplenishmentDate: expectedReplenishmentDate.toISOString(),
    incomingShipments: incomingList,
    projectedSeries,
  };
}

export async function evaluateInventoryItemRisk(
  item: IInventoryItem,
  options: { generateAlertsAndRecs?: boolean; triggerReason?: string } = {}
): Promise<{
  evaluation: StockoutEvaluation;
  recommendation?: IReorderRecommendation;
}> {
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
  const actualIncoming = projections.reduce((sum, p) => sum + p.quantity, 0);

  // Keep item.incomingQuantity synced with actual active shipments if mismatched
  let syncedItem = item;
  if (actualIncoming !== item.incomingQuantity) {
    const updated = await InventoryItem.updateFields(item.id, {
      incomingQuantity: actualIncoming,
    });
    if (updated) syncedItem = updated;
  }

  const evaluation = computeStockProjection({
    item: syncedItem,
    forecastDailyDemand: forecast.predictedDailyDemand || item.averageDailyDemand,
    incomingProjections: projections,
  });

  let recommendation: IReorderRecommendation | undefined;

  if (options.generateAlertsAndRecs) {
    if (
      ['At Risk', 'Critical', 'Out of Stock'].includes(evaluation.riskLevel) &&
      evaluation.recommendedReorderQty > 0
    ) {
      const supplierEvals = await evaluateSuppliersForItem(syncedItem);
      const preferred = supplierEvals[0];

      recommendation = await ReorderRecommendation.upsertPending({
        productId: syncedItem.productId,
        sku: syncedItem.sku,
        productName: syncedItem.productName,
        warehouseId: syncedItem.warehouseId,
        riskLevel: evaluation.riskLevel,
        availableStock: evaluation.availableStock,
        incomingStock: evaluation.incomingStock,
        predictedDailyDemand: evaluation.forecastDailyDemand,
        stockCoverageDays: evaluation.stockCoverageDays,
        reorderPoint: evaluation.reorderPoint,
        targetStock: evaluation.targetStock,
        recommendedQuantity: evaluation.recommendedReorderQty,
        recommendedReorderDate: new Date(evaluation.recommendedReorderDate),
        expectedReplenishmentDate: new Date(evaluation.expectedReplenishmentDate),
        preferredSupplierId: preferred?.supplierId,
        preferredSupplierName: preferred?.name,
        supplierEvaluation: supplierEvals,
        shortageRiskSummary: evaluation.riskExplanation,
        reason: options.triggerReason || evaluation.riskExplanation,
        agentExplanation: `Evaluated ${syncedItem.productName} at ${syncedItem.warehouseId}: available ${evaluation.availableStock} ${syncedItem.unit}, incoming ${evaluation.incomingStock}, forecast ${evaluation.forecastDailyDemand}/day, lead time ${syncedItem.leadTimeDays}d. Recommending ${evaluation.recommendedReorderQty} ${syncedItem.unit} from ${preferred?.name || 'preferred supplier'}.`,
      });

      emitInventoryEvent('inventory:reorderRecommended', syncedItem.warehouseId, {
        recommendation,
      });
    }

    if (evaluation.riskLevel === 'Out of Stock') {
      const alert = await StockAlert.create({
        productId: syncedItem.productId,
        sku: syncedItem.sku,
        productName: syncedItem.productName,
        warehouseId: syncedItem.warehouseId,
        alertType: 'stock_zero',
        severity: 'critical',
        title: `Out of Stock: ${syncedItem.productName}`,
        description: evaluation.riskExplanation,
      });
      emitInventoryEvent('inventory:lowStock', syncedItem.warehouseId, { alert, evaluation });
    } else if (evaluation.riskLevel === 'Critical') {
      const alert = await StockAlert.create({
        productId: syncedItem.productId,
        sku: syncedItem.sku,
        productName: syncedItem.productName,
        warehouseId: syncedItem.warehouseId,
        alertType: 'stockout_risk',
        severity: 'critical',
        title: `Critical Stockout Risk: ${syncedItem.productName}`,
        description: evaluation.riskExplanation,
      });
      emitInventoryEvent('inventory:stockoutRisk', syncedItem.warehouseId, { alert, evaluation });
    } else if (evaluation.riskLevel === 'At Risk') {
      const alert = await StockAlert.create({
        productId: syncedItem.productId,
        sku: syncedItem.sku,
        productName: syncedItem.productName,
        warehouseId: syncedItem.warehouseId,
        alertType: 'below_reorder_level',
        severity: 'warning',
        title: `Low Stock / Reorder Triggered: ${syncedItem.productName}`,
        description: evaluation.riskExplanation,
      });
      emitInventoryEvent('inventory:lowStock', syncedItem.warehouseId, { alert, evaluation });
    }
  }

  return { evaluation, recommendation };
}
