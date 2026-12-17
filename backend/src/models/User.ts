import mongoose, { Schema, Document } from 'mongoose';
import { UserRole } from '../types/shipment';

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  driverId?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['admin', 'dispatcher', 'driver'], required: true, default: 'dispatcher' },
    driverId: { type: String, trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

UserSchema.index({ role: 1 });

export const User = mongoose.model<IUser>('User', UserSchema);
