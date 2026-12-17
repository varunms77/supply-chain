import { IShipment } from '../models/Shipment';
import { InventoryItem } from '../models/InventoryItem';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { StockAlert } from '../models/StockAlert';
import { evaluateInventoryItemRisk } from './stockoutService';
import { emitInventoryEvent } from './socketService';

async function resolveTargetInventoryItem(shipment: IShipment) {
  const warehouseId = shipment.destination?.warehouseId;
  if (!warehouseId) return null;

  return InventoryItem.findByProductNameAndWarehouse(
    shipment.product.name,
    warehouseId,
    shipment.product.sku
  );
}

/**
 * Called when a Checkpoint 1 shipment is created.
 * Records expected incoming quantity on the destination warehouse inventory item
 * without adding it to physical available stock. Idempotent per shipmentId.
 */
export async function onShipmentCreatedForInventory(shipment: IShipment): Promise<void> {
  const item = await resolveTargetInventoryItem(shipment);
  if (!item) return;

  const key = `shipment_incoming_add:${shipment.shipmentId}`;
  const existing = await InventoryTransaction.findByIdempotencyKey(key);
  if (existing) return;

  const nextIncoming = item.incomingQuantity + shipment.quantity;
  const updated = (await InventoryItem.updateFields(item.id, {
    incomingQuantity: nextIncoming,
  }))!;

  await InventoryTransaction.create({
    productId: item.productId,
    sku: item.sku,
    warehouseId: item.warehouseId,
    type: 'shipment_incoming_add',
    quantityDelta: shipment.quantity,
    previousStock: item.incomingQuantity,
    newStock: nextIncoming,
    reason: `Incoming shipment ${shipment.shipmentId} scheduled for ${item.warehouseId}`,
    referenceType: 'shipment',
    referenceId: shipment.shipmentId,
    idempotencyKey: key,
    performedBy: 'Shipment Integration Engine',
    performedByRole: 'system',
  });

  const { evaluation } = await evaluateInventoryItemRisk(updated, {
    generateAlertsAndRecs: false,
  });
  emitInventoryEvent('inventory:updated', updated.warehouseId, {
    item: updated,
    evaluation,
    shipmentId: shipment.shipmentId,
  });
}

/**
 * Called when a Checkpoint 1 shipment enters transit / updates ETA / is delayed.
 * Re-evaluates stockout risk using updated estimated arrival and emits inventory alerts if exposed.
 */
export async function onShipmentDelayedOrEtaChangedForInventory(
  shipment: IShipment,
  reason?: string
): Promise<void> {
  const item = await resolveTargetInventoryItem(shipment);
  if (!item) return;

  const isDelayed =
    shipment.delayStatus === 'Delayed' || shipment.currentStatus === 'Delayed';

  if (isDelayed) {
    const alert = await StockAlert.create({
      productId: item.productId,
      sku: item.sku,
      productName: item.productName,
      warehouseId: item.warehouseId,
      shipmentId: shipment.shipmentId,
      alertType: 'shipment_delayed_impact',
      severity: 'warning',
      title: `Inbound Shipment Delayed: ${shipment.shipmentId}`,
      description: `${shipment.shipmentId} carrying ${shipment.quantity} ${shipment.unit} of ${item.productName} to ${item.warehouseId} is delayed (+${shipment.delayMinutes}m). Recalculating stockout exposure.${reason ? ` (${reason})` : ''}`,
    });
    emitInventoryEvent('inventory:stockoutRisk', item.warehouseId, {
      alert,
      shipmentId: shipment.shipmentId,
    });
  }

  const { evaluation, recommendation } = await evaluateInventoryItemRisk(item, {
    generateAlertsAndRecs: isDelayed,
    triggerReason: isDelayed
      ? `Inbound shipment ${shipment.shipmentId} delayed (+${shipment.delayMinutes}m)`
      : undefined,
  });

  emitInventoryEvent('inventory:updated', item.warehouseId, {
    item,
    evaluation,
    recommendation,
    shipmentId: shipment.shipmentId,
  });
}

/**
 * Called when a Checkpoint 1 shipment transitions to Delivered.
 * Does NOT auto-add to physical availableStock until warehouse receiving is confirmed;
 * emits a pending-receipt alert so warehouse operators confirm received quantity.
 */
export async function onShipmentDeliveredForInventory(shipment: IShipment): Promise<void> {
  const item = await resolveTargetInventoryItem(shipment);
  if (!item) return;

  const existingReceipt = await InventoryTransaction.findByIdempotencyKey(
    `receipt:${shipment.shipmentId}`
  );
  if (existingReceipt) return;

  const alert = await StockAlert.create({
    productId: item.productId,
    sku: item.sku,
    productName: item.productName,
    warehouseId: item.warehouseId,
    shipmentId: shipment.shipmentId,
    alertType: 'awaiting_receiving_confirmation',
    severity: 'info',
    title: `Awaiting Warehouse Receipt: ${shipment.shipmentId}`,
    description: `${shipment.shipmentId} arrived at ${item.warehouseId} with ${shipment.quantity} ${shipment.unit} of ${item.productName}. Confirm received quantity to add to available stock.`,
  });

  emitInventoryEvent('inventory:updated', item.warehouseId, {
    item,
    alert,
    pendingReceiptShipmentId: shipment.shipmentId,
  });
}

/**
 * Called when a Checkpoint 1 shipment is Cancelled.
 * Idempotently removes its expected incoming quantity from projected supply and re-evaluates risk.
 */
export async function onShipmentCancelledForInventory(shipment: IShipment): Promise<void> {
  const item = await resolveTargetInventoryItem(shipment);
  if (!item) return;

  const key = `shipment_incoming_remove:${shipment.shipmentId}`;
  const existing = await InventoryTransaction.findByIdempotencyKey(key);
  if (existing) return;

  const nextIncoming = Math.max(0, item.incomingQuantity - shipment.quantity);
  const updated = (await InventoryItem.updateFields(item.id, {
    incomingQuantity: nextIncoming,
  }))!;

  await InventoryTransaction.create({
    productId: item.productId,
    sku: item.sku,
    warehouseId: item.warehouseId,
    type: 'shipment_incoming_remove',
    quantityDelta: -shipment.quantity,
    previousStock: item.incomingQuantity,
    newStock: nextIncoming,
    reason: `Removed incoming supply from cancelled shipment ${shipment.shipmentId}`,
    referenceType: 'shipment',
    referenceId: shipment.shipmentId,
    idempotencyKey: key,
    performedBy: 'Shipment Integration Engine',
    performedByRole: 'system',
  });

  const { evaluation, recommendation } = await evaluateInventoryItemRisk(updated, {
    generateAlertsAndRecs: true,
    triggerReason: `Inbound shipment ${shipment.shipmentId} cancelled`,
  });

  emitInventoryEvent('inventory:updated', updated.warehouseId, {
    item: updated,
    evaluation,
    recommendation,
    shipmentId: shipment.shipmentId,
  });
}
