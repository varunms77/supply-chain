export type StockRiskLevel =
  | 'Healthy'
  | 'Watchlist'
  | 'At Risk'
  | 'Critical'
  | 'Out of Stock';

export interface IncomingShipmentProjection {
  shipmentId: string;
  trackingNumber: string;
  productName: string;
  quantity: number;
  status: string;
  delayStatus: string;
  delayMinutes: number;
  estimatedDelivery: string;
  daysUntilArrival: number;
}

export interface StockoutEvaluation {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  unit: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  incomingStock: number;
  reorderLevel: number;
  safetyStock: number;
  leadTimeDays: number;
  forecastDailyDemand: number;
  stockCoverageDays: number;
  riskLevel: StockRiskLevel;
  riskExplanation: string;
  predictedStockoutDate: string | null;
  daysUntilStockout: number | null;
  shortageBeforeReplenishment: number;
  reorderPoint: number;
  targetStock: number;
  recommendedReorderQty: number;
  recommendedReorderDate: string;
  expectedReplenishmentDate: string;
  incomingShipments: IncomingShipmentProjection[];
  projectedSeries: Array<{
    dayOffset: number;
    date: string;
    projectedStock: number;
    incomingArriving: number;
  }>;
}

export interface InventoryItemWithEval {
  _id: string;
  id: string;
  productId: string;
  productName: string;
  paperType: string;
  paperSize: string;
  productCategory: string;
  sku: string;
  unit: string;
  warehouseId: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  reorderLevel: number;
  safetyStock: number;
  leadTimeDays: number;
  averageDailyDemand: number;
  supplierIds: string[];
  incomingQuantity: number;
  lastRestockedAt?: string;
  createdAt: string;
  updatedAt: string;
  evaluation: StockoutEvaluation;
}

export interface InventoryStats {
  totalProducts: number;
  totalAvailableStock: number;
  lowStockItems: number;
  criticalStockItems: number;
  predictedStockouts: number;
  incomingInventory: number;
}

export interface StockForecast {
  _id: string;
  productId: string;
  warehouseId: string;
  forecastPeriodDays: 7 | 14 | 30;
  predictedDailyDemand: number;
  totalPredictedDemand: number;
  confidenceLow: number;
  confidenceHigh: number;
  dailySeries: Array<{
    date: string;
    predictedDemand: number;
    confidenceLow: number;
    confidenceHigh: number;
  }>;
  modelName: string;
  baselineModelName: string;
  mae?: number;
  rmse?: number;
  baselineMae?: number;
  baselineRmse?: number;
  forecastErrorPct?: number;
  dataSufficiency: 'sufficient' | 'insufficient_baseline_used';
  dataWarning?: string;
  lastTrainedAt: string;
}

export interface SupplierEvaluation {
  supplierId: string;
  name: string;
  reliabilityScore: number;
  historicalShipments: number;
  onTimeRatePct: number | null;
  delayedShipments: number;
  note: string;
}

export interface ReorderRecommendation {
  _id: string;
  recommendationId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  status: 'pending' | 'approved' | 'rejected' | 'ordered';
  riskLevel: StockRiskLevel;
  availableStock: number;
  incomingStock: number;
  predictedDailyDemand: number;
  stockCoverageDays: number;
  reorderPoint: number;
  targetStock: number;
  recommendedQuantity: number;
  approvedQuantity?: number;
  recommendedReorderDate: string;
  expectedReplenishmentDate: string;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  supplierEvaluation: SupplierEvaluation[];
  shortageRiskSummary: string;
  reason: string;
  agentExplanation?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  replenishmentRequestId?: string;
  createdAt: string;
}

export interface ReplenishmentRequest {
  _id: string;
  requestId: string;
  recommendationId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  supplierId?: string;
  supplierName?: string;
  quantity: number;
  unit: string;
  status: 'requested' | 'approved' | 'in_transit' | 'received';
  approvedBy: string;
  approvedAt: string;
  notes?: string;
}

export interface StockAlert {
  _id: string;
  alertId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  shipmentId?: string;
  alertType: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface InventoryTransaction {
  _id: string;
  transactionId: string;
  productId: string;
  sku: string;
  warehouseId: string;
  type: string;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceId?: string;
  performedBy: string;
  performedByRole: string;
  createdAt: string;
}

export interface DemandHistoryPoint {
  date: string;
  quantityConsumed: number;
  ordersCount: number;
  source: string;
}

export interface IncomingShipmentRecord {
  shipmentId: string;
  trackingNumber: string;
  productName: string;
  sku?: string;
  quantity: number;
  unit: string;
  destinationWarehouseId: string;
  destinationName: string;
  supplierName?: string;
  currentStatus: string;
  delayStatus: string;
  delayMinutes: number;
  expectedDelivery: string;
  estimatedDelivery: string;
  actualDelivery?: string;
  receivingConfirmed: boolean;
  receiptTransactionId?: string;
}

export interface AgentAnalysisReport {
  agentName: string;
  analyzedAt: string;
  prompt: string;
  productsScanned: number;
  atRiskCount: number;
  humanApprovalRequired: boolean;
  summary: string;
  findings: Array<{
    productId: string;
    productName: string;
    warehouseId: string;
    riskLevel: string;
    reasoning: string;
    recommendedAction: string;
    recommendationId?: string;
    recommendedQuantity?: number;
    preferredSupplier?: string;
  }>;
  toolExecutionTrace: Array<{
    step: number;
    toolName: string;
    input: Record<string, any>;
    outputSummary: string;
    data: any;
  }>;
}

export interface WhatIfSimulationResult {
  simulated: boolean;
  note: string;
  scenario: {
    demandIncreasePct: number;
    shipmentDelayDays: number;
    supplierCannotDeliver: boolean;
    stockDecreasePct: number;
  };
  baseline: {
    availableStock: number;
    forecastDailyDemand: number;
    riskLevel: StockRiskLevel;
    daysUntilStockout: number | null;
    estimatedStockoutDate: string | null;
    recommendedReorderQty: number;
  };
  simulatedOutcome: {
    predictedStockLevel: number;
    forecastDailyDemand: number;
    riskLevel: StockRiskLevel;
    daysUntilStockout: number | null;
    estimatedStockoutDate: string | null;
    shortageQuantity: number;
    recommendedReorderQty: number;
    additionalReorderRequirement: number;
    recommendedCorrectiveAction: string;
    projectedSeries: Array<{
      dayOffset: number;
      date: string;
      projectedStock: number;
      incomingArriving: number;
    }>;
  };
}
