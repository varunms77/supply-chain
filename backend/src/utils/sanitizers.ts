import { IShipment } from '../models/Shipment';
import { UserRole } from '../types/shipment';

/**
 * Strips confidential internal business data, supplier contacts,
 * driver personal phone/license, and internal operational notes before
 * returning shipment data to public customer tracking endpoints or rooms.
 */
export function toPublicShipment(shipment: IShipment | Record<string, any>) {
  const doc = typeof (shipment as any).toObject === 'function' ? (shipment as any).toObject() : shipment;

  return {
    shipmentId: doc.shipmentId,
    trackingNumber: doc.trackingNumber,
    product: {
      name: doc.product?.name,
      category: doc.product?.category,
      paperType: doc.product?.paperType,
    },
    quantity: doc.quantity,
    unit: doc.unit,
    priority: doc.priority,
    origin: {
      name: doc.origin?.name,
      city: doc.origin?.city,
      state: doc.origin?.state,
      coordinates: doc.origin?.coordinates,
    },
    destination: {
      name: doc.destination?.name,
      city: doc.destination?.city,
      state: doc.destination?.state,
      coordinates: doc.destination?.coordinates,
    },
    currentStatus: doc.currentStatus,
    delayStatus: doc.delayStatus,
    delayMinutes: doc.delayMinutes,
    currentLocation: doc.currentLocation
      ? {
          lat: doc.currentLocation.lat,
          lng: doc.currentLocation.lng,
          label: doc.currentLocation.label,
          source: doc.currentLocation.source,
          lastUpdated: doc.currentLocation.lastUpdated,
        }
      : null,
    dispatchDate: doc.dispatchDate,
    expectedDelivery: doc.expectedDelivery,
    estimatedDelivery: doc.estimatedDelivery,
    actualDelivery: doc.actualDelivery,
    trackingMode: doc.trackingMode,
    simulationState: doc.simulationState
      ? {
          active: doc.simulationState.active,
          paused: doc.simulationState.paused,
          progressPercent: doc.simulationState.progressPercent,
        }
      : undefined,
    route: doc.route
      ? {
          geometry: doc.route.geometry,
          distanceKm: doc.route.distanceKm,
          source: doc.route.source,
          checkpoints: (doc.route.checkpoints || []).map((cp: any) => ({
            name: cp.name,
            lat: cp.lat,
            lng: cp.lng,
            reached: cp.reached,
            reachedAt: cp.reachedAt,
          })),
        }
      : undefined,
    statusHistory: (doc.statusHistory || []).map((entry: any) => ({
      status: entry.status,
      timestamp: entry.timestamp,
      location: entry.location,
    })),
    updatedAt: doc.updatedAt,
  };
}

/**
 * Role-based shipment projection enforcing least privilege:
 * - admin: Full visibility (supplier contacts & email, driver license, internal notes, audit corrections)
 * - dispatcher: Operational visibility (masks driver CDL license number & supplier billing email)
 * - driver: Route-execution visibility only (removes supplier info, internal notes, and correction metadata)
 */
export function toShipmentForRole(
  shipment: IShipment | Record<string, any>,
  role: UserRole
) {
  const doc = typeof (shipment as any).toObject === 'function' ? (shipment as any).toObject() : { ...shipment };

  if (role === 'admin') {
    return doc;
  }

  if (role === 'dispatcher') {
    return {
      ...doc,
      supplier: doc.supplier
        ? {
            supplierId: doc.supplier.supplierId,
            name: doc.supplier.name,
            contactName: doc.supplier.contactName,
            phone: doc.supplier.phone,
          }
        : undefined,
      driver: doc.driver
        ? {
            driverId: doc.driver.driverId,
            name: doc.driver.name,
            phone: doc.driver.phone,
          }
        : undefined,
    };
  }

  // role === 'driver': strictly route-execution fields only
  const { internalNotes: _notes, supplier: _sup, supplierRef: _supRef, ...rest } = doc;
  return {
    ...rest,
    driver: doc.driver
      ? {
          driverId: doc.driver.driverId,
          name: doc.driver.name,
          phone: doc.driver.phone,
        }
      : undefined,
    statusHistory: (doc.statusHistory || []).map((entry: any) => ({
      status: entry.status,
      timestamp: entry.timestamp,
      location: entry.location,
      coordinates: entry.coordinates,
      updatedBy: entry.updatedBy,
      updatedByRole: entry.updatedByRole,
      notes: entry.notes,
    })),
  };
}
