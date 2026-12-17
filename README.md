# PaperFlow AI — Intelligent Supply Chain Control Tower

PaperFlow AI is a full-stack, real-time supply chain visibility and predictive inventory platform built for the **Dunder Mifflin Supply Chain Disaster** hackathon:

- **Checkpoint 1 — Real-Time Shipment Tracking & Visibility System**: Live fleet GPS tracking (Mode A Real Device GPS & Mode B Simulated Routes), Leaflet/OpenStreetMap visualization, strict 9-stage + exception shipment lifecycle, automated delay detection, Socket.IO real-time updates, and role-based access control.
- **Checkpoint 2 — The Inventory Predictor**: PostgreSQL-backed stock monitoring, **Scikit-learn (`RandomForestRegressor`) + Exponential Smoothing** demand forecasting microservice, shipment-aware stockout prediction engine, idempotent warehouse receiving, intelligent restock recommendations with Admin procurement approval, real-time alerts, non-mutating What-If Simulator, and a **7-Tool Controlled Inventory Agent**.

> **Security Note**: Unauthenticated public customer tracking (`/track`) has been removed. All operational REST endpoints and Socket.IO rooms require JWT authentication (`Authorization: Bearer <token>` / `handshake.auth.token`). Unauthenticated visitors see the modern landing page (`/` or `/home`) and sign in via `/login`.

---

## Architecture Overview

- **Frontend (`frontend/`)**: React 19, Vite, TypeScript, Tailwind CSS, Leaflet + OpenStreetMap, Recharts, Socket.IO Client, `@supabase/supabase-js`.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, `pg` (`node-postgres`) + `@electric-sql/pglite` fallback, Socket.IO Server, JWT Authentication & RBAC, Zod validation, Express Rate Limiting.
- **ML Microservice (`ml-service/`)**: Python FastAPI, Pandas, NumPy, Scikit-learn (`RandomForestRegressor` compared against Exponential Smoothing `alpha=0.35` on held-out history with `MAE`, `RMSE`, `forecast_error_pct`, confidence bands, and `< 28` days data-sufficiency baseline fallback).
- **Database (`supabase/` & `backend/src/db/`)**: PostgreSQL schema across 14 relational/JSONB tables (external PostgreSQL / Supabase via `DATABASE_URL`, with automatic embedded `@electric-sql/pglite` fallback for zero-setup local dev and automated tests when `USE_EMBEDDED_PG_FALLBACK=true`).

---

## Database Schema (PostgreSQL / Supabase)

Schema DDL is defined in [`backend/src/db/schema.ts`](./backend/src/db/schema.ts) and exported with full demo seed data in [`supabase/schema_and_seed.sql`](./supabase/schema_and_seed.sql).

### Checkpoint 1 Tables
- `users` (with `role` check constraint and `warehouse_ids` JSONB scoping)
- `suppliers`, `warehouses`, `vehicles`, `drivers`
- `shipments` (includes live `current_location`, `route`, `status_history`, `location_history`, `tracking_mode`, `delay_status`)
- `notifications`

### Checkpoint 2 Tables
- `inventory_items` (unique `(sku, warehouse_id)` and `(product_id, warehouse_id)`)
- `inventory_transactions` (unique `idempotency_key` preventing duplicate receipt updates)
- `demand_history` (unique `(product_id, warehouse_id, demand_date)`)
- `stock_forecasts` (unique `(product_id, warehouse_id, forecast_period_days)`)
- `reorder_recommendations`
- `stock_alerts`
- `replenishment_requests`

To regenerate the standalone Supabase SQL script:

```bash
npm --prefix backend run supabase:sql
```

---

## Environment Variables

