import { Shipment, IShipment } from '../models/Shipment';
import { Supplier } from '../models/Supplier';
import { Warehouse } from '../models/Warehouse';
import { Vehicle } from '../models/Vehicle';
import { Driver } from '../models/Driver';
import {
  DeliveryPriority,
  LocationSource,
  ShipmentStatus,
  UserRole,
  validateStatusTransition,
} from '../types/shipment';
import { buildRouteGeometry, haversineKm } from '../utils/routeGeometry';
import { emitShipmentEvent } from './socketService';
import { createAndEmitNotification } from './notificationService';
import { evaluateAndHandleDelay } from './delayDetectionService';
import { gpsSimulationService } from './gpsSimulationService';
import {
  onShipmentCancelledForInventory,
  onShipmentCreatedForInventory,
  onShipmentDelayedOrEtaChangedForInventory,
  onShipmentDeliveredForInventory,
} from './inventoryIntegrationService';

export async function findShipmentByIdentifier(id: string): Promise<IShipment | null> {
  return Shipment.findByIdentifier(id);
}

async function generateUniqueIdentifiers(): Promise<{
  shipmentId: string;
  trackingNumber: string;
}> {
  const count = await Shipment.countDocuments();
  let seq = 1001 + count;
  while (true) {
    const shipmentId = `DM-SHP-${seq}`;
    const trackingNumber = `DM-2026-${String(seq - 1000).padStart(4, '0')}`;
    const existing = await Shipment.findByShipmentOrTracking(shipmentId, trackingNumber);
    if (!existing) {
      return { shipmentId, trackingNumber };
    }
    seq++;
  }
}

export interface CreateShipmentInput {
  orderReference: string;
  product: {
    name: string;
    category: string;
    paperType: string;
    sku?: string;
  };
  quantity: number;
  unit: string;
  priority: DeliveryPriority;
  supplierId?: string;
  supplierName?: string;
  supplierContact?: string;
  supplierPhone?: string;
  supplierEmail?: string;
  originWarehouseId?: string;
  originName?: string;
  originCity?: string;
  originState?: string;
  originAddress?: string;
  originLat?: number;
  originLng?: number;
  destinationWarehouseId?: string;
  destinationName?: string;
  destinationType?: 'warehouse' | 'customer';
  destinationCity?: string;
  destinationState?: string;
  destinationAddress?: string;
  destinationContact?: string;
  destinationLat?: number;
  destinationLng?: number;
  vehicleRegistration: string;
  vehicleType?: string;
  driverName: string;
  driverPhone: string;
  driverLicense?: string;
  dispatchDate: string;
  expectedDelivery: string;
  internalNotes?: string;
}

