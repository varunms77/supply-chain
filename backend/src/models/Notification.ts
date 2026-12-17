import mongoose, { Schema, Document } from 'mongoose';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface INotification extends Document {
  notificationId: string;
  title: string;
  shipmentId: string;
  shipmentObjectId?: mongoose.Types.ObjectId;
  trackingNumber?: string;
  description: string;
  eventType: string;
  severity: NotificationSeverity;
  read: boolean;
  timestamp: Date;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    notificationId: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    shipmentId: { type: String, required: true, index: true },
    shipmentObjectId: { type: Schema.Types.ObjectId, ref: 'Shipment' },
    trackingNumber: { type: String },
    description: { type: String, required: true },
    eventType: { type: String, required: true },
    severity: {
      type: String,
      enum: ['info', 'success', 'warning', 'critical'],
      default: 'info',
      index: true,
    },
    read: { type: Boolean, default: false, index: true },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

NotificationSchema.index({ timestamp: -1 });
NotificationSchema.index({ read: 1, timestamp: -1 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
