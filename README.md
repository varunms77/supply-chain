# PaperFlow AI — Real-Time Shipment Tracking & Visibility System

**Checkpoint 1** of **PaperFlow AI – Intelligent Supply Chain Control Tower**, built for the **Dunder Mifflin Supply Chain Disaster** hackathon.

## Architecture Overview

- **Frontend (`frontend/`)**: React 19, Vite, TypeScript, Tailwind CSS, Leaflet + OpenStreetMap, Socket.IO Client, Recharts.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Mongoose, Socket.IO Server, JWT Authentication & RBAC, Zod validation, Express Rate Limiting.
- **Database**: MongoDB (`MONGODB_URI` for MongoDB Atlas / local MongoDB, with automatic `mongodb-memory-server` fallback for local zero-setup execution).

## Environment Variables

### Backend (`backend/.env`)
- `PORT=5000`
- `NODE_ENV=development`
- `MONGODB_URI=mongodb://127.0.0.1:27017/paperflow_ai`
- `USE_IN_MEMORY_DB_FALLBACK=true`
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

## Demo Credentials

- **Admin**: `michael.scott@dundermifflin.com` / `dundermifflin123`
- **Dispatcher**: `dwight.schrute@dundermifflin.com` / `dundermifflin123`
- **Driver (Mode A Real GPS)**: `darryl.philbin@dundermifflin.com` / `dundermifflin123`
- **Public Customer Tracking**: `/track/DM-2026-0001` (no login required)