export async function createShipment(
  input: CreateShipmentInput,
  actor: { name: string; role: UserRole }
): Promise<IShipment> {
  const { shipmentId, trackingNumber } = await generateUniqueIdentifiers();

  // Resolve supplier
  let supplierDoc = input.supplierId
    ? await Supplier.findOne({ supplierId: input.supplierId })
    : null;
  if (!supplierDoc && input.supplierName) {
    supplierDoc = await Supplier.findOne({ name: input.supplierName });
  }

  const supplier = supplierDoc
    ? {
        supplierId: supplierDoc.supplierId,
        name: supplierDoc.name,
        contactName: input.supplierContact || supplierDoc.contactName,
        phone: input.supplierPhone || supplierDoc.phone,
        email: input.supplierEmail || supplierDoc.email,
      }
    : {
        supplierId: input.supplierId || `SUP-${Date.now().toString().slice(-4)}`,
        name: input.supplierName || 'Dunder Mifflin Paper Mill Partner',
        contactName: input.supplierContact || 'Procurement Desk',
        phone: input.supplierPhone || '+1-570-555-0190',
        email: input.supplierEmail || 'dispatch@paperpartner.com',
      };

  // Resolve origin warehouse
  const originDoc = input.originWarehouseId
    ? await Warehouse.findOne({ warehouseId: input.originWarehouseId })
    : null;

  const origin = originDoc
    ? {
        warehouseId: originDoc.warehouseId,
        name: originDoc.name,
        code: originDoc.code,
        city: originDoc.city,
        state: originDoc.state,
        address: originDoc.address,
        coordinates: originDoc.coordinates,
      }
    : {
        warehouseId: input.originWarehouseId || 'WH-BLR-01',
        name: input.originName || 'Bengaluru Central Warehouse',
        code: 'BLR-01',
        city: input.originCity || 'Bengaluru',
        state: input.originState || 'KA',
        address:
          input.originAddress ||
          'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
        coordinates: {
          lat: input.originLat ?? 13.0285,
          lng: input.originLng ?? 77.5197,
        },
      };

  // Resolve destination
  const destDoc = input.destinationWarehouseId
    ? await Warehouse.findOne({ warehouseId: input.destinationWarehouseId })
    : null;

  const destination = destDoc
    ? {
        warehouseId: destDoc.warehouseId,
        name: destDoc.name,
        type: 'warehouse' as const,
        city: destDoc.city,
        state: destDoc.state,
        address: destDoc.address,
        contactName: input.destinationContact,
        coordinates: destDoc.coordinates,
      }
    : {
        warehouseId: input.destinationWarehouseId,
        name: input.destinationName || 'Mysuru Distribution Center',
        type: input.destinationType || 'customer',
        city: input.destinationCity || 'Mysuru',
        state: input.destinationState || 'KA',
        address:
          input.destinationAddress ||
          'Hebbal Industrial Estate, Ring Road, Mysuru, Karnataka 570016',
        contactName: input.destinationContact,
        coordinates: {
          lat: input.destinationLat ?? 12.3526,
          lng: input.destinationLng ?? 76.6122,
        },
      };

  const vehicleDoc = await Vehicle.findOne({ registration: input.vehicleRegistration });
  const driverDoc = await Driver.findOne({ name: input.driverName });

  const route = await buildRouteGeometry(
    { ...origin.coordinates, city: origin.city },
    { ...destination.coordinates, city: destination.city }
  );

  const now = new Date();
  const dispatchDate = new Date(input.dispatchDate);
  const expectedDelivery = new Date(input.expectedDelivery);

  const shipment = await Shipment.create({
    shipmentId,
    trackingNumber,
    orderReference: input.orderReference,
    product: input.product,
    quantity: input.quantity,
    unit: input.unit || 'boxes',
    priority: input.priority || 'standard',
    supplierRef: supplierDoc?._id,
    supplier,
    originRef: originDoc?._id,
    origin,
    destinationRef: destDoc?._id,
    destination,
    vehicleRef: vehicleDoc?._id,
    vehicle: {
      vehicleId: vehicleDoc?.vehicleId || `VEH-${Date.now().toString().slice(-4)}`,
      registration: input.vehicleRegistration,
      vehicleType: input.vehicleType || vehicleDoc?.vehicleType || 'Box Truck (26ft)',
    },
    driverRef: driverDoc?._id,
    driver: {
      driverId: driverDoc?.driverId || `DRV-${Date.now().toString().slice(-4)}`,
      name: input.driverName,
      phone: input.driverPhone,
      licenseNumber: input.driverLicense || driverDoc?.licenseNumber,
    },
    currentStatus: 'Order Created',
    delayStatus: 'On Time',
    delayMinutes: 0,
    currentLocation: {
      lat: origin.coordinates.lat,
      lng: origin.coordinates.lng,
      source: 'origin',
      label: `${origin.name} (${origin.city}, ${origin.state})`,
      lastUpdated: now,
    },
    dispatchDate,
    expectedDelivery,
    estimatedDelivery: expectedDelivery,
    trackingMode: 'none',
    simulationState: {
      active: false,
      paused: false,
      waypointIndex: 0,
      intervalMs: 2500,
      speedMultiplier: 1,
      progressPercent: 0,
    },
    route,
    statusHistory: [
      {
        status: 'Order Created',
        timestamp: now,
        location: `${origin.name}, ${origin.city}`,
        coordinates: origin.coordinates,
        updatedBy: actor.name,
        updatedByRole: actor.role,
        notes: `Shipment created (${input.orderReference})`,
      },
    ],
    locationHistory: [
      {
        lat: origin.coordinates.lat,
        lng: origin.coordinates.lng,
        source: 'origin',
        timestamp: now,
      },
    ],
    internalNotes: input.internalNotes,
  });

  await evaluateAndHandleDelay(shipment, { save: true });
  await onShipmentCreatedForInventory(shipment).catch((err) =>
    console.error('[InventoryIntegration] create hook error:', err)
  );

  emitShipmentEvent('shipment:created', shipment);
  await createAndEmitNotification({
    title: 'New Shipment Created',
    shipment,
    description: `${shipment.shipmentId} (${shipment.product.name}, ${shipment.quantity} ${shipment.unit}) scheduled from ${origin.city} to ${destination.city}.`,
    eventType: 'shipment:created',
    severity: 'info',
  });

  return shipment;
}

