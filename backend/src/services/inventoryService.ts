import { InventoryItem, IInventoryItem } from '../models/InventoryItem';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { DemandHistory } from '../models/DemandHistory';
import { ReorderRecommendation } from '../models/ReorderRecommendation';
import { ReplenishmentRequest } from '../models/ReplenishmentRequest';
import { StockAlert } from '../models/StockAlert';
import { Supplier } from '../models/Supplier';
import { Shipment } from '../models/Shipment';
import { UserRole } from '../types/shipment';
import { InventoryTransactionType } from '../types/inventory';
import { evaluateInventoryItemRisk, StockoutEvaluation } from './stockoutService';
import { runForecastForItem } from './forecastService';
import { emitInventoryEvent } from './socketService';

export function assertWarehouseAccess(
  user: { role: UserRole; warehouseIds?: string[] },
  warehouseId: string
): void {
  if (user.role === 'warehouse_operator') {
    const allowed = user.warehouseIds || [];
    if (!allowed.includes(warehouseId)) {
      throw Object.assign(
        new Error(
          `Forbidden: warehouse operator is only authorized for warehouses [${allowed.join(', ')}].`
        ),
        { statusCode: 403 }
      );
    }
  }
}

export async function listInventoryWithEvaluations(filters: {
  warehouseIds?: string[];
  warehouseId?: string;
  category?: string;
  stockStatus?: string;
  search?: string;
  sortOrder?: 'asc' | 'desc';
}) {
  const items = await InventoryItem.findAll({
    warehouseIds: filters.warehouseIds,
    warehouseId: filters.warehouseId,
    category: filters.category,
    search: filters.search,
    sortOrder: filters.sortOrder,
  });

  const enriched: Array<IInventoryItem & { evaluation: StockoutEvaluation }> = [];
  for (const item of items) {
    const { evaluation } = await evaluateInventoryItemRisk(item, {
      generateAlertsAndRecs: false,
    });
    if (
      filters.stockStatus &&
      filters.stockStatus !== 'ALL' &&
      evaluation.riskLevel !== filters.stockStatus
    ) {
      continue;
    }
    enriched.push({ ...item, evaluation });
  }

  return enriched;
}

export async function getInventoryStats(warehouseIds?: string[]) {
  const enriched = await listInventoryWithEvaluations({ warehouseIds });

  const totalProducts = enriched.length;
  const totalAvailableStock = enriched.reduce((sum, i) => sum + i.availableStock, 0);
  const lowStockItems = enriched.filter(
    (i) =>
      i.evaluation.riskLevel === 'At Risk' ||
      i.evaluation.riskLevel === 'Watchlist' ||
      i.availableStock <= i.reorderLevel
  ).length;
  const criticalStockItems = enriched.filter(
    (i) =>
      i.evaluation.riskLevel === 'Critical' ||
      i.evaluation.riskLevel === 'Out of Stock'
  ).length;
  const predictedStockouts = enriched.filter(
    (i) => i.evaluation.daysUntilStockout !== null && i.evaluation.daysUntilStockout <= 14
  ).length;
  const incomingInventory = enriched.reduce(
    (sum, i) => sum + i.evaluation.incomingStock,
    0
  );

  return {
    totalProducts,
    totalAvailableStock,
    lowStockItems,
    criticalStockItems,
    predictedStockouts,
    incomingInventory,
  };
}

export async function createInventoryProduct(
  input: {
    productId?: string;
    productName: string;
    paperType: string;
    paperSize: string;
    productCategory: string;
    sku: string;
    unit?: string;
    warehouseId: string;
    currentStock: number;
    reservedStock?: number;
    reorderLevel: number;
    safetyStock: number;
    leadTimeDays: number;
    averageDailyDemand: number;
    supplierIds?: string[];
  },
  actor: { name: string; role: UserRole; warehouseIds?: string[] }
) {
  assertWarehouseAccess(actor, input.warehouseId);

  const productId =
    input.productId?.trim() ||
    `PRD-${input.sku.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase()}`;

  const item = await InventoryItem.create({
    productId,
    productName: input.productName,
    paperType: input.paperType,
    paperSize: input.paperSize,
    productCategory: input.productCategory,
    sku: input.sku,
    unit: input.unit || 'boxes',
    warehouseId: input.warehouseId,
    currentStock: input.currentStock,
    reservedStock: input.reservedStock ?? 0,
    reorderLevel: input.reorderLevel,
    safetyStock: input.safetyStock,
    leadTimeDays: input.leadTimeDays,
    averageDailyDemand: input.averageDailyDemand,
    supplierIds: input.supplierIds || [],
    lastRestockedAt: new Date(),
  });

  await InventoryTransaction.create({
    productId: item.productId,
    sku: item.sku,
    warehouseId: item.warehouseId,
    type: 'adjustment',
    quantityDelta: item.currentStock,
    previousStock: 0,
    newStock: item.currentStock,
    reason: 'Initial inventory product onboarding',
    performedBy: actor.name,
    performedByRole: actor.role,
  });

  await runForecastForItem(item, 14);
  const { evaluation } = await evaluateInventoryItemRisk(item, {
    generateAlertsAndRecs: true,
  });

  emitInventoryEvent('inventory:updated', item.warehouseId, {
    item,
    evaluation,
  });

  return { item, evaluation };
}

