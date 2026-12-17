import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface IDriver {
  _id: string;
  id: string;
  driverId: string;
  name: string;
  phone: string;
  licenseNumber: string;
  status: 'available' | 'on_route' | 'off_duty';
  userId?: string;
  createdAt: Date;
  updatedAt: Date;
}

function mapDriverRow(row: any): IDriver {
  return {
    _id: row.id,
    id: row.id,
    driverId: row.driver_id,
    name: row.name,
    phone: row.phone,
    licenseNumber: row.license_number,
    status: row.status,
    userId: row.user_id || undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const Driver = {
  async findAll(): Promise<IDriver[]> {
    const res = await query('SELECT * FROM drivers ORDER BY name ASC');
    return res.rows.map(mapDriverRow);
  },

  async findOne(filter: { name?: string; driverId?: string }): Promise<IDriver | null> {
    if (filter.driverId) {
      const res = await query('SELECT * FROM drivers WHERE driver_id = $1 LIMIT 1', [
        filter.driverId,
      ]);
      return res.rows[0] ? mapDriverRow(res.rows[0]) : null;
    }
    if (filter.name) {
      const res = await query('SELECT * FROM drivers WHERE name = $1 LIMIT 1', [filter.name]);
      return res.rows[0] ? mapDriverRow(res.rows[0]) : null;
    }
    return null;
  },

  async insertMany(
    items: Array<{
      driverId: string;
      name: string;
      phone: string;
      licenseNumber: string;
      status?: 'available' | 'on_route' | 'off_duty';
      userId?: string;
    }>
  ): Promise<IDriver[]> {
    const inserted: IDriver[] = [];
    for (const item of items) {
      const id = uuidv4();
      const res = await query(
        `INSERT INTO drivers (id, driver_id, name, phone, license_number, status, user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          id,
          item.driverId.trim(),
          item.name.trim(),
          item.phone.trim(),
          item.licenseNumber.trim(),
          item.status ?? 'available',
          item.userId || null,
        ]
      );
      inserted.push(mapDriverRow(res.rows[0]));
    }
    return inserted;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM drivers');
  },
};