export async function updateShipmentStatus(
  id: string,
  payload: {
    status: ShipmentStatus;
    location?: string;
    notes?: string;
    isCorrection?: boolean;
    correctionReason?: string;
    delayReason?: string;
  },
  actor: { name: string; role: UserRole }
): Promise<IShipment> {
  const shipment = await findShipmentByIdentifier(id);
  if (!shipment) {
    throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
  }

  const check = validateStatusTransition(shipment.currentStatus, payload.status, {
    isCorrection: payload.isCorrection,
    userRole: actor.role,
    correctionReason: payload.correctionReason,
  });

  if (!check.valid) {
    throw Object.assign(new Error(check.reason || 'Invalid status transition'), {
      statusCode: 400,
    });
  }

  const now = new Date();
  const prevStatus = shipment.currentStatus;
  shipment.currentStatus = payload.status;

  if (payload.status === 'Delivered') {
    shipment.actualDelivery = now;
    shipment.estimatedDelivery = now;
    shipment.simulationState.active = false;
    shipment.simulationState.paused = false;
    shipment.simulationState.progressPercent = 100;
    shipment.trackingMode = 'none';
    shipment.currentLocation = {
      ...shipment.currentLocation,
      lat: shipment.destination.coordinates.lat,
      lng: shipment.destination.coordinates.lng,
      label: `Delivered at ${shipment.destination.name}`,
      lastUpdated: now,
    };
    gpsSimulationService.clearTimerForShipment(shipment._id.toString());
  } else if (payload.status === 'Cancelled') {
    shipment.simulationState.active = false;
    shipment.simulationState.paused = false;
    shipment.trackingMode = 'none';
    gpsSimulationService.clearTimerForShipment(shipment._id.toString());
  } else if (payload.isCorrection && prevStatus === 'Delivered') {
    shipment.actualDelivery = undefined;
  }

  if (payload.status === 'Arrived at Checkpoint') {
    const nextCp = shipment.route?.checkpoints?.find((cp) => !cp.reached);
    if (nextCp) {
      nextCp.reached = true;
      nextCp.reachedAt = now;
      shipment.currentLocation = {
        lat: nextCp.lat,
        lng: nextCp.lng,
        source: 'checkpoint',
        label: nextCp.name,
        lastUpdated: now,
      };
    }
  }

  if (payload.delayReason) {
    shipment.delayReason = payload.delayReason;
  }

  const locationLabel =
    payload.location ||
    shipment.currentLocation?.label ||
    `${shipment.origin.city}, ${shipment.origin.state}`;

  shipment.statusHistory.push({
    status: payload.status,
    timestamp: now,
    location: locationLabel,
    coordinates: shipment.currentLocation
      ? { lat: shipment.currentLocation.lat, lng: shipment.currentLocation.lng }
      : undefined,
    updatedBy: actor.name,
    updatedByRole: actor.role,
    notes: payload.isCorrection
      ? `[ADMIN CORRECTION: ${payload.correctionReason}] ${payload.notes || ''}`.trim()
      : payload.notes,
    isCorrection: Boolean(payload.isCorrection),
  });

  await evaluateAndHandleDelay(shipment, {
    save: false,
    reason: payload.delayReason,
  });
  await shipment.save();

  emitShipmentEvent('shipment:statusUpdated', shipment, {
    previousStatus: prevStatus,
    newStatus: payload.status,
  });

  if (payload.status === 'Delivered') {
    emitShipmentEvent('shipment:delivered', shipment);
    await onShipmentDeliveredForInventory(shipment).catch((err) =>
      console.error('[InventoryIntegration] delivered hook error:', err)
    );
  } else if (payload.status === 'Cancelled') {
    await onShipmentCancelledForInventory(shipment).catch((err) =>
      console.error('[InventoryIntegration] cancelled hook error:', err)
    );
  } else if (payload.status === 'Delayed' || shipment.delayStatus === 'Delayed') {
    await onShipmentDelayedOrEtaChangedForInventory(shipment, payload.delayReason).catch((err) =>
      console.error('[InventoryIntegration] delayed hook error:', err)
    );
  } else if (['Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery'].includes(payload.status)) {
    await onShipmentDelayedOrEtaChangedForInventory(shipment).catch((err) =>
      console.error('[InventoryIntegration] transit hook error:', err)
    );
  }

  const severityMap: Partial<Record<ShipmentStatus, 'info' | 'success' | 'warning' | 'critical'>> = {
    Dispatched: 'info',
    'In Transit': 'info',
    'Arrived at Checkpoint': 'info',
    'Out for Delivery': 'info',
    Delivered: 'success',
    Delayed: 'critical',
    'Failed Delivery': 'critical',
    'On Hold': 'warning',
    Cancelled: 'warning',
  };

  await createAndEmitNotification({
    title: `Shipment ${payload.status}`,
    shipment,
    description: `${shipment.shipmentId} transitioned from ${prevStatus} to ${payload.status} (${locationLabel}).`,
    eventType: payload.status === 'Delivered' ? 'shipment:delivered' : 'shipment:statusUpdated',
    severity: severityMap[payload.status] || 'info',
    alsoEmitAlert: ['Delayed', 'Failed Delivery', 'On Hold'].includes(payload.status),
  });

  return shipment;
}

