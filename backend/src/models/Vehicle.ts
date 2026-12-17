import mongoose, { Schema, Document } from 'mongoose';

export interface IVehicle extends Document {
  vehicleId: string;
  registration: string;
  vehicleType: string;
  capacityBoxes: number;
  status: 'available' | 'in_use' | 'maintenance';
  createdAt: Date;
  updatedAt: Date;
}

const VehicleSchema = new Schema<IVehicle>(
  {
    vehicleId: { type: String, required: true, unique: true, trim: true },
    registration: { type: String, required: true, unique: true, trim: true },
    vehicleType: { type: String, required: true, trim: true, default: 'Box Truck (26ft)' },
    capacityBoxes: { type: Number, required: true, min: 1, default: 1000 },
    status: { type: String, enum: ['available', 'in_use', 'maintenance'], default: 'available' },
  },
  { timestamps: true }
);

export const Vehicle = mongoose.model<IVehicle>('Vehicle', VehicleSchema);
