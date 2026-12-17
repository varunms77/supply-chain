# PaperFlow AI — Role-Based Access Control (RBAC) & UI Visibility Matrix

This document defines the **UI visibility**, **API authorization**, **field-level data projection**, and **Socket.IO room isolation** across all four authenticated roles in PaperFlow AI (Checkpoints 1 & 2). Public customer tracking has been removed—all operational endpoints and Socket.IO connections require a valid JWT.

---

## 1. Roles & Demo Accounts

| Role | Account Name | Email | Password | Scope |
|---|---|---|---|---|
| **Admin** | PaperFlow Admin | `admin@paperflow.ai` | `Admin@123` | Full executive visibility, SLA analytics, reorder approvals & system governance |
| **Admin (Alt)** | Michael Scott | `michael.scott@dundermifflin.com` | `dundermifflin123` | Full executive & system-wide access |
| **Dispatcher** | PaperFlow Dispatcher | `dispatcher@paperflow.ai` | `Dispatch@123` | Fleet dispatch, Mode B simulation, What-If simulator, read-only inventory visibility |
| **Dispatcher (Alt)** | Dwight Schrute | `dwight.schrute@dundermifflin.com` | `dundermifflin123` | Fleet dispatch & operational control |
| **Warehouse Operator** | Bengaluru Warehouse Ops | `operator@paperflow.ai` | `Warehouse@123` | Assigned warehouse (`WH-BLR-01`) inventory, receipts & adjustments only |
| **Warehouse Operator (Alt)** | Erin Hannon | `erin.hannon@dundermifflin.com` | `dundermifflin123` | Assigned warehouse (`WH-BLR-01`) operations |
| **Driver** | PaperFlow Driver | `driver@paperflow.ai` | `Driver@123` | Assigned loads only (`DRV-001`) + Mode A Real GPS (no inventory access) |
| **Driver (Alt)** | Darryl Philbin | `darryl.philbin@dundermifflin.com` | `dundermifflin123` | Assigned loads only (`DRV-001`) |

---

## 2. UI Views & Feature Visibility Matrix

| Feature / UI Element | Admin | Dispatcher | Warehouse Operator (`WH-BLR-01`) | Driver (`DRV-001`) |
|---|---|---|---|---|
| **Landing Page (`/home` or unauthenticated `/`)** | PaperFlow AI Landing Page | PaperFlow AI Landing Page | PaperFlow AI Landing Page | PaperFlow AI Landing Page |
| **Workspace Home (authenticated `/`)** | Control Tower Dashboard | Dispatch Operations Console | Redirects to Inventory Predictor (`/inventory`) | Driver Route Console |
| **Shipments Registry (`/shipments`)** | All fleet shipments | All fleet shipments | Inbound & operational shipments | Assigned deliveries only |
| **Inventory Predictor (`/inventory`)** | All warehouses, ML forecasts, What-If Simulator, Agent & Approvals | Read-only inventory, forecasts, incoming shipments, What-If Simulator | Assigned warehouse (`WH-BLR-01`) stock, receipts & adjustments | **Blocked (`403` / Hidden)** |
| **Approve / Reject Reorder Recommendations** | Visible & Enabled | Hidden (`403` on API) | Hidden (`403` on API) | Hidden (`403` on API) |
| **Record Stock Consumption / Adjustments / Receipts** | Visible & Enabled | Hidden (`403` on API) | Visible & Enabled (`WH-BLR-01` only) | Hidden (`403` on API) |
| **Create Shipment & Mode B Demo Simulator** | Visible & Enabled | Visible & Enabled | Hidden | Hidden |
| **Mode A – Real Device GPS Sharing** | Visible on Shipment Details | Hidden | Hidden | Prominent on Driver Console & Details |
| **Admin Status Correction Override** | Enabled | Hidden (`403`) | Hidden (`403`) | Hidden (`403`) |

---

## 3. Backend Endpoint & Socket.IO Enforcement

- **Inventory APIs** ([inventoryRoutes.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/routes/inventoryRoutes.ts)):
  - `GET /api/inventory*`: Allowed for `admin`, `dispatcher`, `warehouse_operator` (automatically filtered to `req.user.warehouseIds` for warehouse operators; `403` for `driver`, `401` unauthenticated).
  - `POST /api/inventory`, `PATCH /api/inventory/:productId`, `POST /api/inventory/transactions`, `POST /api/inventory/receipts`: Restricted to `admin` and `warehouse_operator` (enforces `assertWarehouseAccess` per warehouse).
  - `POST /api/inventory/recommendations/:id/approve` & `reject`: Restricted exclusively to `admin`.
  - `POST /api/inventory/simulate`: Restricted to `admin` and `dispatcher` (non-mutating).
- **Socket.IO Rooms** ([socketService.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/services/socketService.ts)):
  - Every Socket.IO connection requires a valid JWT in `handshake.auth.token`.
  - Inventory events (`inventory:updated`, `inventory:lowStock`, `inventory:stockoutRisk`, `inventory:forecastUpdated`, `inventory:reorderRecommended`, `inventory:reorderApproved`, `inventory:shipmentReceived`) emit to `inventory:all` (`admin`/`dispatcher`) and `inventory:warehouse:<warehouseId>` (`warehouse_operator`).
  - Drivers only receive shipment events on `driver:<driverId>`.
