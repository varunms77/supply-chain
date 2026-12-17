import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';
import { InventoryTransactionType } from '../types/inventory';

export interface IInventoryTransaction {
  _id: string;
  id: string;
  transactionId: string;
  productId: string;
  sku: string;
  warehouseId: string;
  type: InventoryTransactionType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  performedBy: string;
  performedByRole: string;
  createdAt: Date;
}

function mapRow(row: any): IInventoryTransaction {
  return {
    _id: row.id,
    id: row.id,
    transactionId: row.transaction_id,
    productId: row.product_id,
    sku: row.sku,
    warehouseId: row.warehouse_id,
    type: row.type as InventoryTransactionType,
    quantityDelta: Number(row.quantity_delta),
    previousStock: Number(row.previous_stock),
    newStock: Number(row.new_stock),
    reason: row.reason,
    referenceType: row.reference_type || undefined,
    referenceId: row.reference_id || undefined,
    idempotencyKey: row.idempotency_key || undefined,
    performedBy: row.performed_by,
    performedByRole: row.performed_by_role,
    createdAt: new Date(row.created_at),
  };
}

export const InventoryTransaction = {
  async findByIdempotencyKey(key: string): Promise<IInventoryTransaction | null> {
    const res = await query(
      'SELECT * FROM inventory_transactions WHERE idempotency_key = $1 LIMIT 1',
      [key]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },

  async create(input: {
    productId: string;
    sku: string;
    warehouseId: string;
    type: InventoryTransactionType;
    quantityDelta: number;
    previousStock: number;
    newStock: number;
    reason: string;
    referenceType?: string;
    referenceId?: string;
    idempotencyKey?: string;
    performedBy: string;
    performedByRole: string;
  }): Promise<IInventoryTransaction> {
    if (input.idempotencyKey) {
      const existing = await InventoryTransaction.findByIdempotencyKey(input.idempotencyKey);
      if (existing) return existing;
    }

    const id = uuidv4();
    const transactionId = `TX-${uuidv4().slice(0, 8).toUpperCase()}`;
    const res = await query(
      `INSERT INTO inventory_transactions (
        id, transaction_id, product_id, sku, warehouse_id, type,
        quantity_delta, previous_stock, new_stock, reason,
        reference_type, reference_id, idempotency_key, performed_by, performed_by_role
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING *`,
      [
        id,
        transactionId,
        input.productId,
        input.sku,
        input.warehouseId,
        input.type,
        input.quantityDelta,
        input.previousStock,
        input.newStock,
        input.reason,
        input.referenceType || null,
        input.referenceId || null,
        input.idempotencyKey || null,
        input.performedBy,
        input.performedByRole,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findByProduct(
    productId: string,
    warehouseId?: string,
    limit = 50
  ): Promise<IInventoryTransaction[]> {
    const params: any[] = [productId];
    let where = `UPPER(product_id) = UPPER($1)`;
    if (warehouseId) {
      params.push(warehouseId);
      where += ` AND warehouse_id = $2`;
    }
    params.push(limit);
    const res = await query(
      `SELECT * FROM inventory_transactions WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );
    return res.rows.map(mapRow);
  },

  async findRecent(warehouseIds?: string[], limit = 30): Promise<IInventoryTransaction[]> {
    if (warehouseIds) {
      if (warehouseIds.length === 0) return [];
      const res = await query(
        `SELECT * FROM inventory_transactions WHERE warehouse_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT $2`,
        [warehouseIds, limit]
      );
      return res.rows.map(mapRow);
    }
    const res = await query(
      `SELECT * FROM inventory_transactions ORDER BY created_at DESC LIMIT $1`,
      [limit]
    );
    return res.rows.map(mapRow);
  },
};
