import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IStockAlert {
  _id: string;
  id: string;
  alertId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  shipmentId?: string;
  alertType: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  acknowledged: boolean;
  createdAt: Date;
}

function mapRow(row: any): IStockAlert {
  return {
    _id: row.id,
    id: row.id,
    alertId: row.alert_id,
    productId: row.product_id,
    sku: row.sku,
    productName: row.product_name,
    warehouseId: row.warehouse_id,
    shipmentId: row.shipment_id || undefined,
    alertType: row.alert_type,
    severity: row.severity,
    title: row.title,
    description: row.description,
    acknowledged: row.acknowledged,
    createdAt: new Date(row.created_at),
  };
}

export const StockAlert = {
  async create(input: {
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    shipmentId?: string;
    alertType: string;
    severity: 'info' | 'warning' | 'critical';
    title: string;
    description: string;
  }): Promise<IStockAlert> {
    const id = uuidv4();
    const alertId = `ALT-${uuidv4().slice(0, 8).toUpperCase()}`;
    const res = await query(
      `INSERT INTO stock_alerts (
        id, alert_id, product_id, sku, product_name, warehouse_id,
        shipment_id, alert_type, severity, title, description
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        id,
        alertId,
        input.productId,
        input.sku,
        input.productName,
        input.warehouseId,
        input.shipmentId || null,
        input.alertType,
        input.severity,
        input.title,
        input.description,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findAll(filters: { warehouseIds?: string[]; limit?: number } = {}): Promise<IStockAlert[]> {
    const limit = filters.limit ?? 50;
    if (filters.warehouseIds) {
      if (filters.warehouseIds.length === 0) return [];
      const res = await query(
        `SELECT * FROM stock_alerts WHERE warehouse_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT $2`,
        [filters.warehouseIds, limit]
      );
      return res.rows.map(mapRow);
    }
    const res = await query(`SELECT * FROM stock_alerts ORDER BY created_at DESC LIMIT $1`, [
      limit,
    ]);
    return res.rows.map(mapRow);
  },

  async acknowledge(idOrAlertId: string): Promise<IStockAlert | null> {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrAlertId
      );
    const res = await query(
      isUuid
        ? 'UPDATE stock_alerts SET acknowledged = TRUE WHERE id = $1 RETURNING *'
        : 'UPDATE stock_alerts SET acknowledged = TRUE WHERE alert_id = $1 RETURNING *',
      [idOrAlertId]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },
};
