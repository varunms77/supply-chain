import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IInventoryItem {
  _id: string;
  id: string;
  productId: string;
  productName: string;
  paperType: string;
  paperSize: string;
  productCategory: string;
  sku: string;
  unit: string;
  warehouseId: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  reorderLevel: number;
  safetyStock: number;
  leadTimeDays: number;
  averageDailyDemand: number;
  supplierIds: string[];
  incomingQuantity: number;
  lastRestockedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

function mapRow(row: any): IInventoryItem {
  const currentStock = Number(row.current_stock ?? 0);
  const reservedStock = Number(row.reserved_stock ?? 0);
  return {
    _id: row.id,
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    paperType: row.paper_type,
    paperSize: row.paper_size,
    productCategory: row.product_category,
    sku: row.sku,
    unit: row.unit,
    warehouseId: row.warehouse_id,
    currentStock,
    reservedStock,
    availableStock: currentStock - reservedStock,
    reorderLevel: Number(row.reorder_level ?? 0),
    safetyStock: Number(row.safety_stock ?? 0),
    leadTimeDays: Number(row.lead_time_days ?? 4),
    averageDailyDemand: Number(row.average_daily_demand ?? 0),
    supplierIds: Array.isArray(row.supplier_ids) ? row.supplier_ids : [],
    incomingQuantity: Number(row.incoming_quantity ?? 0),
    lastRestockedAt: row.last_restocked_at ? new Date(row.last_restocked_at) : undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const InventoryItem = {
  async create(input: {
    productId: string;
    productName: string;
    paperType: string;
    paperSize: string;
    productCategory: string;
    sku: string;
    unit?: string;
    warehouseId: string;
    currentStock: number;
    reservedStock?: number;
    reorderLevel: number;
    safetyStock: number;
    leadTimeDays: number;
    averageDailyDemand: number;
    supplierIds?: string[];
    incomingQuantity?: number;
    lastRestockedAt?: Date;
  }): Promise<IInventoryItem> {
    const id = uuidv4();
    const reserved = input.reservedStock ?? 0;
    const available = input.currentStock - reserved;
    const res = await query(
      `INSERT INTO inventory_items (
        id, product_id, product_name, paper_type, paper_size, product_category,
        sku, unit, warehouse_id, current_stock, reserved_stock, available_stock,
        reorder_level, safety_stock, lead_time_days, average_daily_demand,
        supplier_ids, incoming_quantity, last_restocked_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17::jsonb, $18, $19
      )
      RETURNING *`,
      [
        id,
        input.productId.trim(),
        input.productName.trim(),
        input.paperType.trim(),
        input.paperSize.trim(),
        input.productCategory.trim(),
        input.sku.trim(),
        input.unit || 'boxes',
        input.warehouseId.trim(),
        input.currentStock,
        reserved,
        available,
        input.reorderLevel,
        input.safetyStock,
        input.leadTimeDays,
        input.averageDailyDemand,
        JSON.stringify(input.supplierIds || []),
        input.incomingQuantity ?? 0,
        input.lastRestockedAt || null,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findAll(filters: {
    warehouseIds?: string[];
    warehouseId?: string;
    category?: string;
    search?: string;
    sortOrder?: 'asc' | 'desc';
  } = {}): Promise<IInventoryItem[]> {
    const clauses: string[] = [];
    const params: any[] = [];

    if (filters.warehouseIds) {
      if (filters.warehouseIds.length === 0) return [];
      params.push(filters.warehouseIds);
      clauses.push(`warehouse_id = ANY($${params.length}::text[])`);
    }
    if (filters.warehouseId && filters.warehouseId !== 'ALL') {
      params.push(filters.warehouseId);
      clauses.push(`warehouse_id = $${params.length}`);
    }
    if (filters.category && filters.category !== 'ALL') {
      params.push(filters.category);
      clauses.push(`product_category = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const idx = params.length;
      clauses.push(`(
        product_id ILIKE $${idx}
        OR product_name ILIKE $${idx}
        OR sku ILIKE $${idx}
        OR paper_type ILIKE $${idx}
      )`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const orderDir = filters.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const orderBy = filters.sortOrder
      ? `available_stock ${orderDir}, product_name ASC`
      : `warehouse_id ASC, product_name ASC`;

    const res = await query(`SELECT * FROM inventory_items ${where} ORDER BY ${orderBy}`, params);
    return res.rows.map(mapRow);
  },

  async findByProductAndWarehouse(
    productIdOrSkuOrUuid: string,
    warehouseId?: string
  ): Promise<IInventoryItem | null> {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        productIdOrSkuOrUuid
      );

    if (isUuid) {
      const res = await query('SELECT * FROM inventory_items WHERE id = $1 LIMIT 1', [
        productIdOrSkuOrUuid,
      ]);
      return res.rows[0] ? mapRow(res.rows[0]) : null;
    }

    const params: any[] = [productIdOrSkuOrUuid.trim()];
    let where = `(UPPER(product_id) = UPPER($1) OR UPPER(sku) = UPPER($1))`;
    if (warehouseId) {
      params.push(warehouseId);
      where += ` AND warehouse_id = $2`;
    }
    const res = await query(`SELECT * FROM inventory_items WHERE ${where} LIMIT 1`, params);
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },

  async findByProductNameAndWarehouse(
    productName: string,
    warehouseId: string,
    sku?: string
  ): Promise<IInventoryItem | null> {
    if (sku) {
      const bySku = await query(
        'SELECT * FROM inventory_items WHERE UPPER(sku) = UPPER($1) AND warehouse_id = $2 LIMIT 1',
        [sku, warehouseId]
      );
      if (bySku.rows[0]) return mapRow(bySku.rows[0]);
    }

    const exact = await query(
      'SELECT * FROM inventory_items WHERE LOWER(product_name) = LOWER($1) AND warehouse_id = $2 LIMIT 1',
      [productName.trim(), warehouseId]
    );
    if (exact.rows[0]) return mapRow(exact.rows[0]);

    const partial = await query(
      'SELECT * FROM inventory_items WHERE LOWER(product_name) LIKE LOWER($1) AND warehouse_id = $2 LIMIT 1',
      [`%${productName.trim()}%`, warehouseId]
    );
    return partial.rows[0] ? mapRow(partial.rows[0]) : null;
  },

  async updateFields(
    id: string,
    patch: Partial<{
      productName: string;
      paperType: string;
      paperSize: string;
      productCategory: string;
      unit: string;
      currentStock: number;
      reservedStock: number;
      reorderLevel: number;
      safetyStock: number;
      leadTimeDays: number;
      averageDailyDemand: number;
      supplierIds: string[];
      incomingQuantity: number;
      lastRestockedAt: Date;
    }>
  ): Promise<IInventoryItem | null> {
    const existingRes = await query('SELECT * FROM inventory_items WHERE id = $1 LIMIT 1', [id]);
    if (!existingRes.rows[0]) return null;
    const cur = mapRow(existingRes.rows[0]);

    const nextCurrent = patch.currentStock ?? cur.currentStock;
    const nextReserved = patch.reservedStock ?? cur.reservedStock;
    const nextAvailable = nextCurrent - nextReserved;

    const res = await query(
      `UPDATE inventory_items SET
        product_name = $2,
        paper_type = $3,
        paper_size = $4,
        product_category = $5,
        unit = $6,
        current_stock = $7,
        reserved_stock = $8,
        available_stock = $9,
        reorder_level = $10,
        safety_stock = $11,
        lead_time_days = $12,
        average_daily_demand = $13,
        supplier_ids = $14::jsonb,
        incoming_quantity = $15,
        last_restocked_at = $16,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *`,
      [
        id,
        patch.productName ?? cur.productName,
        patch.paperType ?? cur.paperType,
        patch.paperSize ?? cur.paperSize,
        patch.productCategory ?? cur.productCategory,
        patch.unit ?? cur.unit,
        nextCurrent,
        nextReserved,
        nextAvailable,
        patch.reorderLevel ?? cur.reorderLevel,
        patch.safetyStock ?? cur.safetyStock,
        patch.leadTimeDays ?? cur.leadTimeDays,
        patch.averageDailyDemand ?? cur.averageDailyDemand,
        JSON.stringify(patch.supplierIds ?? cur.supplierIds),
        Math.max(0, patch.incomingQuantity ?? cur.incomingQuantity),
        patch.lastRestockedAt ?? cur.lastRestockedAt ?? null,
      ]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },

  async countDocuments(): Promise<number> {
    const res = await query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM inventory_items');
    return parseInt(res.rows[0]?.cnt || '0', 10);
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM inventory_items');
  },
};
