import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { POSTGRES_SCHEMA_SQL } from '../db/schema';
import { connectDatabase, disconnectDatabase, query } from '../config/database';
import { seedDatabase } from './seedData';

function sqlLiteral(val: any): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'::timestamptz`;
  if (typeof val === 'object') {
    const json = JSON.stringify(val).replace(/'/g, "''");
    return `'${json}'::jsonb`;
  }
  const str = String(val).replace(/'/g, "''");
  return `'${str}'`;
}

async function dumpTable(
  tableName: string,
  conflictColumn: string,
  columns: string[]
): Promise<string[]> {
  const res = await query(`SELECT ${columns.join(', ')} FROM ${tableName} ORDER BY created_at ASC`);
  const lines: string[] = [];
  for (const row of res.rows) {
    const vals = columns.map((c) => sqlLiteral(row[c]));
    lines.push(
      `INSERT INTO public.${tableName} (${columns.join(', ')}) VALUES (${vals.join(', ')}) ON CONFLICT (${conflictColumn}) DO NOTHING;`
    );
  }
  return lines;
}

async function run() {
  // Force in-memory PGlite for clean export
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://invalid:invalid@127.0.0.1:1/none';
  process.env.USE_EMBEDDED_PG_FALLBACK = 'true';

  // Ensure PGlite loads cleanly
  void PGlite;
  await connectDatabase();
  await seedDatabase({ forceReset: true });

  const out: string[] = [
    '-- ============================================================================',
    '-- PaperFlow AI — Supabase PostgreSQL Schema & Dunder Mifflin Demo Seed Data',
    '-- Generated automatically from backend PostgreSQL schema & seedData.ts',
    '-- ============================================================================',
    '',
    POSTGRES_SCHEMA_SQL.trim(),
    '',
    '-- Enable Row Level Security (backend connects via DATABASE_URL / postgres role;',
    '-- optional public read policy allows safe tracking queries if needed)',
    'ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;',
    '',
    '-- Demo Seed Data (3 Users, 4 Suppliers, 7 Warehouses, 6 Vehicles, 5 Drivers, 16 Shipments, 5 Notifications)',
    '',
    ...(await dumpTable('users', 'email', [
      'id', 'email', 'password_hash', 'name', 'role', 'driver_id', 'active', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('suppliers', 'supplier_id', [
      'id', 'supplier_id', 'name', 'contact_name', 'phone', 'email', 'address', 'paper_specialties', 'reliability_score', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('warehouses', 'warehouse_id', [
      'id', 'warehouse_id', 'code', 'name', 'type', 'city', 'state', 'address', 'coordinates', 'capacity_boxes', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('vehicles', 'vehicle_id', [
      'id', 'vehicle_id', 'registration', 'vehicle_type', 'capacity_boxes', 'status', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('drivers', 'driver_id', [
      'id', 'driver_id', 'name', 'phone', 'license_number', 'status', 'user_id', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('shipments', 'shipment_id', [
      'id', 'shipment_id', 'tracking_number', 'order_reference', 'product', 'quantity', 'unit', 'priority',
      'supplier_ref', 'supplier', 'origin_ref', 'origin', 'destination_ref', 'destination',
      'vehicle_ref', 'vehicle', 'driver_ref', 'driver', 'current_status', 'delay_status', 'delay_minutes',
      'delay_reason', 'current_location', 'dispatch_date', 'expected_delivery', 'estimated_delivery',
      'actual_delivery', 'tracking_mode', 'simulation_state', 'route', 'status_history', 'location_history',
      'internal_notes', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('notifications', 'notification_id', [
      'id', 'notification_id', 'title', 'shipment_id', 'shipment_uuid', 'tracking_number',
      'description', 'event_type', 'severity', 'read', 'timestamp', 'created_at',
    ])),
    '',
  ];

  const targetPath = path.resolve(__dirname, '../../../supabase/schema_and_seed.sql');
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, out.join('\n'), 'utf8');
  console.log(`[Export] Wrote ${targetPath} (${out.length} lines)`);

  await disconnectDatabase();
}

run().catch((err) => {
  console.error('[Export Failed]', err);
  process.exit(1);
});
