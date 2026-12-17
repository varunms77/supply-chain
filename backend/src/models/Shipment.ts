import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';
import {
  DelayStatus,
  DeliveryPriority,
  LocationSource,
  ShipmentStatus,
  TrackingMode,
} from '../types/shipment';

export interface ICoordinates {
  lat: number;
  lng: number;
}

export interface IStatusHistoryEntry {
  status: ShipmentStatus;
  timestamp: Date;
  location: string;
  coordinates?: ICoordinates;
  updatedBy: string;
  updatedByRole: string;
  notes?: string;
  isCorrection?: boolean;
}

export interface ILocationHistoryEntry {
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  source: LocationSource;
  timestamp: Date;
}

export interface IRouteCheckpoint {
  name: string;
  lat: number;
  lng: number;
  reached: boolean;
  reachedAt?: Date;
}

export interface IShipmentData {
  _id: string;
  id: string;
  shipmentId: string;
  trackingNumber: string;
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
  supplierRef?: string;
  supplier: {
    supplierId: string;
    name: string;
    contactName: string;
    phone: string;
    email?: string;
  };
  originRef?: string;
  origin: {
    warehouseId: string;
    name: string;
    code: string;
    city: string;
    state: string;
    address: string;
    coordinates: ICoordinates;
  };
  destinationRef?: string;
  destination: {
    warehouseId?: string;
    name: string;
    type: 'warehouse' | 'customer';
    city: string;
    state: string;
    address: string;
    contactName?: string;
    coordinates: ICoordinates;
  };
  vehicleRef?: string;
  vehicle: {
    vehicleId: string;
    registration: string;
    vehicleType: string;
  };
  driverRef?: string;
  driver: {
    driverId: string;
    name: string;
    phone: string;
    licenseNumber?: string;
  };
  currentStatus: ShipmentStatus;
  delayStatus: DelayStatus;
  delayMinutes: number;
  delayReason?: string;
  currentLocation: {
    lat: number;
    lng: number;
    accuracy?: number;
    speed?: number;
    heading?: number;
    source: LocationSource;
    label?: string;
    lastUpdated: Date;
  };
  dispatchDate: Date;
  expectedDelivery: Date;
  estimatedDelivery: Date;
  actualDelivery?: Date;
  trackingMode: TrackingMode;
  simulationState: {
    active: boolean;
    paused: boolean;
    waypointIndex: number;
    intervalMs: number;
    speedMultiplier: number;
    progressPercent: number;
  };
  route: {
    geometry: [number, number][];
    distanceKm: number;
    source: 'osrm' | 'demo_waypoints';
    checkpoints: IRouteCheckpoint[];
  };
  statusHistory: IStatusHistoryEntry[];
  locationHistory: ILocationHistoryEntry[];
  internalNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IShipment extends IShipmentData {
  save: () => Promise<IShipment>;
  toObject: () => IShipmentData;
}

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function hydrateDates(doc: any): IShipmentData {
  return {
    _id: doc.id,
    id: doc.id,
    shipmentId: doc.shipment_id,
    trackingNumber: doc.tracking_number,
    orderReference: doc.order_reference,
    product: doc.product,
    quantity: doc.quantity,
    unit: doc.unit,
    priority: doc.priority,
    supplierRef: doc.supplier_ref || undefined,
    supplier: doc.supplier,
    originRef: doc.origin_ref || undefined,
    origin: doc.origin,
    destinationRef: doc.destination_ref || undefined,
    destination: doc.destination,
    vehicleRef: doc.vehicle_ref || undefined,
    vehicle: doc.vehicle,
    driverRef: doc.driver_ref || undefined,
    driver: doc.driver,
    currentStatus: doc.current_status as ShipmentStatus,
    delayStatus: doc.delay_status as DelayStatus,
    delayMinutes: doc.delay_minutes,
    delayReason: doc.delay_reason || undefined,
    currentLocation: {
      ...doc.current_location,
      lastUpdated: new Date(doc.current_location?.lastUpdated || doc.updated_at),
    },
    dispatchDate: new Date(doc.dispatch_date),
    expectedDelivery: new Date(doc.expected_delivery),
    estimatedDelivery: new Date(doc.estimated_delivery),
    actualDelivery: doc.actual_delivery ? new Date(doc.actual_delivery) : undefined,
    trackingMode: doc.tracking_mode as TrackingMode,
    simulationState: doc.simulation_state,
    route: doc.route,
    statusHistory: (doc.status_history || []).map((e: any) => ({
      ...e,
      timestamp: new Date(e.timestamp),
    })),
    locationHistory: (doc.location_history || []).map((e: any) => ({
      ...e,
      timestamp: new Date(e.timestamp),
    })),
    internalNotes: doc.internal_notes || undefined,
    createdAt: new Date(doc.created_at),
    updatedAt: new Date(doc.updated_at),
  };
}

function attachMethods(data: IShipmentData): IShipment {
  const obj = { ...data } as IShipment;

  Object.defineProperty(obj, 'toObject', {
    enumerable: false,
    value: () => {
      const { ...plain } = obj;
      return plain as IShipmentData;
    },
  });

  Object.defineProperty(obj, 'save', {
    enumerable: false,
    value: async () => {
      const updated = await Shipment.save(obj);
      Object.assign(obj, updated);
      return obj;
    },
  });

  return obj;
}

export interface ShipmentQueryFilters {
  driverId?: string;
  status?: string;
  delayStatus?: string;
  supplier?: string;
  destination?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export const Shipment = {
  async create(input: Omit<IShipmentData, '_id' | 'id' | 'createdAt' | 'updatedAt'>): Promise<IShipment> {
    const id = uuidv4();
    const res = await query(
      `INSERT INTO shipments (
        id, shipment_id, tracking_number, order_reference,
        product, quantity, unit, priority,
        supplier_ref, supplier, origin_ref, origin,
        destination_ref, destination, vehicle_ref, vehicle,
        driver_ref, driver, current_status, delay_status,
        delay_minutes, delay_reason, current_location,
        dispatch_date, expected_delivery, estimated_delivery, actual_delivery,
        tracking_mode, simulation_state, route,
        status_history, location_history, internal_notes
      ) VALUES (
        $1, $2, $3, $4,
        $5::jsonb, $6, $7, $8,
        $9, $10::jsonb, $11, $12::jsonb,
        $13, $14::jsonb, $15, $16::jsonb,
        $17, $18::jsonb, $19, $20,
        $21, $22, $23::jsonb,
        $24, $25, $26, $27,
        $28, $29::jsonb, $30::jsonb,
        $31::jsonb, $32::jsonb, $33
      )
      RETURNING *`,
      [
        id,
        input.shipmentId.trim(),
        input.trackingNumber.trim(),
        input.orderReference.trim(),
        JSON.stringify(input.product),
        input.quantity,
        input.unit || 'boxes',
        input.priority || 'standard',
        input.supplierRef || null,
        JSON.stringify(input.supplier),
        input.originRef || null,
        JSON.stringify(input.origin),
        input.destinationRef || null,
        JSON.stringify(input.destination),
        input.vehicleRef || null,
        JSON.stringify(input.vehicle),
        input.driverRef || null,
        JSON.stringify(input.driver),
        input.currentStatus,
        input.delayStatus,
        input.delayMinutes ?? 0,
        input.delayReason || null,
        JSON.stringify(input.currentLocation),
        input.dispatchDate,
        input.expectedDelivery,
        input.estimatedDelivery,
        input.actualDelivery || null,
        input.trackingMode || 'none',
        JSON.stringify(input.simulationState),
        JSON.stringify(input.route),
        JSON.stringify(input.statusHistory || []),
        JSON.stringify(input.locationHistory || []),
        input.internalNotes || null,
      ]
    );
    return attachMethods(hydrateDates(res.rows[0]));
  },

  async save(shipment: IShipmentData): Promise<IShipment> {
    const res = await query(
      `UPDATE shipments SET
        current_status = $2,
        delay_status = $3,
        delay_minutes = $4,
        delay_reason = $5,
        current_location = $6::jsonb,
        expected_delivery = $7,
        estimated_delivery = $8,
        actual_delivery = $9,
        tracking_mode = $10,
        simulation_state = $11::jsonb,
        route = $12::jsonb,
        status_history = $13::jsonb,
        location_history = $14::jsonb,
        internal_notes = $15,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *`,
      [
        shipment.id || shipment._id,
        shipment.currentStatus,
        shipment.delayStatus,
        shipment.delayMinutes,
        shipment.delayReason || null,
        JSON.stringify(shipment.currentLocation),
        shipment.expectedDelivery,
        shipment.estimatedDelivery,
        shipment.actualDelivery || null,
        shipment.trackingMode,
        JSON.stringify(shipment.simulationState),
        JSON.stringify(shipment.route),
        JSON.stringify(shipment.statusHistory || []),
        JSON.stringify(shipment.locationHistory || []),
        shipment.internalNotes || null,
      ]
    );
    if (!res.rows[0]) {
      throw Object.assign(new Error('Shipment not found during save'), { statusCode: 404 });
    }
    return attachMethods(hydrateDates(res.rows[0]));
  },

  async findById(id: string): Promise<IShipment | null> {
    if (!UUID_REGEX.test(id)) return null;
    const res = await query('SELECT * FROM shipments WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? attachMethods(hydrateDates(res.rows[0])) : null;
  },

  async findByIdentifier(id: string): Promise<IShipment | null> {
    if (UUID_REGEX.test(id)) {
      const byId = await Shipment.findById(id);
      if (byId) return byId;
    }
    const upper = id.trim().toUpperCase();
    const res = await query(
      'SELECT * FROM shipments WHERE UPPER(shipment_id) = $1 OR UPPER(tracking_number) = $1 LIMIT 1',
      [upper]
    );
    return res.rows[0] ? attachMethods(hydrateDates(res.rows[0])) : null;
  },

  async findByTrackingNumber(trackingNumber: string): Promise<IShipment | null> {
    const res = await query(
      'SELECT * FROM shipments WHERE UPPER(tracking_number) = $1 LIMIT 1',
      [trackingNumber.trim().toUpperCase()]
    );
    return res.rows[0] ? attachMethods(hydrateDates(res.rows[0])) : null;
  },

  async findByShipmentOrTracking(shipmentId: string, trackingNumber: string): Promise<IShipment | null> {
    const res = await query(
      'SELECT * FROM shipments WHERE shipment_id = $1 OR tracking_number = $2 LIMIT 1',
      [shipmentId, trackingNumber]
    );
    return res.rows[0] ? attachMethods(hydrateDates(res.rows[0])) : null;
  },

  async findMany(filters: ShipmentQueryFilters = {}): Promise<{
    shipments: IShipment[];
    total: number;
  }> {
    const clauses: string[] = [];
    const params: any[] = [];

    if (filters.driverId) {
      params.push(filters.driverId);
      clauses.push(`driver->>'driverId' = $${params.length}`);
    }
    if (filters.status && filters.status !== 'ALL') {
      params.push(filters.status);
      clauses.push(`current_status = $${params.length}`);
    }
    if (filters.delayStatus && filters.delayStatus !== 'ALL') {
      params.push(filters.delayStatus);
      clauses.push(`delay_status = $${params.length}`);
    }
    if (filters.supplier && filters.supplier !== 'ALL') {
      params.push(filters.supplier);
      clauses.push(`supplier->>'name' = $${params.length}`);
    }
    if (filters.destination && filters.destination !== 'ALL') {
      params.push(filters.destination);
      clauses.push(`destination->>'city' = $${params.length}`);
    }
    if (filters.dateFrom) {
      params.push(new Date(filters.dateFrom));
      clauses.push(`created_at >= $${params.length}`);
    }
    if (filters.dateTo) {
      params.push(new Date(filters.dateTo));
      clauses.push(`created_at <= $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const idx = params.length;
      clauses.push(`(
        shipment_id ILIKE $${idx}
        OR tracking_number ILIKE $${idx}
        OR order_reference ILIKE $${idx}
        OR product->>'name' ILIKE $${idx}
        OR destination->>'city' ILIKE $${idx}
        OR destination->>'name' ILIKE $${idx}
        OR vehicle->>'registration' ILIKE $${idx}
      )`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const allowedSort: Record<string, string> = {
      eta: 'estimated_delivery',
      estimatedDelivery: 'estimated_delivery',
      expectedDelivery: 'expected_delivery',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      shipmentId: 'shipment_id',
    };
    const sortCol = allowedSort[filters.sortBy || 'updatedAt'] || 'updated_at';
    const sortDir = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
    const page = Math.max(1, filters.page ?? 1);
    const offset = (page - 1) * limit;

    const countRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM shipments ${where}`,
      params
    );
    const total = parseInt(countRes.rows[0]?.cnt || '0', 10);

    const dataParams = [...params, limit, offset];
    const rowsRes = await query(
      `SELECT * FROM shipments ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${
        dataParams.length - 1
      } OFFSET $${dataParams.length}`,
      dataParams
    );

    return {
      shipments: rowsRes.rows.map((r) => attachMethods(hydrateDates(r))),
      total,
    };
  },

  async countDocuments(): Promise<number> {
    const res = await query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM shipments');
    return parseInt(res.rows[0]?.cnt || '0', 10);
  },

  async getAssignedShipmentIds(driverId?: string): Promise<string[]> {
    if (!driverId) return [];
    const res = await query<{ shipment_id: string }>(
      `SELECT shipment_id FROM shipments WHERE driver->>'driverId' = $1`,
      [driverId]
    );
    return res.rows.map((r) => r.shipment_id);
  },

  async getStatsRows(filters: { dateFrom?: string; dateTo?: string; driverId?: string }) {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters.driverId) {
      params.push(filters.driverId);
      clauses.push(`driver->>'driverId' = $${params.length}`);
    }
    if (filters.dateFrom) {
      params.push(new Date(filters.dateFrom));
      clauses.push(`created_at >= $${params.length}`);
    }
    if (filters.dateTo) {
      params.push(new Date(filters.dateTo));
      clauses.push(`created_at <= $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await query(
      `SELECT current_status, delay_status, expected_delivery, actual_delivery, estimated_delivery, created_at, dispatch_date
       FROM shipments ${where}`,
      params
    );
    return res.rows.map((r) => ({
      currentStatus: r.current_status as ShipmentStatus,
      delayStatus: r.delay_status as DelayStatus,
      expectedDelivery: new Date(r.expected_delivery),
      actualDelivery: r.actual_delivery ? new Date(r.actual_delivery) : undefined,
      estimatedDelivery: new Date(r.estimated_delivery),
      createdAt: new Date(r.created_at),
      dispatchDate: new Date(r.dispatch_date),
    }));
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM shipments');
  },
};
