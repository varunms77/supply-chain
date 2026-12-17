import mongoose, { Schema, Document } from 'mongoose';

export interface ISupplier extends Document {
  supplierId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  paperSpecialties: string[];
  reliabilityScore: number;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierSchema = new Schema<ISupplier>(
  {
    supplierId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    address: { type: String, required: true, trim: true },
    paperSpecialties: { type: [String], default: [] },
    reliabilityScore: { type: Number, min: 0, max: 100, default: 96 },
  },
  { timestamps: true }
);

export const Supplier = mongoose.model<ISupplier>('Supplier', SupplierSchema);
