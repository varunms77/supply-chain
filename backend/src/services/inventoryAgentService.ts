import { InventoryItem } from '../models/InventoryItem';
import { StockForecast } from '../models/StockForecast';
import { ReorderRecommendation } from '../models/ReorderRecommendation';
import {
  computeStockProjection,
  evaluateSuppliersForItem,
  getIncomingShipmentsForItem,
} from './stockoutService';
import { runForecastForItem } from './forecastService';
import { approveReorderRecommendation } from './inventoryService';
import { UserRole } from '../types/shipment';
import { emitInventoryEvent } from './socketService';

export interface AgentToolCallLog {
  step: number;
  toolName:
    | 'get_inventory_status'
    | 'get_demand_forecast'
    | 'predict_stockout'
    | 'get_incoming_shipments'
    | 'evaluate_suppliers'
    | 'generate_reorder_recommendation'
    | 'create_replenishment_request';
  input: Record<string, any>;
  outputSummary: string;
  data: any;
}

/**
 * Controlled Inventory Agent tools.
 * Note: The agent NEVER modifies physical inventory quantities or places real
 * replenishment orders autonomously. `create_replenishment_request` strictly
 * requires explicit human authorization (`humanApproved: true` + admin role).
 */
export const inventoryAgentTools = {
  async get_inventory_status(args: {
    productId?: string;
    warehouseId?: string;
    warehouseIds?: string[];
  }) {
    if (args.productId && args.warehouseId) {
      const item = await InventoryItem.findByProductAndWarehouse(
        args.productId,
        args.warehouseId
      );
      return item ? [item] : [];
    }
    return InventoryItem.findAll({
      warehouseId: args.warehouseId,
      warehouseIds: args.warehouseIds,
    });
  },

  async get_demand_forecast(args: {
    productId: string;
    warehouseId: string;
    horizonDays?: 7 | 14 | 30;
  }) {
    const horizon = args.horizonDays || 14;
    const existing = await StockForecast.find({
      productId: args.productId,
      warehouseId: args.warehouseId,
      horizonDays: horizon,
    });
    if (existing[0]) return existing[0];
    const item = await InventoryItem.findByProductAndWarehouse(
      args.productId,
      args.warehouseId
    );
    if (!item) return null;
    return runForecastForItem(item, horizon);
  },

  async predict_stockout(args: { productId: string; warehouseId: string }) {
    const item = await InventoryItem.findByProductAndWarehouse(
      args.productId,
      args.warehouseId
    );
    if (!item) return null;
    const forecast = await inventoryAgentTools.get_demand_forecast({
      productId: item.productId,
      warehouseId: item.warehouseId,
      horizonDays: 14,
    });
    const { projections } = await getIncomingShipmentsForItem(item);
    return computeStockProjection({
      item,
      forecastDailyDemand: forecast?.predictedDailyDemand || item.averageDailyDemand,
      incomingProjections: projections,
    });
  },

  async get_incoming_shipments(args: { productId: string; warehouseId: string }) {
    const item = await InventoryItem.findByProductAndWarehouse(
      args.productId,
      args.warehouseId
    );
    if (!item) return [];
    const { projections } = await getIncomingShipmentsForItem(item);
    return projections;
  },

  async evaluate_suppliers(args: { productId: string; warehouseId: string }) {
    const item = await InventoryItem.findByProductAndWarehouse(
      args.productId,
      args.warehouseId
    );
    if (!item) return [];
    return evaluateSuppliersForItem(item);
  },

  async generate_reorder_recommendation(args: {
    productId: string;
    warehouseId: string;
    explanation?: string;
  }) {
    const item = await InventoryItem.findByProductAndWarehouse(
      args.productId,
      args.warehouseId
    );
    if (!item) return null;
    const evaluation = await inventoryAgentTools.predict_stockout({
      productId: item.productId,
      warehouseId: item.warehouseId,
    });
    if (!evaluation || evaluation.recommendedReorderQty <= 0) {
      return null;
    }
    const supplierEvals = await evaluateSuppliersForItem(item);
    const preferred = supplierEvals[0];

    const rec = await ReorderRecommendation.upsertPending({
      productId: item.productId,
      sku: item.sku,
      productName: item.productName,
      warehouseId: item.warehouseId,
      riskLevel: evaluation.riskLevel,
      availableStock: evaluation.availableStock,
      incomingStock: evaluation.incomingStock,
      predictedDailyDemand: evaluation.forecastDailyDemand,
      stockCoverageDays: evaluation.stockCoverageDays,
      reorderPoint: evaluation.reorderPoint,
      targetStock: evaluation.targetStock,
      recommendedQuantity: evaluation.recommendedReorderQty,
      recommendedReorderDate: new Date(evaluation.recommendedReorderDate),
      expectedReplenishmentDate: new Date(evaluation.expectedReplenishmentDate),
      preferredSupplierId: preferred?.supplierId,
      preferredSupplierName: preferred?.name,
      supplierEvaluation: supplierEvals,
      shortageRiskSummary: evaluation.riskExplanation,
      reason: evaluation.riskExplanation,
      agentExplanation:
        args.explanation ||
        `Agent reasoning: ${evaluation.riskExplanation} Recommending ${evaluation.recommendedReorderQty} ${item.unit} from ${preferred?.name || 'preferred supplier'}.`,
    });

    emitInventoryEvent('inventory:reorderRecommended', item.warehouseId, {
      recommendation: rec,
    });
    return rec;
  },

  async create_replenishment_request(
    args: {
      recommendationId: string;
      approvedQuantity?: number;
      supplierId?: string;
      humanApproved: boolean;
      notes?: string;
    },
    actor: { name: string; role: UserRole }
  ) {
    if (!args.humanApproved) {
      throw Object.assign(
        new Error(
          'Human approval required: Inventory Agent cannot place replenishment requests without explicit administrator approval.'
        ),
        { statusCode: 403 }
      );
    }
    if (actor.role !== 'admin') {
      throw Object.assign(
        new Error('Only an Administrator may authorize a replenishment purchase request.'),
        { statusCode: 403 }
      );
    }
    return approveReorderRecommendation(
      args.recommendationId,
      {
        approvedQuantity: args.approvedQuantity,
        supplierId: args.supplierId,
        notes: args.notes,
      },
      actor
    );
  },
};

