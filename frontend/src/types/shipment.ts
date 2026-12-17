export const STANDARD_STATUSES = [
  'Order Created',
  'Confirmed',
  'Packed',
  'Ready for Dispatch',
  'Dispatched',
  'In Transit',
  'Arrived at Checkpoint',
  'Out for Delivery',
  'Delivered',
] as const;

export const EXCEPTION_STATUSES = [
  'Delayed',
  'On Hold',
  'Failed Delivery',
  'Cancelled',
] as const;

export const ALL_SHIPMENT_STATUSES = [
  ...STANDARD_STATUSES,
  ...EXCEPTION_STATUSES,
] as const;

export type ShipmentStatus = (typeof ALL_SHIPMENT_STATUSES)[number];
export type DelayStatus = 'On Time' | 'At Risk' | 'Delayed' | 'Delivered';
export type TrackingMode = 'none' | 'real_gps' | 'simulated';
export type DeliveryPriority = 'standard' | 'express' | 'critical';
export type UserRole = 'admin' | 'dispatcher' | 'driver';

export const VALID_STATUS_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  'Order Created': ['Confirmed', 'On Hold', 'Cancelled'],
  Confirmed: ['Packed', 'On Hold', 'Cancelled'],
  Packed: ['Ready for Dispatch', 'On Hold', 'Cancelled'],
  'Ready for Dispatch': ['Dispatched', 'On Hold', 'Cancelled'],
  Dispatched: ['In Transit', 'Delayed', 'On Hold', 'Cancelled'],
  'In Transit': ['Arrived at Checkpoint', 'Out for Delivery', 'Delayed', 'On Hold', 'Delivered'],
  'Arrived at Checkpoint': ['In Transit', 'Out for Delivery', 'Delayed', 'On Hold'],
  'Out for Delivery': ['Delivered', 'Failed Delivery', 'Delayed', 'On Hold'],
  Delivered: [],
  Delayed: ['In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'On Hold', 'Failed Delivery'],
  'On Hold': [
    'Confirmed',
    'Packed',
    'Ready for Dispatch',
    'Dispatched',
    'In Transit',
    'Arrived at Checkpoint',
    'Out for Delivery',
    'Cancelled',
  ],
  'Failed Delivery': ['Out for Delivery', 'In Transit', 'On Hold', 'Cancelled', 'Delivered'],
  Cancelled: [],
};

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface StatusHistoryEntry {
  status: ShipmentStatus;
  timestamp: string;
  location: string;
  coordinates?: Coordinates;
  updatedBy: string;
  updatedByRole: string;
  notes?: string;
  isCorrection?: boolean;
}

export interface LocationHistoryEntry {
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  source: 'real_gps' | 'simulated' | 'checkpoint' | 'origin';
  timestamp: string;
}

export interface RouteCheckpoint {
  name: string;
  lat: number;
  lng: number;
  reached: boolean;
  reachedAt?: string;
}

export interface Shipment {
  _id: string;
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
  supplier?: {
    supplierId: string;
    name: string;
    contactName: string;
    phone: string;
    email?: string;
  };
  origin: {
    warehouseId: string;
    name: string;
    code: string;
    city: string;
    state: string;
    address: string;
    coordinates: Coordinates;
  };
  destination: {
    warehouseId?: string;
    name: string;
    type: 'warehouse' | 'customer';
    city: string;
    state: string;
    address: string;
    contactName?: string;
    coordinates: Coordinates;
  };
  vehicle: {
    vehicleId: string;
    registration: string;
    vehicleType: string;
  };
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
    source: 'real_gps' | 'simulated' | 'checkpoint' | 'origin';
    label?: string;
    lastUpdated: string;
  };
  dispatchDate: string;
  expectedDelivery: string;
  estimatedDelivery: string;
  actualDelivery?: string;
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
    checkpoints: RouteCheckpoint[];
  };
  statusHistory: StatusHistoryEntry[];
  locationHistory: LocationHistoryEntry[];
  internalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicShipment {
  shipmentId: string;
  trackingNumber: string;
  product: {
    name: string;
    category: string;
    paperType: string;
  };
  quantity: number;
  unit: string;
  priority: DeliveryPriority;
  origin: {
    name: string;
    city: string;
    state: string;
    coordinates: Coordinates;
  };
  destination: {
    name: string;
    city: string;
    state: string;
    coordinates: Coordinates;
  };
  currentStatus: ShipmentStatus;
  delayStatus: DelayStatus;
  delayMinutes: number;
  currentLocation: {
    lat: number;
    lng: number;
    label?: string;
    source: 'real_gps' | 'simulated' | 'checkpoint' | 'origin';
    lastUpdated: string;
  } | null;
  dispatchDate: string;
  expectedDelivery: string;
  estimatedDelivery: string;
  actualDelivery?: string;
  trackingMode: TrackingMode;
  simulationState?: {
    active: boolean;
    paused: boolean;
    progressPercent: number;
  };
  route?: {
    geometry: [number, number][];
    distanceKm: number;
    source: 'osrm' | 'demo_waypoints';
    checkpoints: RouteCheckpoint[];
  };
  statusHistory: Array<{
    status: ShipmentStatus;
    timestamp: string;
    location: string;
  }>;
  updatedAt: string;
}

export interface DashboardStats {
  totalShipments: number;
  activeShipments: number;
  inTransit: number;
  delayed: number;
  atRisk: number;
  delivered: number;
  cancelled: number;
  onTimePercentage: number;
  statusBreakdown: Array<{ status: string; count: number }>;
  performanceSeries: Array<{
    date: string;
    onTime: number;
    delayed: number;
    active: number;
  }>;
}

export interface NotificationItem {
  _id: string;
  notificationId: string;
  title: string;
  shipmentId: string;
  trackingNumber?: string;
  description: string;
  eventType: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  read: boolean;
  timestamp: string;
}

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  driverId?: string;
}

export interface MetaResources {
  suppliers: Array<{
    supplierId: string;
    name: string;
    contactName: string;
    phone: string;
    email: string;
  }>;
  warehouses: Array<{
    warehouseId: string;
    code: string;
    name: string;
    type: 'origin' | 'destination' | 'hub';
    city: string;
    state: string;
    address: string;
    coordinates: Coordinates;
  }>;
  vehicles: Array<{
    vehicleId: string;
    registration: string;
    vehicleType: string;
    capacityBoxes: number;
  }>;
  drivers: Array<{
    driverId: string;
    name: string;
    phone: string;
    licenseNumber: string;
  }>;
}
