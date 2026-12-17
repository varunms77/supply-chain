# PaperFlow AI — Intelligent Supply Chain Control Tower

Checkpoints 1 & 2 for the **Dunder Mifflin Supply Chain Disaster** hackathon:
- **Checkpoint 1**: Real-Time Shipment Tracking & Visibility System
- **Checkpoint 2**: The Inventory Predictor (ML Demand Forecasting, Stockout Engine, Shipment Integration, What-If Simulator & 7-Tool Agentic AI)

## Architecture Overview

- **Frontend (`frontend/`)**: React 19, Vite, TypeScript, Tailwind CSS, Leaflet + OpenStreetMap, Socket.IO Client, Recharts, `@supabase/supabase-js`.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, `pg` (`node-postgres`) + `@electric-sql/pglite`, Socket.IO Server, JWT Authentication & RBAC, Zod validation, Express Rate Limiting.
- **ML Microservice (`ml-service/`)**: Python FastAPI, Pandas, NumPy, Scikit-learn (`RandomForestRegressor` + Exponential Smoothing baseline with held-out MAE/RMSE evaluation).
- **Database**: PostgreSQL (`DATABASE_URL` for external PostgreSQL / Supabase / local Postgres, with automatic embedded PGlite PostgreSQL fallback when `USE_EMBEDDED_PG_FALLBACK=true`).

## Environment Variables

### Backend (`backend/.env`)
- `PORT=5000`
- `NODE_ENV=development`
- `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/paperflow_ai`
- `SUPABASE_URL=https://your-project-ref.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key`
- `USE_EMBEDDED_PG_FALLBACK=true`
- `PGLITE_DATA_DIR=`
- `JWT_SECRET=<your-secret>`
- `JWT_EXPIRES_IN=24h`
- `CORS_ORIGIN=http://localhost:5173`
- `AT_RISK_THRESHOLD_MINUTES=30`
- `DELAY_THRESHOLD_MINUTES=0`
- `SIMULATION_DEFAULT_INTERVAL_MS=2500`
- `OSRM_BASE_URL=`
- `ML_SERVICE_URL=http://127.0.0.1:8001`

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL=http://localhost:5000`
- `VITE_SOCKET_URL=http://localhost:5000`
- `NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key`

## Running the Application

```bash
# Install Node dependencies
npm run install:all

# Install Python ML dependencies (optional if already installed globally)
pip install -r ml-service/requirements.txt

# Start ML forecasting service (port 8001)
npm run dev:ml

# Start backend (port 5000)
npm run dev:backend

# Start frontend (port 5173)
npm run dev:frontend

# Run end-to-end backend, RBAC, ML & Socket.IO tests
npm run test:backend
```

## Demo Credentials & Role Access

See [ROLE_BASED_ACCESS_AND_UI.md](./ROLE_BASED_ACCESS_AND_UI.md) for the complete RBAC and field-visibility matrix across Checkpoints 1 & 2.

- **Admin**: `admin@paperflow.ai` / `Admin@123` (or `michael.scott@dundermifflin.com` / `dundermifflin123`)
- **Dispatcher**: `dispatcher@paperflow.ai` / `Dispatch@123` (or `dwight.schrute@dundermifflin.com` / `dundermifflin123`)
- **Warehouse Operator (`WH-SCR-01`)**: `operator@paperflow.ai` / `Warehouse@123` (or `erin.hannon@dundermifflin.com` / `dundermifflin123`)
- **Driver (Mode A Real GPS)**: `driver@paperflow.ai` / `Driver@123` (or `darryl.philbin@dundermifflin.com` / `dundermifflin123`)
