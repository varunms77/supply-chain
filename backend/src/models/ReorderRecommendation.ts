import { v4 as uuidv4 } from 'uuid';
import { query } from '../config/database';
import { RecommendationStatus, StockRiskLevel } from '../types/inventory';

export interface ISupplierEvaluation {
  supplierId: string;
  name: string;
  reliabilityScore: number;
  historicalShipments: number;
  onTimeRatePct: number | null;
  delayedShipments: number;
  note: string;
}

export interface IReorderRecommendation {
  _id: string;
  id: string;
  recommendationId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  status: RecommendationStatus;
  riskLevel: StockRiskLevel;
  availableStock: number;
  incomingStock: number;
  predictedDailyDemand: number;
  stockCoverageDays: number;
  reorderPoint: number;
  targetStock: number;
  recommendedQuantity: number;
  approvedQuantity?: number;
  recommendedReorderDate: Date;
  expectedReplenishmentDate: Date;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  supplierEvaluation: ISupplierEvaluation[];
  shortageRiskSummary: string;
  reason: string;
  agentExplanation?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  reviewNotes?: string;
  replenishmentRequestId?: string;
  createdAt: Date;
  updatedAt: Date;
}

function mapRow(row: any): IReorderRecommendation {
  return {
    _id: row.id,
    id: row.id,
    recommendationId: row.recommendation_id,
    productId: row.product_id,
    sku: row.sku,
    productName: row.product_name,
    warehouseId: row.warehouse_id,
    status: row.status as RecommendationStatus,
    riskLevel: row.risk_level as StockRiskLevel,
    availableStock: Number(row.available_stock),
    incomingStock: Number(row.incoming_stock),
    predictedDailyDemand: Number(row.predicted_daily_demand),
    stockCoverageDays: Number(row.stock_coverage_days),
    reorderPoint: Number(row.reorder_point),
    targetStock: Number(row.target_stock),
    recommendedQuantity: Number(row.recommended_quantity),
    approvedQuantity:
      row.approved_quantity !== null && row.approved_quantity !== undefined
        ? Number(row.approved_quantity)
        : undefined,
    recommendedReorderDate: new Date(row.recommended_reorder_date),
    expectedReplenishmentDate: new Date(row.expected_replenishment_date),
    preferredSupplierId: row.preferred_supplier_id || undefined,
    preferredSupplierName: row.preferred_supplier_name || undefined,
    supplierEvaluation: Array.isArray(row.supplier_evaluation) ? row.supplier_evaluation : [],
    shortageRiskSummary: row.shortage_risk_summary,
    reason: row.reason,
    agentExplanation: row.agent_explanation || undefined,
    reviewedBy: row.reviewed_by || undefined,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at) : undefined,
    reviewNotes: row.review_notes || undefined,
    replenishmentRequestId: row.replenishment_request_id || undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export const ReorderRecommendation = {
  async upsertPending(
    input: Omit<
      IReorderRecommendation,
      '_id' | 'id' | 'recommendationId' | 'status' | 'createdAt' | 'updatedAt'
    >
  ): Promise<IReorderRecommendation> {
    // Reuse existing pending recommendation for same product+warehouse to avoid duplicates
    const existing = await query(
      `SELECT * FROM reorder_recommendations
       WHERE product_id = $1 AND warehouse_id = $2 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 1`,
      [input.productId, input.warehouseId]
    );

    if (existing.rows[0]) {
      const res = await query(
        `UPDATE reorder_recommendations SET
          risk_level = $2,
          available_stock = $3,
          incoming_stock = $4,
          predicted_daily_demand = $5,
          stock_coverage_days = $6,
          reorder_point = $7,
          target_stock = $8,
          recommended_quantity = $9,
          recommended_reorder_date = $10,
          expected_replenishment_date = $11,
          preferred_supplier_id = $12,
          preferred_supplier_name = $13,
          supplier_evaluation = $14::jsonb,
          shortage_risk_summary = $15,
          reason = $16,
          agent_explanation = $17,
          updated_at = NOW()
        WHERE id = $1
        RETURNING *`,
        [
          existing.rows[0].id,
          input.riskLevel,
          input.availableStock,
          input.incomingStock,
          input.predictedDailyDemand,
          input.stockCoverageDays,
          input.reorderPoint,
          input.targetStock,
          input.recommendedQuantity,
          input.recommendedReorderDate,
          input.expectedReplenishmentDate,
          input.preferredSupplierId || null,
          input.preferredSupplierName || null,
          JSON.stringify(input.supplierEvaluation),
          input.shortageRiskSummary,
          input.reason,
          input.agentExplanation || null,
        ]
      );
      return mapRow(res.rows[0]);
    }

    const id = uuidv4();
    const recommendationId = `REC-${uuidv4().slice(0, 8).toUpperCase()}`;
    const res = await query(
      `INSERT INTO reorder_recommendations (
        id, recommendation_id, product_id, sku, product_name, warehouse_id, status,
        risk_level, available_stock, incoming_stock, predicted_daily_demand,
        stock_coverage_days, reorder_point, target_stock, recommended_quantity,
        recommended_reorder_date, expected_replenishment_date,
        preferred_supplier_id, preferred_supplier_name, supplier_evaluation,
        shortage_risk_summary, reason, agent_explanation
      ) VALUES (
        $1, $2, $3, $4, $5, $6, 'pending',
        $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16,
        $17, $18, $19::jsonb,
        $20, $21, $22
      )
      RETURNING *`,
      [
        id,
        recommendationId,
        input.productId,
        input.sku,
        input.productName,
        input.warehouseId,
        input.riskLevel,
        input.availableStock,
        input.incomingStock,
        input.predictedDailyDemand,
        input.stockCoverageDays,
        input.reorderPoint,
        input.targetStock,
        input.recommendedQuantity,
        input.recommendedReorderDate,
        input.expectedReplenishmentDate,
        input.preferredSupplierId || null,
        input.preferredSupplierName || null,
        JSON.stringify(input.supplierEvaluation),
        input.shortageRiskSummary,
        input.reason,
        input.agentExplanation || null,
      ]
    );
    return mapRow(res.rows[0]);
  },

  async findAll(filters: {
    warehouseIds?: string[];
    warehouseId?: string;
    status?: string;
  } = {}): Promise<IReorderRecommendation[]> {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters.warehouseIds) {
      if (filters.warehouseIds.length === 0) return [];
      params.push(filters.warehouseIds);
      clauses.push(`warehouse_id = ANY($${params.length}::text[])`);
    }
    if (filters.warehouseId && filters.warehouseId !== 'ALL') {
      params.push(filters.warehouseId);
      clauses.push(`warehouse_id = $${params.length}`);
    }
    if (filters.status && filters.status !== 'ALL') {
      params.push(filters.status);
      clauses.push(`status = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await query(
      `SELECT * FROM reorder_recommendations ${where} ORDER BY created_at DESC LIMIT 100`,
      params
    );
    return res.rows.map(mapRow);
  },

  async findByIdentifier(idOrRecId: string): Promise<IReorderRecommendation | null> {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrRecId
      );
    const res = await query(
      isUuid
        ? 'SELECT * FROM reorder_recommendations WHERE id = $1 LIMIT 1'
        : 'SELECT * FROM reorder_recommendations WHERE UPPER(recommendation_id) = UPPER($1) LIMIT 1',
      [idOrRecId]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },

  async updateReview(
    id: string,
    patch: {
      status: RecommendationStatus;
      approvedQuantity?: number;
      preferredSupplierId?: string;
      preferredSupplierName?: string;
      reviewedBy: string;
      reviewNotes?: string;
      replenishmentRequestId?: string;
    }
  ): Promise<IReorderRecommendation | null> {
    const res = await query(
      `UPDATE reorder_recommendations SET
        status = $2,
        approved_quantity = COALESCE($3, approved_quantity),
        preferred_supplier_id = COALESCE($4, preferred_supplier_id),
        preferred_supplier_name = COALESCE($5, preferred_supplier_name),
        reviewed_by = $6,
        reviewed_at = NOW(),
        review_notes = $7,
        replenishment_request_id = COALESCE($8, replenishment_request_id),
        updated_at = NOW()
      WHERE id = $1
      RETURNING *`,
      [
        id,
        patch.status,
        patch.approvedQuantity ?? null,
        patch.preferredSupplierId ?? null,
        patch.preferredSupplierName ?? null,
        patch.reviewedBy,
        patch.reviewNotes || null,
        patch.replenishmentRequestId || null,
      ]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  },
};
