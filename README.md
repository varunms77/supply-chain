# PaperFlow AI — Real-Time Shipment Tracking & Visibility System

**Checkpoint 1** of **PaperFlow AI – Intelligent Supply Chain Control Tower**, built for the **Dunder Mifflin Supply Chain Disaster** hackathon.

## Architecture Overview

- **Frontend (`frontend/`)**: React 19, Vite, TypeScript, Tailwind CSS, Leaflet + OpenStreetMap, Socket.IO Client, Recharts.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, `pg` (`node-postgres`) + `@electric-sql/pglite`, Socket.IO Server, JWT Authentication & RBAC, Zod validation, Express Rate Limiting.
- **Database**: PostgreSQL (`DATABASE_URL` for external PostgreSQL / Supabase / Neon / local Postgres, with automatic embedded PGlite PostgreSQL fallback when `USE_EMBEDDED_PG_FALLBACK=true`).

## Environment Variables

### Backend (`backend/.env`)
- `PORT=5000`
- `NODE_ENV=development`
- `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/paperflow_ai`
- `SUPABASE_URL=https://your-project-ref.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key`
- `USE_EMBEDDED_PG_FALLBACK=true`
- `PGLITE_DATA_DIR=.pglite-data`
- `JWT_SECRET=<your-secret>`
- `JWT_EXPIRES_IN=24h`
- `CORS_ORIGIN=http://localhost:5173`
- `AT_RISK_THRESHOLD_MINUTES=30`
- `DELAY_THRESHOLD_MINUTES=0`
- `SIMULATION_DEFAULT_INTERVAL_MS=2500`
- `OSRM_BASE_URL=` (optional external routing endpoint)

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL=http://localhost:5000`
- `VITE_SOCKET_URL=http://localhost:5000`
- `NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key`

## Supabase Setup & Demo Seed Data

1. Paste and run [supabase/schema_and_seed.sql](./supabase/schema_and_seed.sql) in your **Supabase SQL Editor** to create all 7 tables (`users`, `suppliers`, `warehouses`, `vehicles`, `drivers`, `shipments`, `notifications`), indexes, RLS, and 16 Dunder Mifflin demo shipments.
2. Set your Supabase PostgreSQL URI (`Settings → Database → Connection string`) as `DATABASE_URL` in `backend/.env` (SSL is enabled automatically for Supabase hosts) and run `npm run seed` if you want to seed programmatically.

## Running the Application

```bash
# Install all dependencies
npm run install:all

# Start backend (port 5000)
npm run dev:backend

# Start frontend (port 5173)
npm run dev:frontend

# Run end-to-end backend & Socket.IO tests
npm run test:backend
```

## Demo Credentials & Role Access

See [ROLE_BASED_ACCESS_AND_UI.md](./ROLE_BASED_ACCESS_AND_UI.md) for the full RBAC and field-visibility matrix.

- **Admin (Primary)**: `admin@paperflow.ai` / `Admin@123` (or `michael.scott@dundermifflin.com` / `dundermifflin123`)
- **Dispatcher**: `dispatcher@paperflow.ai` / `Dispatch@123` (or `dwight.schrute@dundermifflin.com` / `dundermifflin123`)
- **Driver (Mode A Real GPS)**: `driver@paperflow.ai` / `Driver@123` (or `darryl.philbin@dundermifflin.com` / `dundermifflin123`)
- **Public Customer Tracking**: `/track/DM-2026-0001` (no login required)
