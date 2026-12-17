import { IShipment } from '../models/Shipment';
import { UserRole } from '../types/shipment';

/**
 * Role-based shipment projection enforcing least privilege:
 * - admin: Full visibility (supplier contacts & email, driver license, internal notes, audit corrections)
 * - dispatcher / warehouse_operator: Operational visibility (masks driver CDL license number & supplier billing email)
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

  if (role === 'dispatcher' || role === 'warehouse_operator') {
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
