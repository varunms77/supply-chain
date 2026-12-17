import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IVehicle {
  _id: string;
  id: string;
  vehicleId: string;
  registration: string;
  vehicleType: string;
  capacityBoxes: number;
  status: 'available' | 'in_use' | 'maintenance';
  createdAt: Date;
  updatedAt: Date;
}

function mapVehicleRow(row: any): IVehicle {
  return {
    _id: row.id,
    id: row.id,
    vehicleId: row.vehicle_id,
    registration: row.registration,
    vehicleType: row.vehicle_type,
    capacityBoxes: row.capacity_boxes,
    status: row.status,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const Vehicle = {
  async findAll(): Promise<IVehicle[]> {
    const res = await query('SELECT * FROM vehicles ORDER BY registration ASC');
    return res.rows.map(mapVehicleRow);
  },

  async findOne(filter: { registration?: string }): Promise<IVehicle | null> {
    if (!filter.registration) return null;
    const res = await query('SELECT * FROM vehicles WHERE registration = $1 LIMIT 1', [
      filter.registration,
    ]);
    return res.rows[0] ? mapVehicleRow(res.rows[0]) : null;
  },

  async insertMany(
    items: Array<{
      vehicleId: string;
      registration: string;
      vehicleType: string;
      capacityBoxes?: number;
      status?: 'available' | 'in_use' | 'maintenance';
    }>
  ): Promise<IVehicle[]> {
    const inserted: IVehicle[] = [];
    for (const item of items) {
      const id = uuidv4();
      const res = await query(
        `INSERT INTO vehicles (id, vehicle_id, registration, vehicle_type, capacity_boxes, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          id,
          item.vehicleId.trim(),
          item.registration.trim(),
          item.vehicleType.trim(),
          item.capacityBoxes ?? 1000,
          item.status ?? 'available',
        ]
      );
      inserted.push(mapVehicleRow(res.rows[0]));
    }
    return inserted;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM vehicles');
  },
};
