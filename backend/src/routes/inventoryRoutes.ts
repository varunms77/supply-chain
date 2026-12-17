import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { InventoryItem } from '../models/InventoryItem';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { DemandHistory } from '../models/DemandHistory';
import { StockForecast } from '../models/StockForecast';
import { ReorderRecommendation } from '../models/ReorderRecommendation';
import { ReplenishmentRequest } from '../models/ReplenishmentRequest';
import { StockAlert } from '../models/StockAlert';
import { Shipment } from '../models/Shipment';
import {
  approveReorderRecommendation,
  assertWarehouseAccess,
  confirmShipmentReceipt,
  createInventoryProduct,
  getInventoryStats,
  listInventoryWithEvaluations,
  recordInventoryTransaction,
  rejectReorderRecommendation,
} from '../services/inventoryService';
import { runForecastForItem, runForecastsForAll } from '../services/forecastService';
import {
  evaluateInventoryItemRisk,
  getIncomingShipmentsForItem,
} from '../services/stockoutService';
import { runWhatIfSimulation } from '../services/inventorySimulatorService';
import { runInventoryAgentAnalysis } from '../services/inventoryAgentService';
import { emitInventoryEvent } from '../services/socketService';

const router = Router();

const INVENTORY_READ_ROLES = ['admin', 'dispatcher', 'warehouse_operator'] as const;

function getWarehouseScope(req: any): string[] | undefined {
  if (req.user?.role === 'warehouse_operator') {
    return req.user.warehouseIds || [];
  }
  return undefined;
}

router.get(
  '/stats',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const scope = getWarehouseScope(req);
    const stats = await getInventoryStats(scope);
    res.json({ success: true, data: stats });
  })
);

router.get(
  '/forecast',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const scope = getWarehouseScope(req);
    const productId = req.query.productId ? String(req.query.productId) : undefined;
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    const horizonDays = req.query.horizonDays
      ? Number(req.query.horizonDays)
      : undefined;

    if (warehouseId && warehouseId !== 'ALL') {
      assertWarehouseAccess(req.user!, warehouseId);
    }

    const forecasts = await StockForecast.find({
      productId,
      warehouseId,
      warehouseIds: scope,
      horizonDays,
    });
    res.json({ success: true, data: { forecasts } });
  })
);

const runForecastSchema = z.object({
  productId: z.string().optional(),
  warehouseId: z.string().optional(),
  horizons: z.array(z.union([z.literal(7), z.literal(14), z.literal(30)])).optional(),
});

router.post(
  '/forecast/run',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const parsed = runForecastSchema.parse(req.body || {});
    if (parsed.warehouseId) {
      assertWarehouseAccess(req.user!, parsed.warehouseId);
    }
    const forecasts = await runForecastsForAll({
      warehouseId: parsed.warehouseId,
      warehouseIds: getWarehouseScope(req),
      productId: parsed.productId,
      horizons: parsed.horizons || [7, 14, 30],
    });
    res.json({ success: true, data: { forecasts, count: forecasts.length } });
  })
);

router.get(
  '/stockout-risks',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    if (warehouseId && warehouseId !== 'ALL') {
      assertWarehouseAccess(req.user!, warehouseId);
    }
    const enriched = await listInventoryWithEvaluations({
      warehouseIds: getWarehouseScope(req),
      warehouseId,
    });
    const risks = enriched
      .map((i) => i.evaluation)
      .sort((a, b) => {
        const rank: Record<string, number> = {
          'Out of Stock': 0,
          Critical: 1,
          'At Risk': 2,
          Watchlist: 3,
          Healthy: 4,
        };
        return (rank[a.riskLevel] ?? 5) - (rank[b.riskLevel] ?? 5);
      });
    res.json({ success: true, data: { risks } });
  })
);

router.get(
  '/recommendations',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const status = req.query.status ? String(req.query.status) : undefined;
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    if (warehouseId && warehouseId !== 'ALL') {
      assertWarehouseAccess(req.user!, warehouseId);
    }
    const [recommendations, replenishmentRequests] = await Promise.all([
      ReorderRecommendation.findAll({
        warehouseIds: getWarehouseScope(req),
        warehouseId,
        status,
      }),
      ReplenishmentRequest.findAll(getWarehouseScope(req)),
    ]);
    res.json({
      success: true,
      data: { recommendations, replenishmentRequests },
    });
  })
);

const approveRecSchema = z.object({
  approvedQuantity: z.number().int().positive().optional(),
  supplierId: z.string().optional(),
  notes: z.string().optional(),
});

router.post(
  '/recommendations/:id/approve',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const parsed = approveRecSchema.parse(req.body || {});
    const result = await approveReorderRecommendation(String(req.params.id), parsed, {
      name: req.user!.name,
      role: req.user!.role,
    });
    res.json({ success: true, data: result });
  })
);

