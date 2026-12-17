import mongoose, { Schema, Document } from 'mongoose';
import {
  ALL_SHIPMENT_STATUSES,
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

export interface IShipment extends Document {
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
  supplierRef?: mongoose.Types.ObjectId;
  supplier: {
    supplierId: string;
    name: string;
    contactName: string;
    phone: string;
    email?: string;
  };
  originRef?: mongoose.Types.ObjectId;
  origin: {
    warehouseId: string;
    name: string;
    code: string;
    city: string;
    state: string;
    address: string;
    coordinates: ICoordinates;
  };
  destinationRef?: mongoose.Types.ObjectId;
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
  vehicleRef?: mongoose.Types.ObjectId;
  vehicle: {
    vehicleId: string;
    registration: string;
    vehicleType: string;
  };
  driverRef?: mongoose.Types.ObjectId;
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
    geometry: [number, number][]; // [lat, lng][]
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

const CoordinatesSchema = new Schema<ICoordinates>(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false }
);

const StatusHistorySchema = new Schema<IStatusHistoryEntry>(
  {
    status: { type: String, enum: ALL_SHIPMENT_STATUSES, required: true },
    timestamp: { type: Date, required: true, default: Date.now },
    location: { type: String, required: true, trim: true },
    coordinates: { type: CoordinatesSchema },
    updatedBy: { type: String, required: true, trim: true },
    updatedByRole: { type: String, required: true, default: 'admin' },
    notes: { type: String, trim: true },
    isCorrection: { type: Boolean, default: false },
  },
  { _id: false }
);

const LocationHistorySchema = new Schema<ILocationHistoryEntry>(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, min: 0 },
    speed: { type: Number, min: 0 },
    heading: { type: Number, min: 0, max: 360 },
    source: {
      type: String,
      enum: ['real_gps', 'simulated', 'checkpoint', 'origin'],
      required: true,
    },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const RouteCheckpointSchema = new Schema<IRouteCheckpoint>(
  {
    name: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    reached: { type: Boolean, default: false },
    reachedAt: { type: Date },
  },
  { _id: false }
);

const ShipmentSchema = new Schema<IShipment>(
  {
    shipmentId: { type: String, required: true, unique: true, trim: true },
    trackingNumber: { type: String, required: true, unique: true, trim: true },
    orderReference: { type: String, required: true, trim: true },
    product: {
      name: { type: String, required: true, trim: true },
      category: { type: String, required: true, trim: true },
      paperType: { type: String, required: true, trim: true },
      sku: { type: String, trim: true },
    },
    quantity: { type: Number, required: true, min: 1 },
    unit: { type: String, required: true, default: 'boxes', trim: true },
    priority: {
      type: String,
      enum: ['standard', 'express', 'critical'],
      default: 'standard',
    },
    supplierRef: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    supplier: {
      supplierId: { type: String, required: true },
      name: { type: String, required: true, trim: true },
      contactName: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      email: { type: String, trim: true },
    },
    originRef: { type: Schema.Types.ObjectId, ref: 'Warehouse' },
    origin: {
      warehouseId: { type: String, required: true },
      name: { type: String, required: true, trim: true },
      code: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      coordinates: { type: CoordinatesSchema, required: true },
    },
    destinationRef: { type: Schema.Types.ObjectId, ref: 'Warehouse' },
    destination: {
      warehouseId: { type: String },
      name: { type: String, required: true, trim: true },
      type: { type: String, enum: ['warehouse', 'customer'], default: 'warehouse' },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      contactName: { type: String, trim: true },
      coordinates: { type: CoordinatesSchema, required: true },
    },
    vehicleRef: { type: Schema.Types.ObjectId, ref: 'Vehicle' },
    vehicle: {
      vehicleId: { type: String, required: true },
      registration: { type: String, required: true, trim: true },
      vehicleType: { type: String, default: 'Box Truck' },
    },
    driverRef: { type: Schema.Types.ObjectId, ref: 'Driver' },
    driver: {
      driverId: { type: String, required: true },
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      licenseNumber: { type: String, trim: true },
    },
    currentStatus: {
      type: String,
      enum: ALL_SHIPMENT_STATUSES,
      required: true,
      default: 'Order Created',
    },
    delayStatus: {
      type: String,
      enum: ['On Time', 'At Risk', 'Delayed', 'Delivered'],
      default: 'On Time',
    },
    delayMinutes: { type: Number, default: 0 },
    delayReason: { type: String, trim: true },
    currentLocation: {
      lat: { type: Number, required: true, min: -90, max: 90 },
      lng: { type: Number, required: true, min: -180, max: 180 },
      accuracy: { type: Number },
      speed: { type: Number },
      heading: { type: Number },
      source: {
        type: String,
        enum: ['real_gps', 'simulated', 'checkpoint', 'origin'],
        default: 'origin',
      },
      label: { type: String },
      lastUpdated: { type: Date, default: Date.now },
    },
    dispatchDate: { type: Date, required: true },
    expectedDelivery: { type: Date, required: true },
    estimatedDelivery: { type: Date, required: true },
    actualDelivery: { type: Date },
    trackingMode: {
      type: String,
      enum: ['none', 'real_gps', 'simulated'],
      default: 'none',
    },
    simulationState: {
      active: { type: Boolean, default: false },
      paused: { type: Boolean, default: false },
      waypointIndex: { type: Number, default: 0 },
      intervalMs: { type: Number, default: 2500 },
      speedMultiplier: { type: Number, default: 1 },
      progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    },
    route: {
      geometry: { type: [[Number]], default: [] },
      distanceKm: { type: Number, default: 0 },
      source: { type: String, enum: ['osrm', 'demo_waypoints'], default: 'demo_waypoints' },
      checkpoints: { type: [RouteCheckpointSchema], default: [] },
    },
    statusHistory: { type: [StatusHistorySchema], default: [] },
    locationHistory: { type: [LocationHistorySchema], default: [] },
    internalNotes: { type: String },
  },
  { timestamps: true }
);

ShipmentSchema.index({ currentStatus: 1 });
ShipmentSchema.index({ delayStatus: 1 });
ShipmentSchema.index({ 'supplier.name': 1 });
ShipmentSchema.index({ 'destination.city': 1 });
ShipmentSchema.index({ expectedDelivery: 1 });
ShipmentSchema.index({ estimatedDelivery: 1 });
ShipmentSchema.index({ updatedAt: -1 });
ShipmentSchema.index({ createdAt: -1 });

export const Shipment = mongoose.model<IShipment>('Shipment', ShipmentSchema);
