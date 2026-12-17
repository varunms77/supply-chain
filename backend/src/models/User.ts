import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';
import { UserRole } from '../types/shipment';

export interface IUser {
  _id: string;
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  driverId?: string;
  warehouseIds?: string[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function mapUserRow(row: any): IUser {
  return {
    _id: row.id,
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    name: row.name,
    role: row.role as UserRole,
    driverId: row.driver_id || undefined,
    warehouseIds: Array.isArray(row.warehouse_ids) ? row.warehouse_ids : [],
    active: row.active,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const User = {
  async findOne(filter: { email?: string; active?: boolean }): Promise<IUser | null> {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filter.email !== undefined) {
      params.push(filter.email.toLowerCase());
      clauses.push(`email = $${params.length}`);
    }
    if (filter.active !== undefined) {
      params.push(filter.active);
      clauses.push(`active = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await query(`SELECT * FROM users ${where} LIMIT 1`, params);
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  },

  async create(item: {
    email: string;
    passwordHash: string;
    name: string;
    role: UserRole;
    driverId?: string;
    warehouseIds?: string[];
    active?: boolean;
  }): Promise<IUser> {
    const id = uuidv4();
    const res = await query(
      `INSERT INTO users (id, email, password_hash, name, role, driver_id, warehouse_ids, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       RETURNING *`,
      [
        id,
        item.email.toLowerCase().trim(),
        item.passwordHash,
        item.name.trim(),
        item.role,
        item.driverId || null,
        JSON.stringify(item.warehouseIds || []),
        item.active ?? true,
      ]
    );
    return mapUserRow(res.rows[0]);
  },

  async upsertExternalUser(item: {
    email: string;
    passwordHash: string;
    name: string;
    role: UserRole;
    driverId?: string;
  }): Promise<IUser> {
    const id = uuidv4();
    const res = await query(
      `INSERT INTO users (id, email, password_hash, name, role, driver_id, active)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         name = EXCLUDED.name,
         updated_at = NOW()
       RETURNING *`,
      [
        id,
        item.email.toLowerCase().trim(),
        item.passwordHash,
        item.name.trim(),
        item.role,
        item.driverId || null,
      ]
    );
    return mapUserRow(res.rows[0]);
  },

  async ensureSeeded(
    items: Array<{
      email: string;
      passwordHash: string;
      name: string;
      role: UserRole;
      driverId?: string;
      warehouseIds?: string[];
      active?: boolean;
    }>
  ): Promise<void> {
    for (const item of items) {
      const id = uuidv4();
      await query(
        `INSERT INTO users (id, email, password_hash, name, role, driver_id, warehouse_ids, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (email) DO UPDATE SET
           password_hash = EXCLUDED.password_hash,
           role = EXCLUDED.role,
           driver_id = EXCLUDED.driver_id,
           warehouse_ids = EXCLUDED.warehouse_ids,
           active = TRUE`,
        [
          id,
          item.email.toLowerCase().trim(),
          item.passwordHash,
          item.name.trim(),
          item.role,
          item.driverId || null,
          JSON.stringify(item.warehouseIds || []),
          item.active ?? true,
        ]
      );
    }
  },

  async insertMany(
    items: Array<{
      email: string;
      passwordHash: string;
      name: string;
      role: UserRole;
      driverId?: string;
      active?: boolean;
    }>
  ): Promise<IUser[]> {
    const inserted: IUser[] = [];
    for (const item of items) {
      const id = uuidv4();
      const res = await query(
        `INSERT INTO users (id, email, password_hash, name, role, driver_id, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          id,
          item.email.toLowerCase().trim(),
          item.passwordHash,
          item.name.trim(),
          item.role,
          item.driverId || null,
          item.active ?? true,
        ]
      );
      inserted.push(mapUserRow(res.rows[0]));
    }
    return inserted;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM users');
  },
};