export async function recordInventoryTransaction(
  input: {
    productId: string;
    warehouseId: string;
    type: Extract<
      InventoryTransactionType,
      'receipt' | 'consumption' | 'adjustment' | 'reservation' | 'release'
    >;
    quantity: number;
    reason: string;
    referenceId?: string;
    idempotencyKey?: string;
  },
  actor: { name: string; role: UserRole; warehouseIds?: string[] }
) {
  assertWarehouseAccess(actor, input.warehouseId);

  if (input.idempotencyKey) {
    const existingTx = await InventoryTransaction.findByIdempotencyKey(input.idempotencyKey);
    if (existingTx) {
      const existingItem = await InventoryItem.findByProductAndWarehouse(
        input.productId,
        input.warehouseId
      );
      return { item: existingItem, transaction: existingTx, duplicate: true };
    }
  }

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

  let nextCurrent = item.currentStock;
  let nextReserved = item.reservedStock;
  let delta = input.quantity;
  const previousStock = item.currentStock;

  if (input.type === 'receipt') {
    if (input.quantity <= 0) {
      throw Object.assign(new Error('Receipt quantity must be positive.'), { statusCode: 400 });
    }
    nextCurrent += input.quantity;
  } else if (input.type === 'consumption') {
    if (input.quantity <= 0) {
      throw Object.assign(new Error('Consumption quantity must be positive.'), { statusCode: 400 });
    }
    if (input.quantity > item.currentStock) {
      throw Object.assign(
        new Error(`Insufficient physical stock (${item.currentStock}) for consumption of ${input.quantity}.`),
        { statusCode: 400 }
      );
    }
    nextCurrent -= input.quantity;
    delta = -input.quantity;
    nextReserved = Math.min(nextReserved, nextCurrent);

    // Record consumption in DemandHistory
    await DemandHistory.upsertDaily({
      productId: item.productId,
      warehouseId: item.warehouseId,
      date: new Date().toISOString().slice(0, 10),
      quantityConsumed: input.quantity,
      ordersCount: 1,
      source: 'transaction',
      increment: true,
    });
  } else if (input.type === 'adjustment') {
    nextCurrent = item.currentStock + input.quantity;
    if (nextCurrent < 0) {
      throw Object.assign(new Error('Stock adjustment cannot result in negative inventory.'), {
        statusCode: 400,
      });
    }
    nextReserved = Math.min(nextReserved, nextCurrent);
  } else if (input.type === 'reservation') {
    if (input.quantity <= 0 || input.quantity > item.availableStock) {
      throw Object.assign(
        new Error(`Cannot reserve ${input.quantity}; available stock is ${item.availableStock}.`),
        { statusCode: 400 }
      );
    }
    nextReserved += input.quantity;
  } else if (input.type === 'release') {
    if (input.quantity <= 0 || input.quantity > item.reservedStock) {
      throw Object.assign(
        new Error(`Cannot release ${input.quantity}; reserved stock is ${item.reservedStock}.`),
        { statusCode: 400 }
      );
    }
    nextReserved -= input.quantity;
    delta = -input.quantity;
  }

  const updatedItem = (await InventoryItem.updateFields(item.id, {
    currentStock: nextCurrent,
    reservedStock: nextReserved,
    lastRestockedAt: input.type === 'receipt' ? new Date() : item.lastRestockedAt,
  }))!;

  const transaction = await InventoryTransaction.create({
    productId: item.productId,
    sku: item.sku,
    warehouseId: item.warehouseId,
    type: input.type,
    quantityDelta: delta,
    previousStock,
    newStock: nextCurrent,
    reason: input.reason,
    referenceType: input.referenceId ? 'manual_or_shipment' : 'manual',
    referenceId: input.referenceId,
    idempotencyKey: input.idempotencyKey,
    performedBy: actor.name,
    performedByRole: actor.role,
  });

  if (input.type === 'consumption') {
    await runForecastForItem(updatedItem, 14);
  }

  const { evaluation } = await evaluateInventoryItemRisk(updatedItem, {
    generateAlertsAndRecs: true,
    triggerReason: `Stock ${input.type}: ${input.reason}`,
  });

  emitInventoryEvent('inventory:updated', updatedItem.warehouseId, {
    item: updatedItem,
    evaluation,
    transaction,
  });

  return { item: updatedItem, transaction, evaluation, duplicate: false };
}