router.post(
  '/recommendations/:id/reject',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const notes = req.body?.notes ? String(req.body.notes) : undefined;
    const updated = await rejectReorderRecommendation(
      String(req.params.id),
      { notes },
      { name: req.user!.name }
    );
    res.json({ success: true, data: { recommendation: updated } });
  })
);

router.get(
  '/alerts',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const alerts = await StockAlert.findAll({
      warehouseIds: getWarehouseScope(req),
      limit: 50,
    });
    res.json({ success: true, data: { alerts } });
  })
);

router.patch(
  '/alerts/:id/acknowledge',
  requireAuth,
  requireRole('admin', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const alert = await StockAlert.acknowledge(String(req.params.id));
    if (!alert) {
      res.status(404).json({ success: false, error: 'Stock alert not found.' });
      return;
    }
    assertWarehouseAccess(req.user!, alert.warehouseId);
    res.json({ success: true, data: { alert } });
  })
);

router.get(
  '/incoming-shipments',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const scope = getWarehouseScope(req);
    const { shipments } = await Shipment.findMany({ limit: 100 });
    const filtered = shipments.filter((s) => {
      if (s.currentStatus === 'Cancelled') return false;
      const wh = s.destination?.warehouseId;
      if (!wh) return false;
      if (scope && !scope.includes(wh)) return false;
      return true;
    });

    const itemsWithStatus = await Promise.all(
      filtered.map(async (s) => {
        const receiptTx = await InventoryTransaction.findByIdempotencyKey(
          `receipt:${s.shipmentId}`
        );
        return {
          shipmentId: s.shipmentId,
          trackingNumber: s.trackingNumber,
          productName: s.product.name,
          sku: s.product.sku,
          quantity: s.quantity,
          unit: s.unit,
          destinationWarehouseId: s.destination.warehouseId,
          destinationName: s.destination.name,
          supplierName: s.supplier?.name,
          currentStatus: s.currentStatus,
          delayStatus: s.delayStatus,
          delayMinutes: s.delayMinutes,
          expectedDelivery: s.expectedDelivery,
          estimatedDelivery: s.estimatedDelivery,
          actualDelivery: s.actualDelivery,
          receivingConfirmed: Boolean(receiptTx),
          receiptTransactionId: receiptTx?.transactionId,
        };
      })
    );

    res.json({ success: true, data: { incomingShipments: itemsWithStatus } });
  })
);

const txSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  type: z.enum(['receipt', 'consumption', 'adjustment', 'reservation', 'release']),
  quantity: z.number().int(),
  reason: z.string().min(3),
  referenceId: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

router.post(
  '/transactions',
  requireAuth,
  requireRole('admin', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const parsed = txSchema.parse(req.body);
    const result = await recordInventoryTransaction(parsed, {
      name: req.user!.name,
      role: req.user!.role,
      warehouseIds: req.user!.warehouseIds,
    });
    res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
  })
);

const receiptSchema = z.object({
  shipmentId: z.string().min(3),
  receivedQuantity: z.number().int().nonnegative(),
  warehouseId: z.string().optional(),
  notes: z.string().optional(),
});

router.post(
  '/receipts',
  requireAuth,
  requireRole('admin', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const parsed = receiptSchema.parse(req.body);
    const result = await confirmShipmentReceipt(parsed, {
      name: req.user!.name,
      role: req.user!.role,
      warehouseIds: req.user!.warehouseIds,
    });
    res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
  })
);

const simulateSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  demandIncreasePct: z.number().min(-80).max(500).optional(),
  shipmentDelayDays: z.number().min(0).max(30).optional(),
  supplierCannotDeliver: z.boolean().optional(),
  stockDecreasePct: z.number().min(0).max(100).optional(),
});

router.post(
  '/simulate',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const parsed = simulateSchema.parse(req.body);
    const simulation = await runWhatIfSimulation(parsed);
    res.json({ success: true, data: simulation });
  })
);

const agentSchema = z.object({
  productId: z.string().optional(),
  warehouseId: z.string().optional(),
  prompt: z.string().optional(),
});

