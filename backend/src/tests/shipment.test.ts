import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as createClient, Socket } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { createApp } from '../server';
import { initSocketServer } from '../services/socketService';
import { seedDatabase } from '../scripts/seedData';
import { gpsSimulationService } from '../services/gpsSimulationService';
import { Shipment } from '../models/Shipment';
import { Notification } from '../models/Notification';

let server: http.Server;
let baseUrl: string;
let adminToken: string;
let driverToken: string;

async function apiJson(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const body = await res.json();
  return { status: res.status, body };
}

function waitForSocketEvent(socket: Socket, event: string, timeoutMs = 6000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const handler = (payload: any) => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}

describe('PaperFlow AI — End-to-End Real-Time Shipment Lifecycle', () => {
  before(async () => {
    await connectDatabase();
    await seedDatabase({ forceReset: true });

    const app = createApp();
    server = http.createServer(app);
    initSocketServer(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const adminLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'michael.scott@dundermifflin.com',
        password: 'dundermifflin123',
      }),
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.body.data.token;

    const driverLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'darryl.philbin@dundermifflin.com',
        password: 'dundermifflin123',
      }),
    });
    assert.equal(driverLogin.status, 200);
    driverToken = driverLogin.body.data.token;
  });

  after(async () => {
    gpsSimulationService.stopAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
  });

  it('seeds at least 15 Dunder Mifflin shipments including DM-SHP-1001 / DM-2026-0001', async () => {
    const res = await apiJson('/api/shipments?limit=50', {}, adminToken);
    assert.equal(res.status, 200);
    assert.ok(res.body.data.shipments.length >= 15);
    const primary = res.body.data.shipments.find((s: any) => s.shipmentId === 'DM-SHP-1001');
    assert.ok(primary);
    assert.equal(primary.trackingNumber, 'DM-2026-0001');
    assert.equal(primary.product.name, 'A4 Copy Paper');
  });

  it('blocks unauthorized users from creating or modifying shipments (RBAC)', async () => {
    const unauthCreate = await apiJson('/api/shipments', {
      method: 'POST',
      body: JSON.stringify({ orderReference: 'PO-UNAUTH' }),
    });
    assert.equal(unauthCreate.status, 401);

    // Driver cannot create shipments or start simulation
    const driverCreate = await apiJson(
      '/api/shipments',
      {
        method: 'POST',
        body: JSON.stringify({ orderReference: 'PO-DRIVER-TRY' }),
      },
      driverToken
    );
    assert.equal(driverCreate.status, 403);

    const driverSim = await apiJson(
      '/api/shipments/DM-SHP-1001/simulation/start',
      { method: 'POST' },
      driverToken
    );
    assert.equal(driverSim.status, 403);
  });

  it('executes full lifecycle: create -> PostgreSQL save -> simulated GPS movement -> delay alert -> status transition -> delivery -> public safe tracking & socket reconnect', async () => {
    const socket = createClient(baseUrl, {
      auth: { token: adminToken },
      transports: ['websocket'],
    });
    const publicSocket = createClient(baseUrl, { transports: ['websocket'], autoConnect: false });

    try {
      await waitForSocketEvent(socket, 'connect');

      // 1. Create a new shipment & verify socket shipment:created + PostgreSQL persistence
      const createdPromise = waitForSocketEvent(socket, 'shipment:created');
      const createRes = await apiJson(
        '/api/shipments',
        {
          method: 'POST',
          body: JSON.stringify({
            orderReference: 'PO-TEST-9001',
            product: {
              name: 'A4 Copy Paper Executive',
              category: 'Office Copy',
              paperType: '90gsm Bright White',
            },
            quantity: 450,
            unit: 'boxes',
            priority: 'express',
            supplierId: 'SUP-A',
            originWarehouseId: 'WH-SCR-01',
            destinationWarehouseId: 'WH-NYC-01',
            vehicleRegistration: 'Truck DM-TRK-01',
            driverName: 'Darryl Philbin',
            driverPhone: '+1-570-555-0101',
            dispatchDate: new Date().toISOString(),
            expectedDelivery: new Date(Date.now() + 4 * 3600000).toISOString(),
            internalNotes: 'CONFIDENTIAL_INTERNAL_TEST_NOTE',
          }),
        },
        adminToken
      );

      assert.equal(createRes.status, 201);
      const createdShipment = createRes.body.data.shipment;
      assert.ok(createdShipment.shipmentId.startsWith('DM-SHP-'));
      assert.ok(createdShipment.trackingNumber.startsWith('DM-2026-'));

      const createdEvt = await createdPromise;
      assert.equal(createdEvt.shipmentId, createdShipment.shipmentId);

      // 2. Confirm saved in PostgreSQL
      const inDb = await Shipment.findById(createdShipment._id);
      assert.ok(inDb);
      assert.equal(inDb.orderReference, 'PO-TEST-9001');
      const initialLat = inDb.currentLocation.lat;
      const initialLng = inDb.currentLocation.lng;

      // Join targeted shipment room & public tracking room
      socket.emit('join:shipment', createdShipment.shipmentId);

      publicSocket.connect();
      await waitForSocketEvent(publicSocket, 'connect');
      publicSocket.emit('join:tracking', createdShipment.trackingNumber);

      // 3. Start simulated GPS tracking & verify coordinates move and persist
      const locPromise = waitForSocketEvent(socket, 'shipment:locationUpdated', 5000);
      const publicLocPromise = waitForSocketEvent(publicSocket, 'shipment:locationUpdated', 5000);
      const simStart = await apiJson(
        `/api/shipments/${createdShipment._id}/simulation/start`,
        {
          method: 'POST',
          body: JSON.stringify({ intervalMs: 900, speedMultiplier: 2 }),
        },
        adminToken
      );
      assert.equal(simStart.status, 200);
      assert.equal(simStart.body.data.shipment.trackingMode, 'simulated');
      assert.equal(simStart.body.data.shipment.simulationState.active, true);

      const locEvt = await locPromise;
      assert.equal(locEvt.shipment.currentLocation.source, 'simulated');
      assert.ok(
        locEvt.shipment.currentLocation.lat !== initialLat ||
          locEvt.shipment.currentLocation.lng !== initialLng
      );

      // Public room receives sanitized update without internalNotes or driver phone
      const pubEvt = await publicLocPromise;
      assert.equal((pubEvt.shipment as any).internalNotes, undefined);
      assert.equal((pubEvt.shipment as any).driver, undefined);

      // Verify location persisted in PostgreSQL
      const afterSimDb = await Shipment.findById(createdShipment._id);
      assert.ok(afterSimDb && afterSimDb.locationHistory.length >= 2);

      // Pause and stop simulation cleanly
      const simStop = await apiJson(
        `/api/shipments/${createdShipment._id}/simulation/stop`,
        { method: 'POST' },
        adminToken
      );
      assert.equal(simStop.status, 200);
      assert.equal(simStop.body.data.shipment.simulationState.active, false);

      // 4. Trigger delay & verify shipment:delayed + Notification creation
      const delayEvtPromise = waitForSocketEvent(socket, 'shipment:delayed');
      const notifEvtPromise = waitForSocketEvent(socket, 'notification:new');
      const delayRes = await apiJson(
        `/api/shipments/${createdShipment._id}/demo/trigger-delay`,
        {
          method: 'POST',
          body: JSON.stringify({ delayMinutes: 60, reason: 'Bridge closure test' }),
        },
        adminToken
      );
      assert.equal(delayRes.status, 200);
      assert.equal(delayRes.body.data.shipment.delayStatus, 'Delayed');
      assert.ok(delayRes.body.data.shipment.delayMinutes >= 55);

      const delayEvt = await delayEvtPromise;
      assert.equal(delayEvt.shipmentId, createdShipment.shipmentId);
      const notifEvt = await notifEvtPromise;
      assert.equal(notifEvt.notification.shipmentId, createdShipment.shipmentId);

      const notifDb = await Notification.findOne({
        shipmentId: createdShipment.shipmentId,
        eventType: 'shipment:delayed',
      });
      assert.ok(notifDb);

      // 5. Update status -> Out for Delivery -> Delivered, verify actualDelivery recorded
      const statusEvtPromise = waitForSocketEvent(socket, 'shipment:statusUpdated');
      const ofdRes = await apiJson(
        `/api/shipments/${createdShipment._id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Out for Delivery',
            location: 'Manhattan Local Terminal',
            notes: 'Final-mile courier dispatched',
          }),
        },
        adminToken
      );
      assert.equal(ofdRes.status, 200);
      await statusEvtPromise;

      const deliveredPromise = waitForSocketEvent(socket, 'shipment:delivered');
      const delivRes = await apiJson(
        `/api/shipments/${createdShipment._id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Delivered',
            location: 'New York Distribution Center Dock 2',
            notes: 'Signed by warehouse manager',
          }),
        },
        adminToken
      );
      assert.equal(delivRes.status, 200);
      assert.equal(delivRes.body.data.shipment.currentStatus, 'Delivered');
      assert.ok(delivRes.body.data.shipment.actualDelivery);
      assert.ok(delivRes.body.data.shipment.statusHistory.length >= 4);
      await deliveredPromise;

      // Verify cannot move Delivered back to In Transit without Admin Correction
      const invalidRevert = await apiJson(
        `/api/shipments/${createdShipment._id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'In Transit' }),
        },
        adminToken
      );
      assert.equal(invalidRevert.status, 400);

      // 6. Verify public tracking REST endpoint exposes safe info only
      const pubRes = await apiJson(`/api/shipments/tracking/${createdShipment.trackingNumber}`);
      assert.equal(pubRes.status, 200);
      const pubShp = pubRes.body.data.shipment;
      assert.equal(pubShp.currentStatus, 'Delivered');
      assert.ok(pubShp.actualDelivery);
      assert.equal(pubShp.internalNotes, undefined);
      assert.equal(pubShp.driver, undefined);
      assert.equal(pubShp.supplier, undefined);

      // 7. Test Socket.IO reconnection
      socket.disconnect();
      assert.equal(socket.connected, false);
      const reconnected = waitForSocketEvent(socket, 'connect');
      socket.connect();
      await reconnected;
      assert.equal(socket.connected, true);

      // 8. Verify live dashboard stats reflect delivered count
      const statsRes = await apiJson('/api/shipments/stats', {}, adminToken);
      assert.equal(statsRes.status, 200);
      assert.ok(statsRes.body.data.totalShipments >= 17);
      assert.ok(statsRes.body.data.delivered >= 5);
    } finally {
      socket.disconnect();
      publicSocket.disconnect();
    }
  });

  it('supports Mode A Real GPS driver location updates, delay status distinction, and admin correction workflow', async () => {
    // 1. Driver pushes Real GPS update to assigned shipment DM-SHP-1001
    const gpsRes = await apiJson(
      '/api/shipments/DM-SHP-1001/location',
      {
        method: 'PATCH',
        body: JSON.stringify({
          lat: 41.0215,
          lng: -74.6821,
          accuracy: 8,
          speed: 74.5,
          heading: 105,
          source: 'real_gps',
        }),
      },
      driverToken
    );
    assert.equal(gpsRes.status, 200);
    assert.equal(gpsRes.body.data.shipment.trackingMode, 'real_gps');
    assert.equal(gpsRes.body.data.shipment.currentLocation.source, 'real_gps');
    assert.equal(gpsRes.body.data.shipment.currentLocation.lat, 41.0215);

    // 2. Driver cannot push Real GPS update to shipment assigned to another driver (DM-SHP-1002 -> Roy Anderson)
    const forbiddenGps = await apiJson(
      '/api/shipments/DM-SHP-1002/location',
      {
        method: 'PATCH',
        body: JSON.stringify({ lat: 40.5, lng: -75.2, source: 'real_gps' }),
      },
      driverToken
    );
    assert.equal(forbiddenGps.status, 403);

    // 3. Delay distinction: DM-SHP-1001 is On Time, DM-SHP-1003 is At Risk, DM-SHP-1002 is Delayed, DM-SHP-1008 is Delivered
    const [s1, s2, s3, s8] = await Promise.all([
      apiJson('/api/shipments/DM-SHP-1001', {}, adminToken),
      apiJson('/api/shipments/DM-SHP-1002', {}, adminToken),
      apiJson('/api/shipments/DM-SHP-1003', {}, adminToken),
      apiJson('/api/shipments/DM-SHP-1008', {}, adminToken),
    ]);
    assert.equal(s1.body.data.shipment.delayStatus, 'On Time');
    assert.equal(s2.body.data.shipment.delayStatus, 'Delayed');
    assert.equal(s3.body.data.shipment.delayStatus, 'At Risk');
    assert.equal(s8.body.data.shipment.delayStatus, 'Delivered');

    // 4. Admin correction workflow allows overriding Delivered -> In Transit with reason
    const correctionRes = await apiJson(
      '/api/shipments/DM-SHP-1008/status',
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'In Transit',
          isCorrection: true,
          correctionReason: 'Dock scan error — pallet still on truck',
          location: 'Secaucus NJ',
        }),
      },
      adminToken
    );
    assert.equal(correctionRes.status, 200);
    assert.equal(correctionRes.body.data.shipment.currentStatus, 'In Transit');
    const lastHist =
      correctionRes.body.data.shipment.statusHistory[
        correctionRes.body.data.shipment.statusHistory.length - 1
      ];
    assert.equal(lastHist.isCorrection, true);
  });

  it('enforces strict role-based data scoping across Admin, Dispatcher, Driver, and Public', async () => {
    const dispLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'dwight.schrute@dundermifflin.com',
        password: 'dundermifflin123',
      }),
    });
    assert.equal(dispLogin.status, 200);
    const dispatcherToken = dispLogin.body.data.token;

    // 1. Driver list only returns shipments assigned to DRV-001 and strips supplier/internalNotes/licenseNumber
    const drvList = await apiJson('/api/shipments?limit=50', {}, driverToken);
    assert.equal(drvList.status, 200);
    assert.ok(drvList.body.data.shipments.length > 0);
    assert.ok(drvList.body.data.shipments.length < 16);
    for (const s of drvList.body.data.shipments) {
      assert.equal(s.driver.driverId, 'DRV-001');
      assert.equal(s.supplier, undefined);
      assert.equal(s.internalNotes, undefined);
      assert.equal(s.driver.licenseNumber, undefined);
    }

    // 2. Driver cannot view unassigned shipment DM-SHP-1002 or company resources
    const drvForbiddenView = await apiJson('/api/shipments/DM-SHP-1002', {}, driverToken);
    assert.equal(drvForbiddenView.status, 403);
    const drvForbiddenMeta = await apiJson('/api/meta/resources', {}, driverToken);
    assert.equal(drvForbiddenMeta.status, 403);

    // 3. Dispatcher sees supplier name/phone & internalNotes, but driver licenseNumber & supplier email are masked
    const dispDetail = await apiJson('/api/shipments/DM-SHP-1001', {}, dispatcherToken);
    assert.equal(dispDetail.status, 200);
    assert.ok(dispDetail.body.data.shipment.supplier.name);
    assert.equal(dispDetail.body.data.shipment.supplier.email, undefined);
    assert.equal(dispDetail.body.data.shipment.driver.licenseNumber, undefined);

    // Dispatcher cannot modify global delay config (admin-only)
    const dispConfigPatch = await apiJson(
      '/api/meta/delay-config',
      { method: 'PATCH', body: JSON.stringify({ atRiskThresholdMinutes: 45 }) },
      dispatcherToken
    );
    assert.equal(dispConfigPatch.status, 403);

    // 4. Admin sees full unmasked record including driver licenseNumber, supplier email, and internalNotes
    const adminDetail = await apiJson('/api/shipments/DM-SHP-1001', {}, adminToken);
    assert.equal(adminDetail.status, 200);
    assert.ok(adminDetail.body.data.shipment.driver.licenseNumber);
    assert.ok(adminDetail.body.data.shipment.supplier.email);
    assert.ok(adminDetail.body.data.shipment.internalNotes);
  });

  it('supports user registration, duplicate prevention, and trimmed/case-insensitive login', async () => {
    const regRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Jim Halpert',
        email: '  Jim.Halpert@DunderMifflin.com ',
        password: 'paperpassword123',
        role: 'dispatcher',
      }),
    });
    assert.equal(regRes.status, 201);
    assert.ok(regRes.body.data.token);
    assert.equal(regRes.body.data.user.email, 'jim.halpert@dundermifflin.com');
    assert.equal(regRes.body.data.user.role, 'dispatcher');

    // Duplicate registration returns 409
    const dupRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Jim Halpert',
        email: 'jim.halpert@dundermifflin.com',
        password: 'paperpassword123',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Login with mixed-case / whitespace email succeeds
    const loginRes = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: ' JIM.HALPERT@dundermifflin.com ',
        password: 'paperpassword123',
      }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.token);

    // Primary PaperFlow Admin account works
    const pfAdminRes = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@paperflow.ai',
        password: 'Admin@123',
      }),
    });
    assert.equal(pfAdminRes.status, 200);
    assert.equal(pfAdminRes.body.data.user.role, 'admin');
  });
});