export async function confirmShipmentReceipt(
  input: {
    shipmentId: string;
    receivedQuantity: number;
    warehouseId?: string;
    notes?: string;
  },
  actor: { name: string; role: UserRole; warehouseIds?: string[] }
) {
  const shipment = await Shipment.findByIdentifier(input.shipmentId);
  if (!shipment) {
    throw Object.assign(new Error(`Shipment "${input.shipmentId}" not found.`), {
      statusCode: 404,
    });
  }

  if (shipment.currentStatus !== 'Delivered') {
    throw Object.assign(
      new Error(
        `Shipment ${shipment.shipmentId} is "${shipment.currentStatus}". Warehouse receiving confirmation requires status "Delivered".`
      ),
      { statusCode: 400 }
    );
  }

  const targetWarehouseId =
    input.warehouseId || shipment.destination?.warehouseId || 'WH-BLR-01';
  assertWarehouseAccess(actor, targetWarehouseId);

  const idempotencyKey = `receipt:${shipment.shipmentId}`;
  const existing = await InventoryTransaction.findByIdempotencyKey(idempotencyKey);
  if (existing) {
    const existingItem = await InventoryItem.findByProductAndWarehouse(
      existing.productId,
      targetWarehouseId
    );
    return {
      duplicate: true,
      transaction: existing,
      item: existingItem,
      message: `Receiving for ${shipment.shipmentId} was already confirmed (idempotent guard).`,
    };
  }

  let item = await InventoryItem.findByProductNameAndWarehouse(
    shipment.product.name,
    targetWarehouseId,
    shipment.product.sku
  );

  if (!item) {
    item = await InventoryItem.create({
      productId: `PRD-${shipment.product.sku || shipment.shipmentId}`,
      productName: shipment.product.name,
      paperType: shipment.product.paperType,
      paperSize: 'Standard',
      productCategory: shipment.product.category,
      sku: shipment.product.sku || `SKU-${shipment.shipmentId}`,
      unit: shipment.unit || 'boxes',
      warehouseId: targetWarehouseId,
      currentStock: 0,
      reservedStock: 0,
      reorderLevel: 50,
      safetyStock: 25,
      leadTimeDays: 4,
      averageDailyDemand: 15,
      supplierIds: shipment.supplier?.supplierId ? [shipment.supplier.supplierId] : [],
      incomingQuantity: shipment.quantity,
    });
  }

  const previousStock = item.currentStock;
  const newCurrent = previousStock + input.receivedQuantity;
  const nextIncoming = Math.max(0, item.incomingQuantity - shipment.quantity);

  const updatedItem = (await InventoryItem.updateFields(item.id, {
    currentStock: newCurrent,
    incomingQuantity: nextIncoming,
    lastRestockedAt: new Date(),
  }))!;

  const transaction = await InventoryTransaction.create({
    productId: updatedItem.productId,
    sku: updatedItem.sku,
    warehouseId: updatedItem.warehouseId,
    type: 'receipt',
    quantityDelta: input.receivedQuantity,
    previousStock,
    newStock: newCurrent,
    reason:
      input.notes ||
      `Warehouse receiving confirmed for ${shipment.shipmentId} (expected ${shipment.quantity}, received ${input.receivedQuantity})`,
    referenceType: 'shipment',
    referenceId: shipment.shipmentId,
    idempotencyKey,
    performedBy: actor.name,
    performedByRole: actor.role,
  });

  // Alert if received quantity differs from expected shipment quantity
  if (input.receivedQuantity !== shipment.quantity) {
    const alert = await StockAlert.create({
      productId: updatedItem.productId,
      sku: updatedItem.sku,
      productName: updatedItem.productName,
      warehouseId: updatedItem.warehouseId,
      shipmentId: shipment.shipmentId,
      alertType: 'receiving_discrepancy',
      severity: 'warning',
      title: `Receiving Discrepancy on ${shipment.shipmentId}`,
      description: `Expected ${shipment.quantity} ${shipment.unit} of ${updatedItem.productName} at ${updatedItem.warehouseId}, confirmed ${input.receivedQuantity} ${shipment.unit}.`,
    });
    emitInventoryEvent('inventory:lowStock', updatedItem.warehouseId, { alert });
  }

  const { evaluation } = await evaluateInventoryItemRisk(updatedItem, {
    generateAlertsAndRecs: true,
    triggerReason: `Receiving confirmed for ${shipment.shipmentId}`,
  });

  emitInventoryEvent('inventory:shipmentReceived', updatedItem.warehouseId, {
    shipmentId: shipment.shipmentId,
    item: updatedItem,
    transaction,
    evaluation,
  });
  emitInventoryEvent('inventory:updated', updatedItem.warehouseId, {
    item: updatedItem,
    evaluation,
  });

  return {
    duplicate: false,
    transaction,
    item: updatedItem,
    evaluation,
  };
}

