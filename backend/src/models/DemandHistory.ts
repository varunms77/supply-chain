import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IDemandHistory {
  _id: string;
  productId: string;
  warehouseId: string;
  date: string;
  quantityConsumed: number;
  ordersCount: number;
  source: string;
}

function mapRow(row: any): IDemandHistory {
  const d = row.demand_date instanceof Date
    ? row.demand_date.toISOString().slice(0, 10)
    : String(row.demand_date).slice(0, 10);
  return {
    _id: row.id,
    productId: row.product_id,
    warehouseId: row.warehouse_id,
    date: d,
    quantityConsumed: Number(row.quantity_consumed),
    ordersCount: Number(row.orders_count),
    source: row.source,
  };
}

export const DemandHistory = {
  async upsertDaily(input: {
    productId: string;
    warehouseId: string;
    date: string;
    quantityConsumed: number;
    ordersCount?: number;
    source?: string;
    increment?: boolean;
  }): Promise<IDemandHistory> {
    const id = uuidv4();
    const res = await query(
      input.increment
        ? `INSERT INTO demand_history (id, product_id, warehouse_id, demand_date, quantity_consumed, orders_count, source)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7)
           ON CONFLICT (product_id, warehouse_id, demand_date) DO UPDATE SET
             quantity_consumed = demand_history.quantity_consumed + EXCLUDED.quantity_consumed,
             orders_count = demand_history.orders_count + EXCLUDED.orders_count
           RETURNING *`
        : `INSERT INTO demand_history (id, product_id, warehouse_id, demand_date, quantity_consumed, orders_count, source)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7)
           ON CONFLICT (product_id, warehouse_id, demand_date) DO UPDATE SET
             quantity_consumed = EXCLUDED.quantity_consumed,
             orders_count = EXCLUDED.orders_count,
             source = EXCLUDED.source
           RETURNING *`,
      [
        id,
        input.productId,
        input.warehouseId,
        input.date.slice(0, 10),
        Math.max(0, Math.round(input.quantityConsumed)),
        input.ordersCount ?? 1,
        input.source || 'historical',
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findSeries(
    productId: string,
    warehouseId: string,
    days = 60
  ): Promise<IDemandHistory[]> {
    const res = await query(
      `SELECT * FROM demand_history
       WHERE UPPER(product_id) = UPPER($1) AND warehouse_id = $2
       ORDER BY demand_date DESC
       LIMIT $3`,
      [productId, warehouseId, days]
    );
    return res.rows.map(mapRow).reverse();
  },
};