export async function updateShipmentLocation(
  id: string,
  payload: {
    lat: number;
    lng: number;
    accuracy?: number;
    speed?: number;
    heading?: number;
    source?: LocationSource;
    label?: string;
  },
  actor: { name: string; role: UserRole }
): Promise<IShipment> {
  const shipment = await findShipmentByIdentifier(id);
  if (!shipment) {
    throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
  }
  if (shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled') {
    throw Object.assign(
      new Error(`Cannot update location for ${shipment.currentStatus} shipment`),
      { statusCode: 400 }
    );
  }

  const source: LocationSource = payload.source === 'simulated' ? 'simulated' : 'real_gps';
  const prevLoc = shipment.currentLocation;
  const movedKm = prevLoc
    ? haversineKm({ lat: prevLoc.lat, lng: prevLoc.lng }, { lat: payload.lat, lng: payload.lng })
    : 0;

  const now = new Date();
  shipment.trackingMode = source === 'real_gps' ? 'real_gps' : shipment.trackingMode;
  shipment.currentLocation = {
    lat: payload.lat,
    lng: payload.lng,
    accuracy: payload.accuracy,
    speed: payload.speed,
    heading: payload.heading,
    source,
    label:
      payload.label ||
      (source === 'real_gps'
        ? `Live Driver GPS (${payload.lat.toFixed(4)}, ${payload.lng.toFixed(4)})`
        : `Simulated Position (${payload.lat.toFixed(4)}, ${payload.lng.toFixed(4)})`),
    lastUpdated: now,
  };

  shipment.locationHistory.push({
    lat: payload.lat,
    lng: payload.lng,
    accuracy: payload.accuracy,
    speed: payload.speed,
    heading: payload.heading,
    source,
    timestamp: now,
  });

  if (shipment.locationHistory.length > 250) {
    shipment.locationHistory = shipment.locationHistory.slice(-250);
  }

  // Recalculate ETA from real GPS coordinate distance
  const remainingKm = haversineKm(
    { lat: payload.lat, lng: payload.lng },
    shipment.destination.coordinates
  );
  const speedForEta = payload.speed && payload.speed > 10 ? payload.speed : 65;
  const etaMinutes = Math.max(2, Math.round((remainingKm / speedForEta) * 60));
  if (shipment.delayStatus !== 'Delayed') {
    shipment.estimatedDelivery = new Date(now.getTime() + etaMinutes * 60000);
  }

  const totalKm = Math.max(1, shipment.route?.distanceKm || haversineKm(shipment.origin.coordinates, shipment.destination.coordinates));
  shipment.simulationState.progressPercent = Math.min(
    99,
    Math.max(0, Math.round(((totalKm - remainingKm) / totalKm) * 100))
  );

  await evaluateAndHandleDelay(shipment, { save: false });
  await shipment.save();

  emitShipmentEvent('shipment:locationUpdated', shipment, {
    updatedBy: actor.name,
    isRealGps: source === 'real_gps',
    remainingKm: Number(remainingKm.toFixed(1)),
  });
  emitShipmentEvent('shipment:etaUpdated', shipment, {
    estimatedDelivery: shipment.estimatedDelivery,
  });

  // Notify if location jumped significantly (>= 25 km) on real GPS
  if (source === 'real_gps' && movedKm >= 25) {
    await createAndEmitNotification({
      title: 'Significant Location Update',
      shipment,
      description: `${shipment.shipmentId} moved ${movedKm.toFixed(1)} km via live driver GPS.`,
      eventType: 'shipment:locationUpdated',
      severity: 'info',
    });
  }

  return shipment;
}

