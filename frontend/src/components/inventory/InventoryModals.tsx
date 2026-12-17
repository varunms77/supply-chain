import React, { useEffect, useState } from 'react';
import { X, Loader2, PackagePlus, ArrowLeftRight, CheckCircle2, History } from 'lucide-react';
import {
  DemandHistoryPoint,
  InventoryItemWithEval,
  InventoryTransaction,
  ReorderRecommendation,
  StockForecast,
} from '../../types/inventory';
import { MetaResources } from '../../types/shipment';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

export const RiskBadge: React.FC<{ risk: string }> = ({ risk }) => {
  const styles: Record<string, string> = {
    Healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Watchlist: 'bg-sky-50 text-sky-700 border-sky-200',
    'At Risk': 'bg-amber-50 text-amber-800 border-amber-200',
    Critical: 'bg-rose-50 text-rose-700 border-rose-200',
    'Out of Stock': 'bg-red-100 text-red-900 border-red-300',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${
        styles[risk] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {risk}
    </span>
  );
};

/* ============================================================================
 * 1. Create Product Modal
 * ========================================================================== */
export const CreateInventoryProductModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}> = ({ open, onClose, onCreated }) => {
  const { pushToast } = useToast();
  const [resources, setResources] = useState<MetaResources | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [productName, setProductName] = useState('');
  const [paperType, setPaperType] = useState('80gsm Bright White');
  const [paperSize, setPaperSize] = useState('A4');
  const [productCategory, setProductCategory] = useState('Office Copy');
  const [sku, setSku] = useState('');
  const [warehouseId, setWarehouseId] = useState('WH-SCR-01');
  const [currentStock, setCurrentStock] = useState(120);
  const [reservedStock, setReservedStock] = useState(10);
  const [reorderLevel, setReorderLevel] = useState(100);
  const [safetyStock, setSafetyStock] = useState(40);
  const [leadTimeDays, setLeadTimeDays] = useState(5);
  const [averageDailyDemand, setAverageDailyDemand] = useState(25);
  const [supplierId, setSupplierId] = useState('SUP-A');

  useEffect(() => {
    if (!open) return;
    api
      .getMetaResources()
      .then((res) => {
        setResources(res);
        if (res.warehouses[0]) setWarehouseId(res.warehouses[0].warehouseId);
        if (res.suppliers[0]) setSupplierId(res.suppliers[0].supplierId);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.createInventoryProduct({
        productName: productName.trim(),
        paperType: paperType.trim(),
        paperSize: paperSize.trim(),
        productCategory,
        sku: sku.trim().toUpperCase(),
        unit: 'boxes',
        warehouseId,
        currentStock: Number(currentStock),
        reservedStock: Number(reservedStock),
        reorderLevel: Number(reorderLevel),
        safetyStock: Number(safetyStock),
        leadTimeDays: Number(leadTimeDays),
        averageDailyDemand: Number(averageDailyDemand),
        supplierIds: [supplierId],
      });
      pushToast({
        type: 'success',
        title: 'Inventory Product Added',
        message: `${productName} (${sku.toUpperCase()}) persisted to PostgreSQL.`,
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to add product');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PackagePlus className="w-5 h-5 text-sky-300" />
            <h3 className="text-sm font-bold">Add Paper Inventory Product</h3>
          </div>
          <button onClick={onClose} className="text-navy-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Product Name *</label>
              <input
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. A4 Copy Paper Ultra"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">SKU *</label>
              <input
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. DM-A4-ULTRA"
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Paper Type *</label>
              <input
                required
                value={paperType}
                onChange={(e) => setPaperType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Paper Size *</label>
              <input
                required
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category *</label>
              <select
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option>Office Copy</option>
                <option>Commercial Print</option>
                <option>Eco Office</option>
                <option>Specialty Stock</option>
                <option>Executive Line</option>
                <option>Packaging</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Warehouse *</label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {(resources?.warehouses || []).map((w) => (
                  <option key={w.warehouseId} value={w.warehouseId}>
                    {w.name} ({w.warehouseId})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Current Stock</label>
              <input
                type="number"
                min={0}
                value={currentStock}
                onChange={(e) => setCurrentStock(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reserved Stock</label>
              <input
                type="number"
                min={0}
                value={reservedStock}
                onChange={(e) => setReservedStock(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reorder Level</label>
              <input
                type="number"
                min={0}
                value={reorderLevel}
                onChange={(e) => setReorderLevel(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Safety Stock</label>
              <input
                type="number"
                min={0}
                value={safetyStock}
                onChange={(e) => setSafetyStock(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Supplier Lead Time (days)
              </label>
              <input
                type="number"
                min={1}
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Avg Daily Demand
              </label>
              <input
                type="number"
                min={1}
                value={averageDailyDemand}
                onChange={(e) => setAverageDailyDemand(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Primary Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {(resources?.suppliers || []).map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-bold hover:bg-navy-800"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create Product
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. Stock Adjustment / Consumption Modal
 * ========================================================================== */
export const StockTransactionModal: React.FC<{
  item: InventoryItemWithEval | null;
  onClose: () => void;
  onCompleted: () => void;
}> = ({ item, onClose, onCompleted }) => {
  const { pushToast } = useToast();
  const [type, setType] = useState<'consumption' | 'receipt' | 'adjustment' | 'reservation' | 'release'>('consumption');
  const [quantity, setQuantity] = useState(20);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.recordInventoryTransaction({
        productId: item.productId,
        warehouseId: item.warehouseId,
        type,
        quantity: Number(quantity),
        reason: reason.trim(),
      });
      pushToast({
        type: 'success',
        title: `Stock ${type} recorded`,
        message: `${item.productName} (${item.warehouseId}) updated and stockout risk recalculated.`,
      });
      onCompleted();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Transaction failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-sky-300" />
            <div>
              <h3 className="text-sm font-bold">Record Stock Movement</h3>
              <p className="text-[11px] text-navy-200">
                {item.productName} • {item.warehouseId}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-navy-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <div>
              <div className="text-slate-500">Current</div>
              <div className="font-mono font-bold text-navy-900">{item.currentStock}</div>
            </div>
            <div>
              <div className="text-slate-500">Reserved</div>
              <div className="font-mono font-bold text-amber-700">{item.reservedStock}</div>
            </div>
            <div>
              <div className="text-slate-500">Available</div>
              <div className="font-mono font-bold text-emerald-700">{item.availableStock}</div>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Movement Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="consumption">Stock Consumption (Fulfill Orders)</option>
              <option value="receipt">Manual Stock Receipt (+)</option>
              <option value="adjustment">Cycle Count Adjustment (+/-)</option>
              <option value="reservation">Reserve Stock for Order</option>
              <option value="release">Release Reserved Stock</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quantity ({item.unit}) {type === 'adjustment' ? '(use negative for shrinkage)' : ''}
            </label>
            <input
              type="number"
              required
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Audit Reason *
            </label>
            <input
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Daily corporate dispatch draw / cycle count"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white font-bold hover:bg-navy-800"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Transaction
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. Approve / Edit Reorder Recommendation Modal (Admin Only)
 * ========================================================================== */
export const ApproveReorderModal: React.FC<{
  rec: ReorderRecommendation | null;
  onClose: () => void;
  onApproved: () => void;
}> = ({ rec, onClose, onApproved }) => {
  const { pushToast } = useToast();
  const [qty, setQty] = useState(0);
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rec) {
      setQty(rec.recommendedQuantity);
      setSupplierId(rec.preferredSupplierId || rec.supplierEvaluation[0]?.supplierId || 'SUP-A');
      setNotes('');
    }
  }, [rec]);

  if (!rec) return null;

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.approveRecommendation(rec.recommendationId, {
        approvedQuantity: Number(qty),
        supplierId,
        notes: notes.trim() || undefined,
      });
      pushToast({
        type: 'success',
        title: `Approved ${rec.recommendationId}`,
        message: `Replenishment Request ${res.replenishmentRequest.requestId} created for ${qty} boxes.`,
      });
      onApproved();
      onClose();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Approval Failed', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">Authorize Replenishment Request</h3>
              <p className="text-[11px] text-navy-200">
                {rec.recommendationId} • {rec.productName} ({rec.warehouseId})
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-navy-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleApprove} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-bold text-navy-900">Agent & Stockout Reasoning</div>
            <p className="text-slate-600 leading-relaxed">{rec.agentExplanation || rec.reason}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Order Quantity (Editable)
              </label>
              <input
                type="number"
                min={1}
                required
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Select Evaluated Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {rec.supplierEvaluation.map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.name} ({s.reliabilityScore}% rel • {s.delayedShipments} delayed)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Approval Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional PO authorization notes"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Approve & Create Request
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. Product Detail & Audit History Modal
 * ========================================================================== */
export const InventoryDetailModal: React.FC<{
  item: InventoryItemWithEval | null;
  onClose: () => void;
}> = ({ item, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<{
    forecasts: StockForecast[];
    demandHistory: DemandHistoryPoint[];
    transactions: InventoryTransaction[];
  } | null>(null);

  useEffect(() => {
    if (!item) return;
    setLoading(true);
    api
      .getInventoryProductDetail(item.productId, item.warehouseId)
      .then((res) => setDetail(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [item]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-sky-300" />
            <div>
              <h3 className="text-sm font-bold">
                {item.productName} ({item.sku})
              </h3>
              <p className="text-[11px] text-navy-200">
                {item.warehouseId} • {item.paperType} • {item.paperSize}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-navy-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Physical', value: item.currentStock },
              { label: 'Reserved', value: item.reservedStock },
              { label: 'Available', value: item.availableStock },
              { label: 'Incoming', value: item.evaluation.incomingStock },
              { label: 'Coverage', value: `${item.evaluation.stockCoverageDays}d` },
            ].map((m) => (
              <div key={m.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">{m.label}</div>
                <div className="text-lg font-extrabold text-navy-900 font-mono mt-0.5">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-navy-900">Stockout Risk Explanation</span>
              <RiskBadge risk={item.evaluation.riskLevel} />
            </div>
            <p className="text-slate-600">{item.evaluation.riskExplanation}</p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-slate-500">Loading history & forecasts...</div>
          ) : (
            <>
              <div>
                <h4 className="font-bold text-navy-900 mb-2">
                  Forecast Horizons (7 / 14 / 30 Days)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(detail?.forecasts || []).map((f) => (
                    <div
                      key={f.forecastPeriodDays}
                      className="p-3 rounded-xl border border-slate-200 bg-white space-y-1"
                    >
                      <div className="font-bold text-navy-900">
                        Next {f.forecastPeriodDays} Days
                      </div>
                      <div className="font-mono text-base font-extrabold text-sky-700">
                        {f.totalPredictedDemand} {item.unit}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Daily: {f.predictedDailyDemand}/day ({f.confidenceLow}–{f.confidenceHigh})
                      </div>
                      <div className="text-[10px] text-slate-500">{f.modelName}</div>
                      {f.mae !== undefined && (
                        <div className="text-[10px] font-mono text-emerald-700">
                          MAE: {f.mae} | RMSE: {f.rmse}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-navy-900 mb-2">
                  Inventory Audit Transactions ({detail?.transactions.length || 0})
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">ID</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Delta</th>
                        <th className="py-2 px-3">New Stock</th>
                        <th className="py-2 px-3">By</th>
                        <th className="py-2 px-3">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail?.transactions || []).map((tx) => (
                        <tr key={tx._id}>
                          <td className="py-2 px-3 font-mono text-[11px]">{tx.transactionId}</td>
                          <td className="py-2 px-3 font-semibold">{tx.type}</td>
                          <td
                            className={`py-2 px-3 font-mono font-bold ${
                              tx.quantityDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {tx.quantityDelta >= 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}
                          </td>
                          <td className="py-2 px-3 font-mono">{tx.newStock}</td>
                          <td className="py-2 px-3 text-slate-600">{tx.performedBy}</td>
                          <td className="py-2 px-3 text-slate-600">{tx.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
