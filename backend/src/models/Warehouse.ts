import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IWarehouse {
  _id: string;
  id: string;
  warehouseId: string;
  code: string;
  name: string;
  type: 'origin' | 'destination' | 'hub';
  city: string;
  state: string;
  address: string;
  coordinates: { lat: number; lng: number };
  capacityBoxes: number;
  createdAt: Date;
  updatedAt: Date;
}

function mapWarehouseRow(row: any): IWarehouse {
  return {
    _id: row.id,
    id: row.id,
    warehouseId: row.warehouse_id,
    code: row.code,
    name: row.name,
    type: row.type,
    city: row.city,
    state: row.state,
    address: row.address,
    coordinates: row.coordinates,
    capacityBoxes: row.capacity_boxes,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const Warehouse = {
  async findAll(): Promise<IWarehouse[]> {
    const res = await query('SELECT * FROM warehouses ORDER BY name ASC');
    return res.rows.map(mapWarehouseRow);
  },

  async findOne(filter: { warehouseId?: string }): Promise<IWarehouse | null> {
    if (!filter.warehouseId) return null;
    const res = await query('SELECT * FROM warehouses WHERE warehouse_id = $1 LIMIT 1', [
      filter.warehouseId,
    ]);
    return res.rows[0] ? mapWarehouseRow(res.rows[0]) : null;
  },

  async insertMany(
    items: Array<{
      warehouseId: string;
      code: string;
      name: string;
      type: 'origin' | 'destination' | 'hub';
      city: string;
      state: string;
      address: string;
      coordinates: { lat: number; lng: number };
      capacityBoxes?: number;
    }>
  ): Promise<IWarehouse[]> {
    const inserted: IWarehouse[] = [];
    for (const item of items) {
      const id = uuidv4();
      const res = await query(
        `INSERT INTO warehouses (id, warehouse_id, code, name, type, city, state, address, coordinates, capacity_boxes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
         RETURNING *`,
        [
          id,
          item.warehouseId.trim(),
          item.code.trim(),
          item.name.trim(),
          item.type,
          item.city.trim(),
          item.state.trim(),
          item.address.trim(),
          JSON.stringify(item.coordinates),
          item.capacityBoxes ?? 25000,
        ]
      );
      inserted.push(mapWarehouseRow(res.rows[0]));
    }
    return inserted;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM warehouses');
  },
};
