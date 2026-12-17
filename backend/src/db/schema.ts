export const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'dispatcher', 'warehouse_operator', 'driver')),
  driver_id TEXT,
  warehouse_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS warehouse_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
DO $$
BEGIN
  ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
  ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'dispatcher', 'warehouse_operator', 'driver'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY,
  supplier_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  paper_specialties JSONB NOT NULL DEFAULT '[]'::jsonb,
  reliability_score INTEGER NOT NULL DEFAULT 96,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  id UUID PRIMARY KEY,
  warehouse_id TEXT UNIQUE NOT NULL,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('origin', 'destination', 'hub')),
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  address TEXT NOT NULL,
  coordinates JSONB NOT NULL,
  capacity_boxes INTEGER NOT NULL DEFAULT 25000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY,
  vehicle_id TEXT UNIQUE NOT NULL,
  registration TEXT UNIQUE NOT NULL,
  vehicle_type TEXT NOT NULL,
  capacity_boxes INTEGER NOT NULL DEFAULT 1000,
  status TEXT NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drivers (
  id UUID PRIMARY KEY,
  driver_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  license_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available',
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY,
  shipment_id TEXT UNIQUE NOT NULL,
  tracking_number TEXT UNIQUE NOT NULL,
  order_reference TEXT NOT NULL,
  product JSONB NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'boxes',
  priority TEXT NOT NULL DEFAULT 'standard',
  supplier_ref UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier JSONB NOT NULL,
  origin_ref UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  origin JSONB NOT NULL,
  destination_ref UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  destination JSONB NOT NULL,
  vehicle_ref UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  vehicle JSONB NOT NULL,
  driver_ref UUID REFERENCES drivers(id) ON DELETE SET NULL,
  driver JSONB NOT NULL,
  current_status TEXT NOT NULL DEFAULT 'Order Created',
  delay_status TEXT NOT NULL DEFAULT 'On Time',
  delay_minutes INTEGER NOT NULL DEFAULT 0,
  delay_reason TEXT,
  current_location JSONB NOT NULL,
  dispatch_date TIMESTAMPTZ NOT NULL,
  expected_delivery TIMESTAMPTZ NOT NULL,
  estimated_delivery TIMESTAMPTZ NOT NULL,
  actual_delivery TIMESTAMPTZ,
  tracking_mode TEXT NOT NULL DEFAULT 'none',
  simulation_state JSONB NOT NULL,
  route JSONB NOT NULL,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  location_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments (current_status);
CREATE INDEX IF NOT EXISTS idx_shipments_delay_status ON shipments (delay_status);
CREATE INDEX IF NOT EXISTS idx_shipments_expected ON shipments (expected_delivery);
CREATE INDEX IF NOT EXISTS idx_shipments_estimated ON shipments (estimated_delivery);
CREATE INDEX IF NOT EXISTS idx_shipments_updated ON shipments (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_created ON shipments (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_driver_id ON shipments ((driver->>'driverId'));
CREATE INDEX IF NOT EXISTS idx_shipments_supplier_name ON shipments ((supplier->>'name'));
CREATE INDEX IF NOT EXISTS idx_shipments_dest_city ON shipments ((destination->>'city'));

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  notification_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  shipment_id TEXT NOT NULL,
  shipment_uuid UUID REFERENCES shipments(id) ON DELETE CASCADE,
  tracking_number TEXT,
  description TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  read BOOLEAN NOT NULL DEFAULT FALSE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_shipment_id ON notifications (shipment_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read_ts ON notifications (read, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_ts ON notifications (timestamp DESC);

-- ============================================================================
-- CHECKPOINT 2: INVENTORY PREDICTOR TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS inventory_items (
  id UUID PRIMARY KEY,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  paper_type TEXT NOT NULL,
  paper_size TEXT NOT NULL,
  product_category TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'boxes',
  warehouse_id TEXT NOT NULL,
  current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  available_stock INTEGER NOT NULL DEFAULT 0,
  reorder_level INTEGER NOT NULL DEFAULT 50,
  safety_stock INTEGER NOT NULL DEFAULT 25,
  lead_time_days INTEGER NOT NULL DEFAULT 4,
  average_daily_demand NUMERIC(10, 2) NOT NULL DEFAULT 10,
  supplier_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  incoming_quantity INTEGER NOT NULL DEFAULT 0 CHECK (incoming_quantity >= 0),
  last_restocked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sku, warehouse_id),
  UNIQUE (product_id, warehouse_id)
);

CREATE INDEX IF NOT EXISTS idx_inv_warehouse ON inventory_items (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_inv_category ON inventory_items (product_category);
CREATE INDEX IF NOT EXISTS idx_inv_available ON inventory_items (available_stock);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id UUID PRIMARY KEY,
  transaction_id TEXT UNIQUE NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'receipt',
    'consumption',
    'adjustment',
    'reservation',
    'release',
    'shipment_incoming_add',
    'shipment_incoming_remove'
  )),
  quantity_delta INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  idempotency_key TEXT UNIQUE,
  performed_by TEXT NOT NULL,
  performed_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_tx_product_wh ON inventory_transactions (product_id, warehouse_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_tx_ref ON inventory_transactions (reference_id);

CREATE TABLE IF NOT EXISTS demand_history (
  id UUID PRIMARY KEY,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  demand_date DATE NOT NULL,
  quantity_consumed INTEGER NOT NULL CHECK (quantity_consumed >= 0),
  orders_count INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'historical',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, warehouse_id, demand_date)
);

CREATE INDEX IF NOT EXISTS idx_demand_hist_prod_wh_date ON demand_history (product_id, warehouse_id, demand_date DESC);

CREATE TABLE IF NOT EXISTS stock_forecasts (
  id UUID PRIMARY KEY,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  forecast_period_days INTEGER NOT NULL CHECK (forecast_period_days IN (7, 14, 30)),
  predicted_daily_demand NUMERIC(10, 2) NOT NULL,
  total_predicted_demand NUMERIC(12, 2) NOT NULL,
  confidence_low NUMERIC(10, 2) NOT NULL,
  confidence_high NUMERIC(10, 2) NOT NULL,
  daily_series JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_name TEXT NOT NULL,
  baseline_model_name TEXT NOT NULL,
  mae NUMERIC(10, 3),
  rmse NUMERIC(10, 3),
  baseline_mae NUMERIC(10, 3),
  baseline_rmse NUMERIC(10, 3),
  forecast_error_pct NUMERIC(10, 2),
  data_sufficiency TEXT NOT NULL DEFAULT 'sufficient',
  data_warning TEXT,
  last_trained_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, warehouse_id, forecast_period_days)
);

CREATE INDEX IF NOT EXISTS idx_forecasts_prod_wh ON stock_forecasts (product_id, warehouse_id);

CREATE TABLE IF NOT EXISTS reorder_recommendations (
  id UUID PRIMARY KEY,
  recommendation_id TEXT UNIQUE NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'ordered')),
  risk_level TEXT NOT NULL,
  available_stock INTEGER NOT NULL,
  incoming_stock INTEGER NOT NULL,
  predicted_daily_demand NUMERIC(10, 2) NOT NULL,
  stock_coverage_days NUMERIC(10, 2) NOT NULL,
  reorder_point INTEGER NOT NULL,
  target_stock INTEGER NOT NULL,
  recommended_quantity INTEGER NOT NULL,
  approved_quantity INTEGER,
  recommended_reorder_date TIMESTAMPTZ NOT NULL,
  expected_replenishment_date TIMESTAMPTZ NOT NULL,
  preferred_supplier_id TEXT,
  preferred_supplier_name TEXT,
  supplier_evaluation JSONB NOT NULL DEFAULT '[]'::jsonb,
  shortage_risk_summary TEXT NOT NULL,
  reason TEXT NOT NULL,
  agent_explanation TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  replenishment_request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reorder_status ON reorder_recommendations (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reorder_prod_wh ON reorder_recommendations (product_id, warehouse_id);

CREATE TABLE IF NOT EXISTS stock_alerts (
  id UUID PRIMARY KEY,
  alert_id TEXT UNIQUE NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  shipment_id TEXT,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_alerts_wh_ack ON stock_alerts (warehouse_id, acknowledged, created_at DESC);

CREATE TABLE IF NOT EXISTS replenishment_requests (
  id UUID PRIMARY KEY,
  request_id TEXT UNIQUE NOT NULL,
  recommendation_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'boxes',
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('requested', 'approved', 'in_transit', 'received')),
  approved_by TEXT NOT NULL,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_replenishment_wh ON replenishment_requests (warehouse_id, created_at DESC);
`;