export async function runInventoryAgentAnalysis(params: {
  productId?: string;
  warehouseId?: string;
  warehouseIds?: string[];
  queryPrompt?: string;
}) {
  const toolLogs: AgentToolCallLog[] = [];
  let step = 1;

  // Step 1: Retrieve current inventory status
  const items = await inventoryAgentTools.get_inventory_status({
    productId: params.productId,
    warehouseId: params.warehouseId,
    warehouseIds: params.warehouseIds,
  });

  toolLogs.push({
    step: step++,
    toolName: 'get_inventory_status',
    input: {
      productId: params.productId || 'ALL',
      warehouseId: params.warehouseId || 'ALL',
    },
    outputSummary: `Retrieved ${items.length} inventory record(s).`,
    data: items.map((i) => ({
      productId: i.productId,
      sku: i.sku,
      productName: i.productName,
      warehouseId: i.warehouseId,
      currentStock: i.currentStock,
      reservedStock: i.reservedStock,
      availableStock: i.availableStock,
      incomingQuantity: i.incomingQuantity,
    })),
  });

  const findings: Array<{
    productId: string;
    productName: string;
    warehouseId: string;
    riskLevel: string;
    reasoning: string;
    recommendedAction: string;
    recommendationId?: string;
    recommendedQuantity?: number;
    preferredSupplier?: string;
  }> = [];

  for (const item of items) {
    // Step 2: Get Demand Forecast
    const forecast = await inventoryAgentTools.get_demand_forecast({
      productId: item.productId,
      warehouseId: item.warehouseId,
      horizonDays: 14,
    });
    if (params.productId || items.length <= 4) {
      toolLogs.push({
        step: step++,
        toolName: 'get_demand_forecast',
        input: { productId: item.productId, warehouseId: item.warehouseId, horizonDays: 14 },
        outputSummary: forecast
          ? `${forecast.modelName}: ${forecast.predictedDailyDemand}/day (MAE: ${forecast.mae ?? 'N/A'})`
          : 'No forecast',
        data: forecast,
      });
    }

    // Step 3: Get Incoming Shipments from Checkpoint 1
    const incoming = await inventoryAgentTools.get_incoming_shipments({
      productId: item.productId,
      warehouseId: item.warehouseId,
    });
    if (incoming.length > 0 || params.productId) {
      toolLogs.push({
        step: step++,
        toolName: 'get_incoming_shipments',
        input: { productId: item.productId, warehouseId: item.warehouseId },
        outputSummary: `${incoming.length} active inbound shipment(s), total ${incoming.reduce(
          (s, x) => s + x.quantity,
          0
        )} ${item.unit}.`,
        data: incoming,
      });
    }

    // Step 4: Predict Stockout Risk
    const stockout = await inventoryAgentTools.predict_stockout({
      productId: item.productId,
      warehouseId: item.warehouseId,
    });
    if (!stockout) continue;

    const needsAttention = ['At Risk', 'Critical', 'Out of Stock', 'Watchlist'].includes(
      stockout.riskLevel
    );

    if (needsAttention || params.productId) {
      toolLogs.push({
        step: step++,
        toolName: 'predict_stockout',
        input: { productId: item.productId, warehouseId: item.warehouseId },
        outputSummary: `${stockout.riskLevel} — Coverage ${stockout.stockCoverageDays}d vs ${stockout.leadTimeDays}d lead time.`,
        data: {
          riskLevel: stockout.riskLevel,
          stockCoverageDays: stockout.stockCoverageDays,
          daysUntilStockout: stockout.daysUntilStockout,
          shortageBeforeReplenishment: stockout.shortageBeforeReplenishment,
          recommendedReorderQty: stockout.recommendedReorderQty,
        },
      });
    }

    if (
      ['At Risk', 'Critical', 'Out of Stock'].includes(stockout.riskLevel) &&
      stockout.recommendedReorderQty > 0
    ) {
      // Step 5: Evaluate Suppliers
      const suppliers = await inventoryAgentTools.evaluate_suppliers({
        productId: item.productId,
        warehouseId: item.warehouseId,
      });
      const bestSupplier = suppliers[0];
      const delayedSupplierRisk = suppliers.find((s) => s.delayedShipments > 0);

      toolLogs.push({
        step: step++,
        toolName: 'evaluate_suppliers',
        input: { productId: item.productId, warehouseId: item.warehouseId },
        outputSummary: `Evaluated ${suppliers.length} supplier(s); top ranked: ${
          bestSupplier?.name || 'None'
        } (${bestSupplier?.reliabilityScore ?? 'N/A'}% reliability).`,
        data: suppliers,
      });

      const incomingSummary =
        incoming.length > 0
          ? incoming
              .map(
                (inc) =>
                  `${inc.shipmentId} (${inc.quantity} ${item.unit}, ${inc.delayStatus}, ETA ${inc.daysUntilArrival}d)`
              )
              .join('; ')
          : 'none';

      const reasoning = [
        `Available stock at ${item.warehouseId} is ${stockout.availableStock} ${item.unit} (${item.currentStock} physical - ${item.reservedStock} reserved).`,
        `Forecast demand is ${stockout.forecastDailyDemand} ${item.unit}/day (${forecast?.modelName || 'Baseline'}), giving ${stockout.stockCoverageDays} days of coverage against a ${item.leadTimeDays}-day supplier lead time.`,
        `Incoming Checkpoint 1 shipments: ${incomingSummary}.`,
        delayedSupplierRisk
          ? `Supplier warning: ${delayedSupplierRisk.name} currently has ${delayedSupplierRisk.delayedShipments} delayed shipment(s); prioritizing ${bestSupplier?.name}.`
          : `Preferred supplier ${bestSupplier?.name || 'catalog partner'} selected from recorded delivery reliability.`,
      ].join(' ');

      // Step 6: Generate Reorder Recommendation (awaiting human approval)
      const rec = await inventoryAgentTools.generate_reorder_recommendation({
        productId: item.productId,
        warehouseId: item.warehouseId,
        explanation: reasoning,
      });

      if (rec) {
        toolLogs.push({
          step: step++,
          toolName: 'generate_reorder_recommendation',
          input: { productId: item.productId, warehouseId: item.warehouseId },
          outputSummary: `Proposed ${rec.recommendationId}: reorder ${rec.recommendedQuantity} ${item.unit} from ${rec.preferredSupplierName} (Awaiting Human Approval).`,
          data: {
            recommendationId: rec.recommendationId,
            recommendedQuantity: rec.recommendedQuantity,
            preferredSupplierName: rec.preferredSupplierName,
            status: rec.status,
          },
        });
      }

      findings.push({
        productId: item.productId,
        productName: item.productName,
        warehouseId: item.warehouseId,
        riskLevel: stockout.riskLevel,
        reasoning,
        recommendedAction: `Request Admin Approval to order ${stockout.recommendedReorderQty} ${item.unit} from ${bestSupplier?.name || 'preferred supplier'} before ${new Date(
          stockout.recommendedReorderDate
        ).toLocaleDateString()}.`,
        recommendationId: rec?.recommendationId,
        recommendedQuantity: rec?.recommendedQuantity ?? stockout.recommendedReorderQty,
        preferredSupplier: bestSupplier?.name,
      });
    } else if (params.productId) {
      findings.push({
        productId: item.productId,
        productName: item.productName,
        warehouseId: item.warehouseId,
        riskLevel: stockout.riskLevel,
        reasoning: stockout.riskExplanation,
        recommendedAction: 'No immediate purchase order required; continue monitoring telemetry.',
      });
    }
  }

  return {
    agentName: 'PaperFlow Inventory Agent',
    analyzedAt: new Date().toISOString(),
    prompt: params.queryPrompt || 'Autonomous stockout risk & replenishment audit',
    productsScanned: items.length,
    atRiskCount: findings.filter((f) => ['At Risk', 'Critical', 'Out of Stock'].includes(f.riskLevel))
      .length,
    humanApprovalRequired: findings.some((f) => Boolean(f.recommendationId)),
    summary:
      findings.length > 0
        ? `Detected ${findings.length} item(s) requiring attention. Generated reorder proposals awaiting explicit administrator approval before any replenishment request is created.`
        : `All ${items.length} scanned inventory item(s) have healthy coverage across their supplier lead times.`,
    findings,
    toolExecutionTrace: toolLogs,
  };
}