### Backend (`backend/.env`, template in [`backend/.env.example`](./backend/.env.example))
| Variable | Default / Example | Purpose |
|---|---|---|
| `PORT` | `5000` | Express + Socket.IO server port |
| `NODE_ENV` | `development` | Runtime mode |
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:5432/paperflow_ai` | PostgreSQL / Supabase connection string |
| `SUPABASE_URL` | `https://your-project-ref.supabase.co` | Optional Supabase Auth URL fallback |
| `SUPABASE_PUBLISHABLE_KEY` | `your-supabase-publishable-key` | Optional Supabase publishable API key |
| `USE_EMBEDDED_PG_FALLBACK` | `true` | Enables embedded `@electric-sql/pglite` when `DATABASE_URL` is unreachable |
| `PGLITE_DATA_DIR` | *(empty)* | Optional PGlite storage path (defaults to OS temp dir) |
| `JWT_SECRET` | `paperflow-ai-dunder-mifflin-super-secret-change-in-prod` | JWT signing secret |
| `JWT_EXPIRES_IN` | `24h` | Access token TTL |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin(s), comma-separated |
| `AT_RISK_THRESHOLD_MINUTES` | `30` | Minutes before SLA threshold triggers `At Risk` |
| `DELAY_THRESHOLD_MINUTES` | `0` | Minutes past expected delivery triggers `Delayed` |
| `SIMULATION_DEFAULT_INTERVAL_MS` | `2500` | Default GPS simulator tick interval (ms) |
| `OSRM_BASE_URL` | *(empty)* | Optional OSRM routing endpoint (uses labeled demo geometry if unset) |
| `ML_SERVICE_URL` | `http://127.0.0.1:8001` | Python FastAPI demand forecasting service URL |

### Frontend (`frontend/.env`, template in [`frontend/.env.example`](./frontend/.env.example))
| Variable | Default / Example | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5000` | Backend REST API base URL |
| `VITE_SOCKET_URL` | `http://localhost:5000` | Backend Socket.IO server URL |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://your-project-ref.supabase.co` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `your-supabase-publishable-key` | Supabase publishable key |

---

## Setup & Commands

```bash
# 1. Install backend and frontend Node dependencies
npm run install:all

# 2. Install Python ML microservice dependencies
pip install -r ml-service/requirements.txt

# 3. (Optional) Reset and re-seed PostgreSQL / embedded DB with demo data
npm --prefix backend run seed -- --reset

# 4. Run services (in separate terminals)
npm run dev:ml         # Python FastAPI forecaster on http://127.0.0.1:8001
npm run dev:backend    # Express + Socket.IO API on http://localhost:5000
npm run dev:frontend   # Vite React UI on http://localhost:5173

# 5. Build & Test
npm run build          # TypeScript check + production build for backend & frontend
npm run test:backend   # Runs Checkpoint 1 & Checkpoint 2 automated test suites
```

> **ML Fallback Note**: If the Python ML service on port `8001` is offline, the backend automatically uses its built-in evaluated Exponential Smoothing / Moving Average forecaster so the application remains functional. Start `npm run dev:ml` for live Scikit-learn Random Forest predictions.

---

## Demo Accounts & Role-Based Access

See [`ROLE_BASED_ACCESS_AND_UI.md`](./ROLE_BASED_ACCESS_AND_UI.md) for the complete UI visibility, field projection, and Socket.IO isolation matrix.

| Role | Primary Credentials | Alternate Dunder Mifflin Account | Access Scope |
|---|---|---|---|
| **Admin** | `admin@paperflow.ai` / `Admin@123` | `michael.scott@dundermifflin.com` / `dundermifflin123` | Full fleet control, SLA overrides, all warehouses, ML forecasts, Agent & procurement approvals |
| **Dispatcher** | `dispatcher@paperflow.ai` / `Dispatch@123` | `dwight.schrute@dundermifflin.com` / `dundermifflin123` | Create shipments, Mode B GPS simulation, read-only inventory/forecasts, What-If Simulator |
| **Warehouse Operator** | `operator@paperflow.ai` / `Warehouse@123` | `erin.hannon@dundermifflin.com` / `dundermifflin123` | Scoped to assigned warehouse (`WH-BLR-01`, Bengaluru); record stock adjustments & confirm receipts |
| **Driver (Mode A GPS)** | `driver@paperflow.ai` / `Driver@123` | `darryl.philbin@dundermifflin.com` / `dundermifflin123` | Assigned loads (`DRV-001`) + real browser GPS sharing; **blocked from inventory** |

