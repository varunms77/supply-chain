import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as createClient, Socket } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { createApp } from '../server';
import { initSocketServer } from '../services/socketService';
import { seedDatabase } from '../scripts/seedData';
import { gpsSimulationService } from '../services/gpsSimulationService';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { DemandHistory } from '../models/DemandHistory';

let server: http.Server;
let baseUrl: string;
let adminToken: string;
let dispatcherToken: string;
let warehouseOpToken: string;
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
  if (token) headers.Authorization = `Bearer ${token}`;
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

describe('PaperFlow AI Checkpoint 2 — Inventory Predictor, ML Forecast, Agent & Shipment Integration', () => {
  before(async () => {
    await connectDatabase();
    await seedDatabase({ forceReset: true });

    const app = createApp();
    server = http.createServer(app);
    initSocketServer(server);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const login = async (email: string, password: string) => {
      const r = await apiJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      assert.equal(r.status, 200);
      return r.body.data.token as string;
    };

    adminToken = await login('admin@paperflow.ai', 'Admin@123');
    dispatcherToken = await login('dispatcher@paperflow.ai', 'Dispatch@123');
    warehouseOpToken = await login('operator@paperflow.ai', 'Warehouse@123');
    driverToken = await login('driver@paperflow.ai', 'Driver@123');
  });

  after(async () => {
    gpsSimulationService.stopAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
  });

  it('enforces strict RBAC across Admin, Dispatcher, Warehouse Operator, Driver, and Unauthenticated Public', async () => {
    // 1. Unauthenticated / customer cannot access internal inventory
    const unauth = await apiJson('/api/inventory');
    assert.equal(unauth.status, 401);

    // 2. Driver cannot access inventory
    const drv = await apiJson('/api/inventory', {}, driverToken);
    assert.equal(drv.status, 403);

    // 3. Warehouse operator (WH-BLR-01) sees only WH-BLR-01 items and gets 403 for WH-MYS-01
    const whList = await apiJson('/api/inventory', {}, warehouseOpToken);
    assert.equal(whList.status, 200);
    assert.ok(whList.body.data.items.length > 0);
    for (const item of whList.body.data.items) {
      assert.equal(item.warehouseId, 'WH-BLR-01');
    }
    const whForbidden = await apiJson('/api/inventory?warehouseId=WH-MYS-01', {}, warehouseOpToken);
    assert.equal(whForbidden.status, 403);

    // 4. Dispatcher can read inventory & run simulator, but CANNOT adjust stock or approve recommendations
    const dispRead = await apiJson('/api/inventory', {}, dispatcherToken);
    assert.equal(dispRead.status, 200);

    const dispTx = await apiJson(
      '/api/inventory/transactions',
      {
        method: 'POST',
        body: JSON.stringify({
          productId: 'PRD-A4-COPY',
          warehouseId: 'WH-BLR-01',
          type: 'consumption',
          quantity: 5,
          reason: 'Unauthorized test',
        }),
      },
      dispatcherToken
    );
    assert.equal(dispTx.status, 403);
  });

  it('creates inventory product, records consumption/adjustments, audits history, and handles insufficient-history forecasting', async () => {
    const createRes = await apiJson(
      '/api/inventory',
      {
        method: 'POST',
        body: JSON.stringify({
          productId: 'PRD-NEW-BLUE',
          productName: 'Blueprint Plotter Roll 36in',
          paperType: '85gsm Engineering Bond',
          paperSize: '36in',
          productCategory: 'Technical Print',
          sku: 'DM-PLT-36',
          unit: 'rolls',
          warehouseId: 'WH-BLR-01',
          currentStock: 80,
          reservedStock: 10,
          reorderLevel: 50,
          safetyStock: 20,
          leadTimeDays: 4,
          averageDailyDemand: 12,
          supplierIds: ['SUP-B'],
        }),
      },
      warehouseOpToken
    );
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.item.availableStock, 70);

    // Record consumption
    const consumeRes = await apiJson(
      '/api/inventory/transactions',
      {
        method: 'POST',
        body: JSON.stringify({
          productId: 'PRD-NEW-BLUE',
          warehouseId: 'WH-BLR-01',
          type: 'consumption',
          quantity: 15,
          reason: 'Architectural client order fulfillment',
        }),
      },
      warehouseOpToken
    );
    assert.equal(consumeRes.status, 201);
    assert.equal(consumeRes.body.data.item.currentStock, 65);
    assert.equal(consumeRes.body.data.item.availableStock, 55);

    // Update threshold
    const patchRes = await apiJson(
      '/api/inventory/PRD-NEW-BLUE',
      {
        method: 'PATCH',
        body: JSON.stringify({ warehouseId: 'WH-BLR-01', reorderLevel: 60 }),
      },
      warehouseOpToken
    );
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.item.reorderLevel, 60);

    // Verify audit history & insufficient-history warning on new product
    const detailRes = await apiJson(
      '/api/inventory/PRD-NEW-BLUE?warehouseId=WH-BLR-01',
      {},
      warehouseOpToken
    );
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.body.data.transactions.length >= 2);
    assert.equal(detailRes.body.data.forecasts[0].dataSufficiency, 'insufficient_baseline_used');

    // Run forecast on product with 35 days of history (PRD-A4-COPY) -> evaluated MAE & RMSE
    const fRes = await apiJson(
      '/api/inventory/forecast/run',
      {
        method: 'POST',
        body: JSON.stringify({
          productId: 'PRD-A4-COPY',
          warehouseId: 'WH-BLR-01',
          horizons: [7, 14, 30],
        }),
      },
      adminToken
    );
    assert.equal(fRes.status, 200);
    assert.equal(fRes.body.data.forecasts.length, 3);
    assert.ok(fRes.body.data.forecasts[0].mae !== undefined);
    assert.ok(fRes.body.data.forecasts[0].rmse !== undefined);
  });

  it('executes Checkpoint 1 <-> 2 demo scenario: incoming shipment -> delay -> risk recalculation -> Agent -> Admin approval -> idempotent receipt & What-If simulation', async () => {
    const socket = createClient(baseUrl, {
      auth: { token: adminToken },
      transports: ['websocket'],
    });

    try {
      await waitForSocketEvent(socket, 'connect');

      // 1. Verify A4 Copy Paper at Bengaluru Central Warehouse starts with 100 current, 10 reserved, 90 available, 50 incoming (DM-SHP-1017)
      const a4Before = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        adminToken
      );
      assert.equal(a4Before.status, 200);
      assert.equal(a4Before.body.data.item.currentStock, 100);
      assert.equal(a4Before.body.data.item.reservedStock, 10);
      assert.equal(a4Before.body.data.item.availableStock, 90);
      assert.equal(a4Before.body.data.evaluation.incomingStock, 50);
      assert.ok(
        ['Critical', 'At Risk'].includes(a4Before.body.data.evaluation.riskLevel)
      );

      // 2. Create a new incoming shipment -> incomingQuantity increases, availableStock unchanged
      const invUpdatePromise = waitForSocketEvent(socket, 'inventory:updated');
      const newShpRes = await apiJson(
        '/api/shipments',
        {
          method: 'POST',
          body: JSON.stringify({
            orderReference: 'PO-BLR-TEST-200',
            product: {
              name: 'A4 Copy Paper',
              category: 'Office Copy',
              paperType: '80gsm Bright White',
              sku: 'DM-A4-500',
            },
            quantity: 60,
            unit: 'boxes',
            priority: 'express',
            supplierId: 'SUP-A',
            originWarehouseId: 'WH-TMK-01',
            destinationWarehouseId: 'WH-BLR-01',
            vehicleRegistration: 'Truck DM-TRK-05',
            driverName: 'Lonny Collins',
            driverPhone: '+91-98450-10104',
            dispatchDate: new Date().toISOString(),
            expectedDelivery: new Date(Date.now() + 36 * 3600000).toISOString(),
          }),
        },
        dispatcherToken
      );
      assert.equal(newShpRes.status, 201);
      const createdShp = newShpRes.body.data.shipment;
      await invUpdatePromise;

      const a4AfterCreate = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        adminToken
      );
      assert.equal(a4AfterCreate.body.data.item.availableStock, 90); // Still 90 physically
      assert.equal(a4AfterCreate.body.data.evaluation.incomingStock, 110); // 50 + 60 incoming

      // Cancel that extra shipment -> incoming reverts back to 50
      const cancelRes = await apiJson(
        `/api/shipments/${createdShp.shipmentId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Cancelled', notes: 'Test cancellation' }),
        },
        dispatcherToken
      );
      assert.equal(cancelRes.status, 200);
      const a4AfterCancel = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        adminToken
      );
      assert.equal(a4AfterCancel.body.data.evaluation.incomingStock, 50);

      // 3. Trigger a shipment delay in Checkpoint 1 on DM-SHP-1017 -> Inventory Predictor recalculates & emits stockoutRisk
      const riskEvtPromise = waitForSocketEvent(socket, 'inventory:stockoutRisk');
      const delayRes = await apiJson(
        '/api/shipments/DM-SHP-1017/demo/trigger-delay',
        {
          method: 'POST',
          body: JSON.stringify({
            delayMinutes: 2880, // +2 days delay
            reason: 'NH-48 monsoon landslide delays inbound replenishment near Tumakuru',
          }),
        },
        dispatcherToken
      );
      assert.equal(delayRes.status, 200);
      await riskEvtPromise;

      // 4. Run 7-Tool Inventory Agent on PRD-A4-COPY @ WH-BLR-01
      const agentRes = await apiJson(
        '/api/inventory/agent/analyze',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: 'PRD-A4-COPY',
            warehouseId: 'WH-BLR-01',
            prompt: 'Analyze A4 Copy Paper shortage after shipment delay',
          }),
        },
        adminToken
      );
      assert.equal(agentRes.status, 200);
      assert.ok(agentRes.body.data.toolExecutionTrace.length >= 4);
      const recId = agentRes.body.data.findings[0]?.recommendationId;
      assert.ok(recId);

      // Dispatcher CANNOT approve recommendation (human admin approval required)
      const dispApprove = await apiJson(
        `/api/inventory/recommendations/${recId}/approve`,
        { method: 'POST', body: JSON.stringify({ approvedQuantity: 400 }) },
        dispatcherToken
      );
      assert.equal(dispApprove.status, 403);

      // 5. Admin approves recommendation -> creates ReplenishmentRequest & emits inventory:reorderApproved
      const approvedEvtPromise = waitForSocketEvent(socket, 'inventory:reorderApproved');
      const approveRes = await apiJson(
        `/api/inventory/recommendations/${recId}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            approvedQuantity: 420,
            supplierId: 'SUP-D',
            notes: 'Approved expedited restock from Malnad Agro-Pulp & Paper Reserve',
          }),
        },
        adminToken
      );
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.body.data.recommendation.status, 'approved');
      assert.equal(approveRes.body.data.replenishmentRequest.quantity, 420);
      await approvedEvtPromise;

      // 6. Deliver DM-SHP-1017 -> physical stock MUST NOT increase until warehouse confirms receipt!
      const delivRes = await apiJson(
        '/api/shipments/DM-SHP-1017/status',
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Delivered',
            location: 'Bengaluru Central Warehouse Dock 1',
          }),
        },
        adminToken
      );
      assert.equal(delivRes.status, 200);

      const beforeConfirm = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        warehouseOpToken
      );
      assert.equal(beforeConfirm.body.data.item.currentStock, 100); // Unchanged prior to receiving confirmation

      // Confirm receipt (48 boxes instead of 50 -> triggers discrepancy alert & adds 48)
      const receiptEvtPromise = waitForSocketEvent(socket, 'inventory:shipmentReceived');
      const receipt1 = await apiJson(
        '/api/inventory/receipts',
        {
          method: 'POST',
          body: JSON.stringify({
            shipmentId: 'DM-SHP-1017',
            receivedQuantity: 48,
            warehouseId: 'WH-BLR-01',
            notes: '2 boxes damaged in transit',
          }),
        },
        warehouseOpToken
      );
      assert.equal(receipt1.status, 201);
      assert.equal(receipt1.body.data.duplicate, false);
      assert.equal(receipt1.body.data.item.currentStock, 148);
      assert.equal(receipt1.body.data.item.availableStock, 138);
      await receiptEvtPromise;

      // Duplicate receipt call MUST be idempotent and NOT add stock twice
      const receipt2 = await apiJson(
        '/api/inventory/receipts',
        {
          method: 'POST',
          body: JSON.stringify({
            shipmentId: 'DM-SHP-1017',
            receivedQuantity: 48,
            warehouseId: 'WH-BLR-01',
          }),
        },
        warehouseOpToken
      );
      assert.equal(receipt2.status, 200);
      assert.equal(receipt2.body.data.duplicate, true);

      const afterDup = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        warehouseOpToken
      );
      assert.equal(afterDup.body.data.item.currentStock, 148);

      // 7. Run What-If Simulator -> must NOT modify actual stock
      const simRes = await apiJson(
        '/api/inventory/simulate',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: 'PRD-A4-COPY',
            warehouseId: 'WH-BLR-01',
            demandIncreasePct: 30,
            shipmentDelayDays: 3,
            supplierCannotDeliver: true,
            stockDecreasePct: 20,
          }),
        },
        adminToken
      );
      assert.equal(simRes.status, 200);
      assert.equal(simRes.body.data.simulated, true);
      assert.ok(simRes.body.data.simulatedOutcome.recommendedCorrectiveAction.length > 10);

      const afterSim = await apiJson(
        '/api/inventory/PRD-A4-COPY?warehouseId=WH-BLR-01',
        {},
        adminToken
      );
      assert.equal(afterSim.body.data.item.currentStock, 148); // Simulation did NOT mutate DB

      // Verify DemandHistory & Audit Trail persisted
      const histRes = await apiJson(
        '/api/inventory/PRD-A4-COPY/history?warehouseId=WH-BLR-01',
        {},
        adminToken
      );
      assert.equal(histRes.status, 200);
      assert.ok(histRes.body.data.demandHistory.length >= 35);
      const receiptTx = await InventoryTransaction.findByIdempotencyKey('receipt:DM-SHP-1017');
      assert.ok(receiptTx);
    } finally {
      socket.disconnect();
    }
  });
});