router.post(
  '/agent/analyze',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const parsed = agentSchema.parse(req.body || {});
    if (parsed.warehouseId) {
      assertWarehouseAccess(req.user!, parsed.warehouseId);
    }
    const report = await runInventoryAgentAnalysis({
      productId: parsed.productId,
      warehouseId: parsed.warehouseId,
      warehouseIds: getWarehouseScope(req),
      queryPrompt: parsed.prompt,
    });
    res.json({ success: true, data: report });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    if (warehouseId && warehouseId !== 'ALL') {
      assertWarehouseAccess(req.user!, warehouseId);
    }
    const category = req.query.category ? String(req.query.category) : undefined;
    const stockStatus = req.query.stockStatus ? String(req.query.stockStatus) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const sortOrder = req.query.sortOrder === 'desc' ? 'desc' : 'asc';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10)));

    const all = await listInventoryWithEvaluations({
      warehouseIds: getWarehouseScope(req),
      warehouseId,
      category,
      stockStatus,
      search,
      sortOrder,
    });

    const total = all.length;
    const items = all.slice((page - 1) * limit, page * limit);
    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  })
);

const createProductSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().min(2),
  paperType: z.string().min(2),
  paperSize: z.string().min(1).default('A4'),
  productCategory: z.string().min(2),
  sku: z.string().min(2),
  unit: z.string().default('boxes'),
  warehouseId: z.string().min(2),
  currentStock: z.number().int().nonnegative(),
  reservedStock: z.number().int().nonnegative().default(0),
  reorderLevel: z.number().int().nonnegative(),
  safetyStock: z.number().int().nonnegative(),
  leadTimeDays: z.number().int().positive(),
  averageDailyDemand: z.number().nonnegative(),
  supplierIds: z.array(z.string()).optional(),
});

router.post(
  '/',
  requireAuth,
  requireRole('admin', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const parsed = createProductSchema.parse(req.body);
    const result = await createInventoryProduct(parsed, {
      name: req.user!.name,
      role: req.user!.role,
      warehouseIds: req.user!.warehouseIds,
    });
    res.status(201).json({ success: true, data: result });
  })
);

const updateProductSchema = z.object({
  warehouseId: z.string().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
  safetyStock: z.number().int().nonnegative().optional(),
  leadTimeDays: z.number().int().positive().optional(),
  averageDailyDemand: z.number().nonnegative().optional(),
  supplierIds: z.array(z.string()).optional(),
});

router.patch(
  '/:productId',
  requireAuth,
  requireRole('admin', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const parsed = updateProductSchema.parse(req.body || {});
    const target = await InventoryItem.findByProductAndWarehouse(
      String(req.params.productId),
      parsed.warehouseId
    );
    if (!target) {
      res.status(404).json({ success: false, error: 'Inventory product not found.' });
      return;
    }
    assertWarehouseAccess(req.user!, target.warehouseId);

    const updated = (await InventoryItem.updateFields(target.id, parsed))!;
    const { evaluation } = await evaluateInventoryItemRisk(updated, {
      generateAlertsAndRecs: true,
    });
    emitInventoryEvent('inventory:updated', updated.warehouseId, {
      item: updated,
      evaluation,
    });
    res.json({ success: true, data: { item: updated, evaluation } });
  })
);

router.get(
  '/:productId/history',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    const item = await InventoryItem.findByProductAndWarehouse(
      String(req.params.productId),
      warehouseId
    );
    if (!item) {
      res.status(404).json({ success: false, error: 'Inventory product not found.' });
      return;
    }
    assertWarehouseAccess(req.user!, item.warehouseId);

    const [transactions, demandHistory] = await Promise.all([
      InventoryTransaction.findByProduct(item.productId, item.warehouseId, 60),
      DemandHistory.findSeries(item.productId, item.warehouseId, 60),
    ]);

    res.json({
      success: true,
      data: { item, transactions, demandHistory },
    });
  })
);

router.get(
  '/:productId',
  requireAuth,
  requireRole(...INVENTORY_READ_ROLES),
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    const item = await InventoryItem.findByProductAndWarehouse(
      String(req.params.productId),
      warehouseId
    );
    if (!item) {
      res.status(404).json({ success: false, error: 'Inventory product not found.' });
      return;
    }
    assertWarehouseAccess(req.user!, item.warehouseId);

    const [forecasts, demandHistory, transactions, incoming, riskEval] = await Promise.all([
      StockForecast.find({ productId: item.productId, warehouseId: item.warehouseId }),
      DemandHistory.findSeries(item.productId, item.warehouseId, 45),
      InventoryTransaction.findByProduct(item.productId, item.warehouseId, 30),
      getIncomingShipmentsForItem(item),
      evaluateInventoryItemRisk(item, { generateAlertsAndRecs: false }),
    ]);

    let finalForecasts = forecasts;
    if (finalForecasts.length === 0) {
      finalForecasts = [
        await runForecastForItem(item, 7),
        await runForecastForItem(item, 14),
        await runForecastForItem(item, 30),
      ];
    }

    res.json({
      success: true,
      data: {
        item,
        evaluation: riskEval.evaluation,
        forecasts: finalForecasts,
        demandHistory,
        transactions,
        incomingShipments: incoming.projections,
      },
    });
  })
);

export default router;