---

## REST API Endpoints

### Health & Metadata
- `GET /api/health` — Service health and active database mode (`postgres` or `pglite`)
- `GET /api/meta/resources` — Seeded suppliers, warehouses, vehicles, drivers, and supported shipment statuses
- `GET /api/meta/delay-config` & `PATCH /api/meta/delay-config` — View/update `atRiskMinutes` and `delayThresholdMinutes` (`admin` for updates)
- `POST /api/meta/demo/reset` — Reset demo dataset (`admin` only)

### Authentication (`/api/auth`)
- `POST /api/auth/login` — Authenticate with email/password (PostgreSQL bcrypt + optional Supabase Auth sync)
- `POST /api/auth/register` — Register `dispatcher`, `warehouse_operator`, or `driver`
- `GET /api/auth/me` — Get current authenticated user profile

### Checkpoint 1 — Shipments & Tracking (`/api/shipments`, JWT required)
- `GET /api/shipments` — Paginated, filterable shipment list (scoped by role)
- `POST /api/shipments` — Create shipment (`admin`, `dispatcher`)
- `GET /api/shipments/stats` — Live KPI metrics (`total`, `active`, `inTransit`, `delayed`, `atRisk`, `delivered`, `onTimePercentage`)
- `GET /api/shipments/:id` — Detailed shipment record
- `GET /api/shipments/:id/history` — Chronological status & location history
- `PATCH /api/shipments/:id/status` — Enforce valid transitions (`admin`, `dispatcher`, `driver` with restrictions; Admin correction override supported)
- `PATCH /api/shipments/:id/location` — Mode A real GPS coordinate update (`driver` assigned or `admin`/`dispatcher`)
- `PATCH /api/shipments/:id/eta` — Recalculate/update ETA and evaluate delay risk
- `POST /api/shipments/:id/simulation/start` | `pause` | `resume` | `stop` — Mode B demo route simulation (`admin`, `dispatcher`)
- `POST /api/shipments/:id/demo/trigger-delay` — Trigger a controlled demo shipment delay (`admin`, `dispatcher`)

### Notifications (`/api/notifications`, JWT required)
- `GET /api/notifications` — Role-scoped notifications and unread count
- `PATCH /api/notifications/read-all` — Mark accessible notifications read
- `PATCH /api/notifications/:id/read` — Mark a single notification read

### Checkpoint 2 — Inventory Predictor (`/api/inventory`, JWT required, `driver` blocked)
- `GET /api/inventory` — Paginated product inventory (scoped to `warehouseIds` for `warehouse_operator`)
- `POST /api/inventory` — Create inventory SKU (`admin`, or `warehouse_operator` within assigned warehouse)
- `GET /api/inventory/stats` — Live KPIs (`totalProducts`, `totalAvailableStock`, `lowStockItems`, `criticalStockItems`, `predictedStockouts`, `incomingInventory`)
- `GET /api/inventory/:productId` — Product stock details & stockout projection
- `PATCH /api/inventory/:productId` — Update inventory item thresholds/details
- `GET /api/inventory/:productId/history` — Transaction audit log & daily demand history
- `GET /api/inventory/forecast` & `POST /api/inventory/forecast/run` — Retrieve or recompute `7` / `14` / `30`-day demand forecasts
- `GET /api/inventory/stockout-risks` — Risk classification (`Healthy`, `Watchlist`, `At Risk`, `Critical`, `Out of Stock`) & shortfall projections
- `GET /api/inventory/recommendations` — List pending/approved/rejected reorder recommendations
- `POST /api/inventory/recommendations/:id/approve` & `reject` — Human-in-the-loop procurement approval/rejection (`admin` only)
- `GET /api/inventory/alerts` & `PATCH /api/inventory/alerts/:id/acknowledge` — Active stock & delay alerts
- `GET /api/inventory/incoming-shipments` — Active Checkpoint 1 shipments mapped to inventory items
- `POST /api/inventory/transactions` — Record stock consumption or manual adjustments with reason
- `POST /api/inventory/receipts` — Idempotent warehouse shipment receiving confirmation (`idempotencyKey = receipt:<shipmentId>`)
- `POST /api/inventory/simulate` — Non-mutating What-If Simulator (demand change %, shipment delay days, supplier outage, stock drop %)
- `POST /api/inventory/agent/analyze` — Run the controlled 7-tool Inventory Agent analysis

