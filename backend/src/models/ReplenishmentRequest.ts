import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IReplenishmentRequest {
  _id: string;
  id: string;
  requestId: string;
  recommendationId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  supplierId?: string;
  supplierName?: string;
  quantity: number;
  unit: string;
  status: 'requested' | 'approved' | 'in_transit' | 'received';
  approvedBy: string;
  approvedAt: Date;
  notes?: string;
  createdAt: Date;
}

function mapRow(row: any): IReplenishmentRequest {
  return {
    _id: row.id,
    id: row.id,
    requestId: row.request_id,
    recommendationId: row.recommendation_id,
    productId: row.product_id,
    sku: row.sku,
    productName: row.product_name,
    warehouseId: row.warehouse_id,
    supplierId: row.supplier_id || undefined,
    supplierName: row.supplier_name || undefined,
    quantity: Number(row.quantity),
    unit: row.unit,
    status: row.status,
    approvedBy: row.approved_by,
    approvedAt: new Date(row.approved_at),
    notes: row.notes || undefined,
    createdAt: new Date(row.created_at),
  };
}

export const ReplenishmentRequest = {
  async create(input: {
    recommendationId: string;
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    supplierId?: string;
    supplierName?: string;
    quantity: number;
    unit?: string;
    status?: 'requested' | 'approved' | 'in_transit' | 'received';
    approvedBy: string;
    notes?: string;
  }): Promise<IReplenishmentRequest> {
    const id = uuidv4();
    const requestId = `PO-REQ-${uuidv4().slice(0, 6).toUpperCase()}`;
    const res = await query(
      `INSERT INTO replenishment_requests (
        id, request_id, recommendation_id, product_id, sku, product_name,
        warehouse_id, supplier_id, supplier_name, quantity, unit,
        status, approved_by, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        id,
        requestId,
        input.recommendationId,
        input.productId,
        input.sku,
        input.productName,
        input.warehouseId,
        input.supplierId || null,
        input.supplierName || null,
        input.quantity,
        input.unit || 'boxes',
        input.status || 'approved',
        input.approvedBy,
        input.notes || null,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findAll(warehouseIds?: string[]): Promise<IReplenishmentRequest[]> {
    if (warehouseIds) {
      if (warehouseIds.length === 0) return [];
      const res = await query(
        `SELECT * FROM replenishment_requests WHERE warehouse_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 50`,
        [warehouseIds]
      );
      return res.rows.map(mapRow);
    }
    const res = await query(
      `SELECT * FROM replenishment_requests ORDER BY created_at DESC LIMIT 50`
    );
    return res.rows.map(mapRow);
  },
};
