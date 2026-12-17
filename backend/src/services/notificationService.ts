import { v4 as uuidv4 } from 'uuid';
import { Notification, NotificationSeverity, INotification } from '../models/Notification';
import { IShipment } from '../models/Shipment';
import { emitNotificationEvent, emitShipmentEvent } from './socketService';

export async function createAndEmitNotification(params: {
  title: string;
  shipment: IShipment;
  description: string;
  eventType: string;
  severity: NotificationSeverity;
  alsoEmitAlert?: boolean;
}): Promise<INotification> {
  const doc = await Notification.create({
    notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
    title: params.title,
    shipmentId: params.shipment.shipmentId,
    shipmentObjectId: params.shipment._id,
    trackingNumber: params.shipment.trackingNumber,
    description: params.description,
    eventType: params.eventType,
    severity: params.severity,
    read: false,
    timestamp: new Date(),
  });

  emitNotificationEvent(doc.toObject(), params.shipment.driver?.driverId);

  if (params.alsoEmitAlert) {
    emitShipmentEvent('shipment:alert', params.shipment, {
      alert: {
        title: params.title,
        description: params.description,
        severity: params.severity,
        timestamp: doc.timestamp,
      },
    });
  }

  return doc;
}
