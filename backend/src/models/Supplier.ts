import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';

export interface ISupplier {
  _id: string;
  id: string;
  supplierId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  paperSpecialties: string[];
  reliabilityScore: number;
  createdAt: Date;
  updatedAt: Date;
}

function mapSupplierRow(row: any): ISupplier {
  return {
    _id: row.id,
    id: row.id,
    supplierId: row.supplier_id,
    name: row.name,
    contactName: row.contact_name,
    phone: row.phone,
    email: row.email,
    address: row.address,
    paperSpecialties: row.paper_specialties || [],
    reliabilityScore: row.reliability_score,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const Supplier = {
  async findAll(): Promise<ISupplier[]> {
    const res = await query('SELECT * FROM suppliers ORDER BY name ASC');
    return res.rows.map(mapSupplierRow);
  },

  async findOne(filter: { supplierId?: string; name?: string }): Promise<ISupplier | null> {
    if (filter.supplierId) {
      const res = await query('SELECT * FROM suppliers WHERE supplier_id = $1 LIMIT 1', [
        filter.supplierId,
      ]);
      return res.rows[0] ? mapSupplierRow(res.rows[0]) : null;
    }
    if (filter.name) {
      const res = await query('SELECT * FROM suppliers WHERE name = $1 LIMIT 1', [filter.name]);
      return res.rows[0] ? mapSupplierRow(res.rows[0]) : null;
    }
    return null;
  },

  async insertMany(
    items: Array<{
      supplierId: string;
      name: string;
      contactName: string;
      phone: string;
      email: string;
      address: string;
      paperSpecialties?: string[];
      reliabilityScore?: number;
    }>
  ): Promise<ISupplier[]> {
    const inserted: ISupplier[] = [];
    for (const item of items) {
      const id = uuidv4();
      const res = await query(
        `INSERT INTO suppliers (id, supplier_id, name, contact_name, phone, email, address, paper_specialties, reliability_score)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         RETURNING *`,
        [
          id,
          item.supplierId.trim(),
          item.name.trim(),
          item.contactName.trim(),
          item.phone.trim(),
          item.email.toLowerCase().trim(),
          item.address.trim(),
          JSON.stringify(item.paperSpecialties || []),
          item.reliabilityScore ?? 96,
        ]
      );
      inserted.push(mapSupplierRow(res.rows[0]));
    }
    return inserted;
  },

  async deleteMany(): Promise<void> {
    await query('DELETE FROM suppliers');
  },
};
