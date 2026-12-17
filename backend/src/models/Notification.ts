import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface INotification {
  _id: string;
  id: string;
  notificationId: string;
  title: string;
  shipmentId: string;
  shipmentObjectId?: string;
  trackingNumber?: string;
  description: string;
  eventType: string;
  severity: NotificationSeverity;
  read: boolean;
  timestamp: Date;
  createdAt: Date;
}

function mapNotificationRow(row: any): INotification {
  return {
    _id: row.id,
    id: row.id,
    notificationId: row.notification_id,
    title: row.title,
    shipmentId: row.shipment_id,
    shipmentObjectId: row.shipment_uuid || undefined,
    trackingNumber: row.tracking_number || undefined,
    description: row.description,
    eventType: row.event_type,
    severity: row.severity as NotificationSeverity,
    read: row.read,
    timestamp: new Date(row.timestamp),
    createdAt: new Date(row.created_at),
  };
}

export const Notification = {
  async create(input: {
    notificationId: string;
    title: string;
    shipmentId: string;
    shipmentObjectId?: string;
    trackingNumber?: string;
    description: string;
    eventType: string;
    severity: NotificationSeverity;
    read?: boolean;
    timestamp?: Date;
  }): Promise<INotification> {
    const id = uuidv4();
    const res = await query(
      `INSERT INTO notifications (
        id, notification_id, title, shipment_id, shipment_uuid, tracking_number,
        description, event_type, severity, read, timestamp
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        id,
        input.notificationId,
        input.title.trim(),
        input.shipmentId,
        input.shipmentObjectId || null,
        input.trackingNumber || null,
        input.description,
        input.eventType,
        input.severity,
        input.read ?? false,
        input.timestamp || new Date(),
      ]
    );
    return mapNotificationRow(res.rows[0]);
  },

  async insertMany(
    items: Array<{
      notificationId: string;
      title: string;
      shipmentId: string;
      shipmentObjectId?: string;
      trackingNumber?: string;
      description: string;
      eventType: string;
      severity: NotificationSeverity;
      read?: boolean;
      timestamp?: Date;
    }>
  ): Promise<INotification[]> {
    const results: INotification[] = [];
    for (const item of items) {
      results.push(await Notification.create(item));
    }
    return results;
  },

  async find(
    filter: { shipmentIds?: string[]; read?: boolean },
    limit = 40
  ): Promise<INotification[]> {
    const clauses: string[] = [];
    const params: any[] = [];

    if (filter.shipmentIds) {
      if (filter.shipmentIds.length === 0) return [];
      params.push(filter.shipmentIds);
      clauses.push(`shipment_id = ANY($${params.length}::text[])`);
    }
    if (filter.read !== undefined) {
      params.push(filter.read);
      clauses.push(`read = $${params.length}`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    const res = await query(
      `SELECT * FROM notifications ${where} ORDER BY timestamp DESC LIMIT $${params.length}`,
      params
    );
    return res.rows.map(mapNotificationRow);
  },

  async countUnread(shipmentIds?: string[]): Promise<number> {
    if (shipmentIds) {
      if (shipmentIds.length === 0) return 0;
      const res = await query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM notifications WHERE read = FALSE AND shipment_id = ANY($1::text[])`,
        [shipmentIds]
      );
      return parseInt(res.rows[0]?.cnt || '0', 10);
    }
    const res = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM notifications WHERE read = FALSE`
    );
    return parseInt(res.rows[0]?.cnt || '0', 10);
  },

  async markAllRead(shipmentIds?: string[]): Promise<void> {
    if (shipmentIds) {
      if (shipmentIds.length === 0) return;
      await query(
        `UPDATE notifications SET read = TRUE WHERE read = FALSE AND shipment_id = ANY($1::text[])`,
        [shipmentIds]
      );
      return;
    }
    await query(`UPDATE notifications SET read = TRUE WHERE read = FALSE`);
  },

  async markOneRead(idOrNotificationId: string, shipmentIds?: string[]): Promise<INotification | null> {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrNotificationId
      );
    const params: any[] = [idOrNotificationId];
    let where = isUuid ? `id = $1` : `notification_id = $1`;
    if (shipmentIds) {
      if (shipmentIds.length === 0) return null;
      params.push(shipmentIds);
      where += ` AND shipment_id = ANY($2::text[])`;
    }

    const res = await query(
      `UPDATE notifications SET read = TRUE WHERE ${where} RETURNING *`,
      params
    );
    return res.rows[0] ? mapNotificationRow(res.rows[0]) : null;
  },

  async findOne(filter: { shipmentId?: string; eventType?: string }): Promise<INotification | null> {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filter.shipmentId) {
      params.push(filter.shipmentId);
      clauses.push(`shipment_id = $${params.length}`);
    }
    if (filter.eventType) {
      params.push(filter.eventType);
      clauses.push(`event_type = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await query(`SELECT * FROM notifications ${where} LIMIT 1`, params);
    return res.rows[0] ? mapNotificationRow(res.rows[0]) : null;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM notifications');
  },
};