export async function approveReorderRecommendation(
  idOrRecId: string,
  payload: {
    approvedQuantity?: number;
    supplierId?: string;
    notes?: string;
  },
  actor: { name: string; role: UserRole }
) {
  const rec = await ReorderRecommendation.findByIdentifier(idOrRecId);
  if (!rec) {
    throw Object.assign(new Error('Reorder recommendation not found.'), { statusCode: 404 });
  }
  if (rec.status !== 'pending') {
    throw Object.assign(
      new Error(`Recommendation ${rec.recommendationId} is already "${rec.status}".`),
      { statusCode: 400 }
    );
  }

  const qty = payload.approvedQuantity ?? rec.recommendedQuantity;
  if (qty <= 0) {
    throw Object.assign(new Error('Approved reorder quantity must be greater than zero.'), {
      statusCode: 400,
    });
  }

  let supplierId = payload.supplierId || rec.preferredSupplierId;
  let supplierName = rec.preferredSupplierName;
  if (payload.supplierId) {
    const sup = await Supplier.findOne({ supplierId: payload.supplierId });
    if (!sup) {
      throw Object.assign(new Error(`Supplier "${payload.supplierId}" not found.`), {
        statusCode: 404,
      });
    }
    supplierId = sup.supplierId;
    supplierName = sup.name;
  }

  const item = await InventoryItem.findByProductAndWarehouse(rec.productId, rec.warehouseId);

  const reqDoc = await ReplenishmentRequest.create({
    recommendationId: rec.recommendationId,
    productId: rec.productId,
    sku: rec.sku,
    productName: rec.productName,
    warehouseId: rec.warehouseId,
    supplierId,
    supplierName,
    quantity: qty,
    unit: item?.unit || 'boxes',
    status: 'approved',
    approvedBy: actor.name,
    notes: payload.notes || `Approved recommendation ${rec.recommendationId}`,
  });

  const updatedRec = await ReorderRecommendation.updateReview(rec.id, {
    status: 'approved',
    approvedQuantity: qty,
    preferredSupplierId: supplierId,
    preferredSupplierName: supplierName,
    reviewedBy: actor.name,
    reviewNotes: payload.notes,
    replenishmentRequestId: reqDoc.requestId,
  });

  emitInventoryEvent('inventory:reorderApproved', rec.warehouseId, {
    recommendation: updatedRec,
    replenishmentRequest: reqDoc,
  });

  return { recommendation: updatedRec, replenishmentRequest: reqDoc };
}

export async function rejectReorderRecommendation(
  idOrRecId: string,
  payload: { notes?: string },
  actor: { name: string }
) {
  const rec = await ReorderRecommendation.findByIdentifier(idOrRecId);
  if (!rec) {
    throw Object.assign(new Error('Reorder recommendation not found.'), { statusCode: 404 });
  }
  if (rec.status !== 'pending') {
    throw Object.assign(
      new Error(`Recommendation ${rec.recommendationId} is already "${rec.status}".`),
      { statusCode: 400 }
    );
  }

  const updatedRec = await ReorderRecommendation.updateReview(rec.id, {
    status: 'rejected',
    reviewedBy: actor.name,
    reviewNotes: payload.notes || 'Rejected by administrator',
  });

  emitInventoryEvent('inventory:updated', rec.warehouseId, {
    recommendation: updatedRec,
  });

  return updatedRec;
}
