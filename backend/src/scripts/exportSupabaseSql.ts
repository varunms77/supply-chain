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
    'ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.demand_history ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.stock_forecasts ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.reorder_recommendations ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.stock_alerts ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE public.replenishment_requests ENABLE ROW LEVEL SECURITY;',
    '',
    '-- Demo Seed Data (Users, Suppliers, Warehouses, Vehicles, Drivers, Shipments, Notifications & Checkpoint 2 Inventory)',
    '',
    ...(await dumpTable('users', 'email', [
      'id', 'email', 'password_hash', 'name', 'role', 'driver_id', 'warehouse_ids', 'active', 'created_at', 'updated_at',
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
    ...(await dumpTable('inventory_items', 'id', [
      'id', 'product_id', 'product_name', 'paper_type', 'paper_size', 'product_category',
      'sku', 'unit', 'warehouse_id', 'current_stock', 'reserved_stock', 'available_stock',
      'reorder_level', 'safety_stock', 'lead_time_days', 'average_daily_demand',
      'supplier_ids', 'incoming_quantity', 'last_restocked_at', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('inventory_transactions', 'transaction_id', [
      'id', 'transaction_id', 'product_id', 'sku', 'warehouse_id', 'type',
      'quantity_delta', 'previous_stock', 'new_stock', 'reason',
      'reference_type', 'reference_id', 'idempotency_key', 'performed_by', 'performed_by_role', 'created_at',
    ])),
    '',
    ...(await dumpTable('demand_history', 'id', [
      'id', 'product_id', 'warehouse_id', 'demand_date', 'quantity_consumed', 'orders_count', 'source', 'created_at',
    ])),
    '',
    ...(await dumpTable('stock_forecasts', 'id', [
      'id', 'product_id', 'warehouse_id', 'forecast_period_days', 'predicted_daily_demand',
      'total_predicted_demand', 'confidence_low', 'confidence_high', 'daily_series',
      'model_name', 'baseline_model_name', 'mae', 'rmse', 'baseline_mae', 'baseline_rmse',
      'forecast_error_pct', 'data_sufficiency', 'data_warning', 'last_trained_at', 'created_at',
    ])),
    '',
    ...(await dumpTable('reorder_recommendations', 'recommendation_id', [
      'id', 'recommendation_id', 'product_id', 'sku', 'product_name', 'warehouse_id',
      'status', 'risk_level', 'available_stock', 'incoming_stock', 'predicted_daily_demand',
      'stock_coverage_days', 'reorder_point', 'target_stock', 'recommended_quantity',
      'approved_quantity', 'recommended_reorder_date', 'expected_replenishment_date',
      'preferred_supplier_id', 'preferred_supplier_name', 'supplier_evaluation',
      'shortage_risk_summary', 'reason', 'agent_explanation', 'reviewed_by', 'reviewed_at',
      'review_notes', 'replenishment_request_id', 'created_at', 'updated_at',
    ])),
    '',
    ...(await dumpTable('stock_alerts', 'alert_id', [
      'id', 'alert_id', 'product_id', 'sku', 'product_name', 'warehouse_id',
      'shipment_id', 'alert_type', 'severity', 'title', 'description', 'acknowledged', 'created_at',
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