export async function updateShipmentEta(
  id: string,
  payload: { estimatedDelivery: string; reason?: string },
  actor: { name: string; role: UserRole }
): Promise<IShipment> {
  const shipment = await findShipmentByIdentifier(id);
  if (!shipment) {
    throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
  }

  const nextEta = new Date(payload.estimatedDelivery);
  if (Number.isNaN(nextEta.getTime())) {
    throw Object.assign(new Error('Invalid estimatedDelivery timestamp'), { statusCode: 400 });
  }

  shipment.estimatedDelivery = nextEta;
  if (payload.reason) {
    shipment.delayReason = payload.reason;
  }

  await evaluateAndHandleDelay(shipment, { save: false, reason: payload.reason });

  // If ETA pushed past expected delivery and shipment is active, reflect Delayed status if appropriate
  if (
    shipment.delayStatus === 'Delayed' &&
    ['Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery'].includes(
      shipment.currentStatus
    )
  ) {
    shipment.currentStatus = 'Delayed';
    shipment.statusHistory.push({
      status: 'Delayed',
      timestamp: new Date(),
      location: shipment.currentLocation?.label || shipment.origin.city,
      coordinates: shipment.currentLocation
        ? { lat: shipment.currentLocation.lat, lng: shipment.currentLocation.lng }
        : undefined,
      updatedBy: actor.name,
      updatedByRole: actor.role,
      notes: payload.reason || `ETA revised to ${nextEta.toISOString()} (+${shipment.delayMinutes}m)`,
    });
    emitShipmentEvent('shipment:statusUpdated', shipment);
  }

  await shipment.save();
  await onShipmentDelayedOrEtaChangedForInventory(shipment, payload.reason).catch((err) =>
    console.error('[InventoryIntegration] eta hook error:', err)
  );

  emitShipmentEvent('shipment:etaUpdated', shipment, {
    estimatedDelivery: shipment.estimatedDelivery,
    delayStatus: shipment.delayStatus,
    delayMinutes: shipment.delayMinutes,
  });

  await createAndEmitNotification({
    title: 'Shipment ETA Updated',
    shipment,
    description: `${shipment.shipmentId} ETA updated to ${nextEta.toLocaleString()}.${payload.reason ? ` (${payload.reason})` : ''}`,
    eventType: 'shipment:etaUpdated',
    severity: shipment.delayStatus === 'Delayed' ? 'warning' : 'info',
  });

  return shipment;
}

export async function getDashboardStats(
  filters: { dateFrom?: string; dateTo?: string; driverId?: string } = {}
) {
  const shipments = await Shipment.getStatsRows(filters);

  const totalShipments = shipments.length;
  const deliveredList = shipments.filter((s) => s.currentStatus === 'Delivered');
  const delivered = deliveredList.length;
  const cancelled = shipments.filter((s) => s.currentStatus === 'Cancelled').length;
  const activeShipments = shipments.filter(
    (s) => !['Delivered', 'Cancelled'].includes(s.currentStatus)
  ).length;
  const inTransit = shipments.filter((s) =>
    ['Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery'].includes(s.currentStatus)
  ).length;
  const delayed = shipments.filter(
    (s) => s.delayStatus === 'Delayed' || s.currentStatus === 'Delayed'
  ).length;
  const atRisk = shipments.filter((s) => s.delayStatus === 'At Risk').length;

  const onTimeDelivered = deliveredList.filter((s) => {
    if (!s.actualDelivery || !s.expectedDelivery) return true;
    return new Date(s.actualDelivery).getTime() <= new Date(s.expectedDelivery).getTime();
  }).length;

  const onTimePercentage =
    delivered > 0
      ? Number(((onTimeDelivered / delivered) * 100).toFixed(1))
      : totalShipments > 0
      ? Number((((totalShipments - delayed) / totalShipments) * 100).toFixed(1))
      : 100;

  // Build status breakdown for charts
  const statusCounts: Record<string, number> = {};
  for (const s of shipments) {
    statusCounts[s.currentStatus] = (statusCounts[s.currentStatus] || 0) + 1;
  }

  // Delivery performance by day (last 7 days)
  const dailyMap = new Map<string, { date: string; onTime: number; delayed: number; active: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, {
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      onTime: 0,
      delayed: 0,
      active: 0,
    });
  }
  for (const s of shipments) {
    const refDate = new Date(s.expectedDelivery || s.createdAt).toISOString().slice(0, 10);
    const bucket = dailyMap.get(refDate);
    if (bucket) {
      if (s.delayStatus === 'Delayed' || s.currentStatus === 'Delayed') {
        bucket.delayed += 1;
      } else if (s.currentStatus === 'Delivered') {
        bucket.onTime += 1;
      } else {
        bucket.active += 1;
      }
    }
  }

  return {
    totalShipments,
    activeShipments,
    inTransit,
    delayed,
    atRisk,
    delivered,
    cancelled,
    onTimePercentage,
    statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
    performanceSeries: Array.from(dailyMap.values()),
  };
}