### Python ML Microservice (`ml-service/`)
- `GET /health` — Health check (`paperflow-ml-forecaster`)
- `POST /forecast` — Trains/evaluates `RandomForestRegressor` vs. Exponential Smoothing baseline on product demand history and returns `predicted_daily_demand`, `total_predicted_demand`, confidence range, `mae`, `rmse`, `baseline_mae`, `baseline_rmse`, `forecast_error_pct`, and data-sufficiency warnings.

---

## Controlled 7-Tool Inventory Agent

Implemented in [`backend/src/services/inventoryAgentService.ts`](./backend/src/services/inventoryAgentService.ts). The agent reads live state, detects shortages, explains reasoning, and proposes recommendations without mutating stock or placing real orders autonomously:
1. `get_inventory_status` — Reads physical, reserved, and available stock per warehouse
2. `get_demand_forecast` — Retrieves or runs `7`/`14`/`30`-day demand predictions
3. `predict_stockout` — Computes coverage days, reorder point, target stock, and lead-time shortfall
4. `get_incoming_shipments` — Inspects Checkpoint 1 inbound shipments and delay status
5. `evaluate_suppliers` — Evaluates recorded suppliers by lead time and historical delivery performance
6. `generate_reorder_recommendation` — Persists or updates pending restock recommendations
7. `create_replenishment_request` — Strictly gated by `humanApproved: true` and `admin` authorization

---

## Real-Time Socket.IO Events

Every client authenticates via `socket.handshake.auth.token` and receives room-scoped updates:
- **Checkpoint 1 Shipment Events**: `shipment:created`, `shipment:statusUpdated`, `shipment:locationUpdated`, `shipment:etaUpdated`, `shipment:delayed`, `shipment:delivered`, `shipment:alert`, `simulation:stateChanged`, `notification:new`
- **Checkpoint 2 Inventory Events**: `inventory:updated`, `inventory:lowStock`, `inventory:stockoutRisk`, `inventory:forecastUpdated`, `inventory:reorderRecommended`, `inventory:reorderApproved`, `inventory:shipmentReceived`

---

## End-to-End Demo Flow (Checkpoint 1 + Checkpoint 2)

1. Sign in as **Admin** (`admin@paperflow.ai` / `Admin@123`).
2. Open **Inventory Predictor (`/inventory`)** and inspect **A4 Copy Paper (`DM-PPR-A4`)** at **Bengaluru Central Warehouse (`WH-BLR-01`)**: `100` current boxes, `10` reserved (`90` available), `40 boxes/day` forecast demand, `5`-day supplier lead time, and inbound shipment `DM-SHP-1017` (`50` boxes expected in 48h from Tumakuru Cross-Dock `WH-TMK-01`).
3. In the **Demo Control Panel** or shipment view, trigger a delay on `DM-SHP-1017`.
4. Observe Checkpoint 2 automatically recalculate stock projections, raise stockout risk alerts, and update the UI in real time via Socket.IO.
5. Run **Inventory Agent Analysis** to inspect the 7-tool reasoning trace and supplier comparison, then approve the generated reorder recommendation (Admin-only) to create a `ReplenishmentRequest`.
6. Use the **What-If Simulator** to model demand spikes or supply disruptions without altering operational records.
