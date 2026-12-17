# PaperFlow AI — Role-Based Access Control (RBAC) & UI Visibility Matrix

This document defines the strict **UI visibility**, **API authorization**, **field-level data projection**, and **Socket.IO room isolation** across the four user tiers in PaperFlow AI.

---

## 1. Roles & Demo Accounts

| Role | Account Name | Email | Password | Scope |
|---|---|---|---|---|
| **Admin** | PaperFlow Admin | `admin@paperflow.ai` | `Admin@123` | Full executive & system-wide access |
| **Admin (Alt)** | Michael Scott | `michael.scott@dundermifflin.com` | `dundermifflin123` | Full executive & system-wide access |
| **Dispatcher** | PaperFlow Dispatcher | `dispatcher@paperflow.ai` | `Dispatch@123` | Fleet dispatch & operational control (no admin overrides or PII) |
| **Dispatcher (Alt)** | Dwight Schrute | `dwight.schrute@dundermifflin.com` | `dundermifflin123` | Fleet dispatch & operational control (no admin overrides or PII) |
| **Driver** | PaperFlow Driver | `driver@paperflow.ai` | `Driver@123` | Assigned loads only (`DRV-001`) + Mode A Real GPS |
| **Driver (Alt)** | Darryl Philbin | `darryl.philbin@dundermifflin.com` | `dundermifflin123` | Assigned loads only (`DRV-001`) + Mode A Real GPS |
| **Public Customer** | Anonymous / Customer | *(No login required)* | — | `/track/DM-2026-0001` safe tracking portal only |

---

## 2. UI Views & Feature Visibility Matrix

| Feature / UI Element | Admin | Dispatcher | Driver (`DRV-001`) | Public (`/track/:tn`) |
|---|---|---|---|---|
| **Dashboard Title** | Executive Supply Chain Control Tower | Dispatch Operations Console | Driver Route Console | Public Customer Tracking |
| **KPI Cards** | 6 Fleet KPIs (incl. On-Time Delivery %) | 6 Fleet KPIs | 4 Driver-Scoped KPIs (Assigned, Active, Delays, Completed) | None (single shipment summary) |
| **Executive SLA Performance Chart** | Visible (`ADMIN` badge) | Hidden (replaced by Dispatch Status Breakdown) | Hidden | Hidden |
| **Live Tracking Map** | All fleet shipments | All fleet shipments | Assigned shipments only | Single tracked shipment only |
| **Create Shipment (`+ Create Shipment`)** | Visible & Enabled | Visible & Enabled | Hidden | Hidden |
| **Demo Control Panel (Mode B Sim)** | Visible (Full access + Thresholds + Seed Reset) | Visible (Sim & Delay Triggers; Thresholds read-only; Reset hidden) | Hidden | Hidden |
| **Mode A – Real Device GPS Sharing** | Visible on Shipment Details | Hidden | Prominent on Driver Console & Shipment Details | Hidden |
| **Shipment Table Columns** | All columns (incl. Supplier) | All columns (incl. Supplier) | Hides `Supplier` column & supplier filter | N/A |
| **Status Transitions** | All valid transitions + Admin Correction Override on `Delivered` / `Cancelled` | All valid forward & exception transitions (no terminal override) | Active delivery milestones only (`In Transit`, `Arrived at Checkpoint`, `Out for Delivery`, `Delivered`, `Failed Delivery`, `Delayed`) | Read-only |
| **Notifications & Activity Feed** | All company notifications | All company notifications | Only notifications for assigned shipments | None |

---

## 3. Sensitive Data & Field-Level Projection (`toShipmentForRole` / `toPublicShipment`)

Enforced server-side in [sanitizers.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/utils/sanitizers.ts):

| Data Field | Admin | Dispatcher | Driver | Public Customer |
|---|---|---|---|---|
| `shipmentId`, `trackingNumber`, `product`, `quantity` | Visible | Visible | Visible | Visible |
| `origin`, `destination`, `expectedDelivery`, `estimatedDelivery`, `actualDelivery` | Visible | Visible | Visible | Visible (city/state/facility name) |
| `supplier.name`, `supplier.contactName`, `supplier.phone` | Visible | Visible | **Stripped** | **Stripped** |
| `supplier.email` | Visible | **Stripped** | **Stripped** | **Stripped** |
| `driver.name`, `driver.phone` | Visible | Visible | Visible (own profile) | **Stripped** |
| `driver.licenseNumber` (CDL PII) | Visible | **Stripped** | **Stripped** | **Stripped** |
| `vehicle.registration` | Visible | Visible | Visible | **Stripped** |
| `orderReference` | Visible | Visible | Visible | **Stripped** |
| `internalNotes` | Visible | Visible | **Stripped** | **Stripped** |
| `delayReason` | Visible | Visible | Visible (operational) | **Stripped** |
| `statusHistory[].updatedBy`, `notes` | Visible | Visible | Visible (without `isCorrection`) | **Stripped** (status, timestamp, location only) |
| `locationHistory` raw telemetry | Visible | Visible | Visible | **Stripped** |

---

## 4. Backend Endpoint & Socket.IO Enforcement

- **REST API Isolation** ([shipmentRoutes.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/routes/shipmentRoutes.ts), [notificationRoutes.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/routes/notificationRoutes.ts), [metaRoutes.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/routes/metaRoutes.ts)):
  - `GET /api/shipments` & `GET /api/shipments/stats`: Drivers are automatically scoped to `driver.driverId = req.user.driverId`.
  - `GET /api/shipments/:id` & `GET /api/shipments/:id/history` & `PATCH /api/shipments/:id/status` & `PATCH /api/shipments/:id/location`: Return `403 Forbidden` if a Driver attempts to access or mutate a shipment not assigned to them.
  - `GET /api/notifications`: Drivers only receive notifications matching their assigned `shipmentId`s.
  - `GET /api/meta/resources`: Blocked (`403`) for Drivers; Dispatcher response masks `supplier.email` and `driver.licenseNumber`.
  - `PATCH /api/meta/delay-config` & `POST /api/meta/demo/reset`: Restricted exclusively to `admin` (`403` for Dispatcher and Driver).
  - `GET /api/shipments/tracking/:trackingNumber`: Public, rate-limited (60 req/min/IP), returns `toPublicShipment` only.
- **Socket.IO Room Isolation** ([socketService.ts](file:///c:/Users/varun/OneDrive/Desktop/supply%20chain/backend/src/services/socketService.ts)):
  - Admins receive `role:admin` & `shipment:<id>:admin` (full payload).
  - Dispatchers receive `role:dispatcher` & `shipment:<id>:dispatcher` (dispatcher-projected payload).
  - Drivers never join the global `dashboard` room; they join `driver:<driverId>` and may only subscribe to `shipment:<id>:driver` for shipments assigned to their `driverId`.
  - Public tracking viewers join `tracking:<trackingNumber>` and receive strictly `toPublicShipment` payloads.
