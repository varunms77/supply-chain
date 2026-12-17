import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  PackageCheck,
  AlertTriangle,
  Flame,
  TrendingDown,
  Truck,
  Search,
  ArrowUpDown,
  Plus,
  Bot,
  Sliders,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Eye,
  ArrowLeftRight,
  BellRing,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
} from 'recharts';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  AgentAnalysisReport,
  DemandHistoryPoint,
  IncomingShipmentRecord,
  InventoryItemWithEval,
  InventoryStats,
  ReorderRecommendation,
  ReplenishmentRequest,
  StockAlert,
  StockForecast,
  WhatIfSimulationResult,
} from '../types/inventory';
import {
  ApproveReorderModal,
  CreateInventoryProductModal,
  InventoryDetailModal,
  RiskBadge,
  StockTransactionModal,
} from '../components/inventory/InventoryModals';
import { DashboardSkeleton } from '../components/ui/Skeleton';

export const InventoryPage: React.FC = () => {
  const { user } = useAuth();
  const { subscribe } = useSocket();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<InventoryStats | null>(null);
  const [items, setItems] = useState<InventoryItemWithEval[]>([]);
  const [recommendations, setRecommendations] = useState<ReorderRecommendation[]>([]);
  const [requests, setRequests] = useState<ReplenishmentRequest[]>([]);
  const [alerts, setAlerts] = useState<StockAlert[]>([]);
  const [incomingShipments, setIncomingShipments] = useState<IncomingShipmentRecord[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortAsc, setSortAsc] = useState(true);

  // Selected product for Forecast chart + Simulator
  const [selectedKey, setSelectedKey] = useState<{ productId: string; warehouseId: string }>({
    productId: 'PRD-A4-COPY',
    warehouseId: 'WH-SCR-01',
  });
  const [horizonDays, setHorizonDays] = useState<7 | 14 | 30>(14);
  const [selectedForecast, setSelectedForecast] = useState<StockForecast | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<DemandHistoryPoint[]>([]);
  const [runningForecast, setRunningForecast] = useState(false);

  // Agentic AI Copilot
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentReport, setAgentReport] = useState<AgentAnalysisReport | null>(null);

  // What-If Simulator
  const [simDemandPct, setSimDemandPct] = useState(30);
  const [simDelayDays, setSimDelayDays] = useState(3);
  const [simSupplierFail, setSimSupplierFail] = useState(false);
  const [simStockDropPct, setSimStockDropPct] = useState(0);
  const [simResult, setSimResult] = useState<WhatIfSimulationResult | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  // Modals & Receipts
  const [createOpen, setCreateOpen] = useState(false);
  const [txItem, setTxItem] = useState<InventoryItemWithEval | null>(null);
  const [detailItem, setDetailItem] = useState<InventoryItemWithEval | null>(null);
  const [approveRec, setApproveRec] = useState<ReorderRecommendation | null>(null);
  const [receiptQtyMap, setReceiptQtyMap] = useState<Record<string, number>>({});

  const isAdmin = user?.role === 'admin';
  const isWarehouseOp = user?.role === 'warehouse_operator';
  const canAdjustStock = isAdmin || isWarehouseOp;
  const canSimulate = isAdmin || user?.role === 'dispatcher';

  const loadAll = useCallback(async () => {
    try {
      const [statsRes, itemsRes, recRes, alertRes, incRes] = await Promise.all([
        api.getInventoryStats(),
        api.getInventoryItems({ limit: 100 }),
        api.getReorderRecommendations(),
        api.getInventoryAlerts(),
        api.getIncomingInventoryShipments(),
      ]);
      setStats(statsRes);
      setItems(itemsRes.items);
      setRecommendations(recRes.recommendations);
      setRequests(recRes.replenishmentRequests);
      setAlerts(alertRes.alerts);
      setIncomingShipments(incRes.incomingShipments);

      if (itemsRes.items.length > 0) {
        const stillExists = itemsRes.items.some(
          (i) =>
            i.productId === selectedKey.productId &&
            i.warehouseId === selectedKey.warehouseId
        );
        if (!stillExists) {
          setSelectedKey({
            productId: itemsRes.items[0].productId,
            warehouseId: itemsRes.items[0].warehouseId,
          });
        }
      }
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Inventory Load Error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [pushToast, selectedKey.productId, selectedKey.warehouseId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Load selected product's historical demand + forecast chart
  const loadProductForecast = useCallback(async () => {
    if (!selectedKey.productId) return;
    try {
      const detail = await api.getInventoryProductDetail(
        selectedKey.productId,
        selectedKey.warehouseId
      );
      setSelectedHistory(detail.demandHistory || []);
      const match =
        detail.forecasts.find((f) => f.forecastPeriodDays === horizonDays) ||
        detail.forecasts[0] ||
        null;
      setSelectedForecast(match);
    } catch {
      // handled cleanly
    }
  }, [selectedKey, horizonDays]);

  useEffect(() => {
    loadProductForecast();
  }, [loadProductForecast]);

  // Real-time Socket.IO inventory updates (zero refresh)
  useEffect(() => {
    const refreshHandler = () => {
      loadAll();
      loadProductForecast();
    };
    const unsubs = [
      subscribe('inventory:updated', refreshHandler),
      subscribe('inventory:lowStock', (p) => {
        refreshHandler();
        if (p?.alert?.title) {
          pushToast({ type: 'warning', title: p.alert.title, message: p.alert.description });
        }
      }),
      subscribe('inventory:stockoutRisk', (p) => {
        refreshHandler();
        if (p?.alert?.title) {
          pushToast({ type: 'error', title: p.alert.title, message: p.alert.description });
        }
      }),
      subscribe('inventory:forecastUpdated', refreshHandler),
      subscribe('inventory:reorderRecommended', refreshHandler),
      subscribe('inventory:reorderApproved', refreshHandler),
      subscribe('inventory:shipmentReceived', refreshHandler),
      subscribe('shipment:delayed', refreshHandler),
      subscribe('shipment:delivered', refreshHandler),
    ];
    return () => unsubs.forEach((u) => u());
  }, [subscribe, loadAll, loadProductForecast, pushToast]);

  const warehouses = useMemo(
    () => Array.from(new Set(items.map((i) => i.warehouseId))).sort(),
    [items]
  );
  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.productCategory))).sort(),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => {
        if (warehouseFilter !== 'ALL' && i.warehouseId !== warehouseFilter) return false;
        if (categoryFilter !== 'ALL' && i.productCategory !== categoryFilter) return false;
        if (statusFilter !== 'ALL' && i.evaluation.riskLevel !== statusFilter) return false;
        if (q) {
          return (
            i.sku.toLowerCase().includes(q) ||
            i.productName.toLowerCase().includes(q) ||
            i.productId.toLowerCase().includes(q) ||
            i.paperType.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        sortAsc ? a.availableStock - b.availableStock : b.availableStock - a.availableStock
      );
  }, [items, search, warehouseFilter, categoryFilter, statusFilter, sortAsc]);

  const forecastChartData = useMemo(() => {
    const histRows = selectedHistory.slice(-21).map((h) => ({
      date: h.date.slice(5),
      actual: h.quantityConsumed,
      predicted: null as number | null,
      range: null as [number, number] | null,
    }));
    const predRows = (selectedForecast?.dailySeries || []).map((p) => ({
      date: p.date.slice(5),
      actual: null as number | null,
      predicted: p.predictedDemand,
      range: [p.confidenceLow, p.confidenceHigh] as [number, number],
    }));
    return [...histRows, ...predRows];
  }, [selectedHistory, selectedForecast]);

  const handleRunForecast = async () => {
    setRunningForecast(true);
    try {
      await api.runInventoryForecast({
        productId: selectedKey.productId,
        warehouseId: selectedKey.warehouseId,
        horizons: [7, 14, 30],
      });
      await loadProductForecast();
      await loadAll();
      pushToast({
        type: 'success',
        title: 'Demand Forecast Updated',
        message: `Evaluated ${selectedKey.productId} across 7, 14, and 30-day horizons.`,
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Forecast Error', message: err.message });
    } finally {
      setRunningForecast(false);
    }
  };

  const handleRunAgent = async () => {
    setAgentBusy(true);
    try {
      const report = await api.runInventoryAgent({
        prompt: 'Analyze all stockout risks, incoming shipment delays, and supplier options',
      });
      setAgentReport(report);
      await loadAll();
      pushToast({
        type: 'info',
        title: 'Inventory Agent Completed',
        message: report.summary,
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Agent Error', message: err.message });
    } finally {
      setAgentBusy(false);
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimBusy(true);
    try {
      const res = await api.simulateInventoryScenario({
        productId: selectedKey.productId,
        warehouseId: selectedKey.warehouseId,
        demandIncreasePct: Number(simDemandPct),
        shipmentDelayDays: Number(simDelayDays),
        supplierCannotDeliver: simSupplierFail,
        stockDecreasePct: Number(simStockDropPct),
      });
      setSimResult(res);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Simulation Error', message: err.message });
    } finally {
      setSimBusy(false);
    }
  };

  const handleConfirmReceipt = async (inc: IncomingShipmentRecord) => {
    const qty = receiptQtyMap[inc.shipmentId] ?? inc.quantity;
    try {
      const res = await api.confirmShipmentReceipt({
        shipmentId: inc.shipmentId,
        receivedQuantity: Number(qty),
        warehouseId: inc.destinationWarehouseId,
      });
      pushToast({
        type: res.duplicate ? 'info' : 'success',
        title: res.duplicate ? 'Already Confirmed' : `Receipt Confirmed: ${inc.shipmentId}`,
        message: res.duplicate
          ? 'Idempotent guard prevented duplicate stock addition.'
          : `Added ${qty} ${inc.unit} to physical warehouse stock.`,
      });
      loadAll();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Receipt Failed', message: err.message });
    }
  };

  if (loading && !stats) {
    return <DashboardSkeleton />;
  }

  if (user?.role === 'driver') {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-navy-900">Restricted Access</h2>
        <p className="text-xs text-slate-600">
          Drivers do not have access to internal warehouse inventory management.
        </p>
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Products',
      value: stats?.totalProducts ?? 0,
      sub: isWarehouseOp ? 'Assigned warehouse SKUs' : 'Active paper SKUs',
      icon: Boxes,
      accent: 'bg-navy-50 text-navy-800',
    },
    {
      label: 'Total Available Stock',
      value: (stats?.totalAvailableStock ?? 0).toLocaleString(),
      sub: 'Physical minus reserved',
      icon: PackageCheck,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Low Stock Items',
      value: stats?.lowStockItems ?? 0,
      sub: 'At Risk / Watchlist',
      icon: AlertTriangle,
      accent: 'bg-amber-50 text-amber-800',
    },
    {
      label: 'Critical Stock Items',
      value: stats?.criticalStockItems ?? 0,
      sub: 'Critical / Out of Stock',
      icon: Flame,
      accent: 'bg-rose-50 text-rose-700',
    },
    {
      label: 'Predicted Stockouts',
      value: stats?.predictedStockouts ?? 0,
      sub: 'Within 14-day window',
      icon: TrendingDown,
      accent: 'bg-red-50 text-red-700',
    },
    {
      label: 'Incoming Inventory',
      value: (stats?.incomingInventory ?? 0).toLocaleString(),
      sub: 'From Checkpoint 1 shipments',
      icon: Truck,
      accent: 'bg-sky-50 text-sky-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Section A: Inventory Overview Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-navy-900 tracking-tight">
            Inventory Predictor & AI Replenishment
          </h2>
          <p className="text-xs text-slate-500">
            Shipment-aware demand forecasting, stockout prediction, and human-approved restocking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRunAgent}
            disabled={agentBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 shadow-sm"
          >
            {agentBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            Run Inventory Agent
          </button>

          {canAdjustStock && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-bold hover:bg-navy-800 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          )}
        </div>
      </div>

      {/* 6 Live KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {kpi.label}
                </span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${kpi.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-extrabold text-navy-900 font-mono">
                {kpi.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Section B: Product Stock Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-navy-900">Product Stock & Risk Registry</h3>
            <p className="text-xs text-slate-500">
              Available Stock = Current Stock − Reserved Stock • Incoming shipments shown separately
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-44"
              />
            </div>

            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="ALL">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="ALL">All Risk Levels</option>
              <option value="Healthy">Healthy</option>
              <option value="Watchlist">Watchlist</option>
              <option value="At Risk">At Risk</option>
              <option value="Critical">Critical</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>

            <button
              onClick={() => setSortAsc((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Avail {sortAsc ? '↑' : '↓'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-3">Product Name</th>
                <th className="py-3 px-3">Paper Type</th>
                <th className="py-3 px-3">Warehouse</th>
                <th className="py-3 px-3 text-right">Current</th>
                <th className="py-3 px-3 text-right">Reserved</th>
                <th className="py-3 px-3 text-right">Available</th>
                <th className="py-3 px-3 text-right">Incoming</th>
                <th className="py-3 px-3 text-right">Reorder Lvl</th>
                <th className="py-3 px-3">Stock Status</th>
                <th className="py-3 px-3">Predicted Stockout</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const isSelected =
                  item.productId === selectedKey.productId &&
                  item.warehouseId === selectedKey.warehouseId;
                return (
                  <tr
                    key={item._id}
                    onClick={() =>
                      setSelectedKey({
                        productId: item.productId,
                        warehouseId: item.warehouseId,
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-bold text-navy-900 whitespace-nowrap">
                      {item.sku}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-900">
                      {item.productName}
                    </td>
                    <td className="py-3 px-3 text-slate-600">{item.paperType}</td>
                    <td className="py-3 px-3 font-mono text-slate-700">{item.warehouseId}</td>
                    <td className="py-3 px-3 text-right font-mono">{item.currentStock}</td>
                    <td className="py-3 px-3 text-right font-mono text-amber-700">
                      {item.reservedStock}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-navy-900">
                      {item.availableStock}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sky-700 font-semibold">
                      +{item.evaluation.incomingStock}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-500">
                      {item.reorderLevel}
                    </td>
                    <td className="py-3 px-3">
                      <RiskBadge risk={item.evaluation.riskLevel} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                      {item.evaluation.predictedStockoutDate ? (
                        <span className="font-semibold text-rose-700">
                          {new Date(item.evaluation.predictedStockoutDate).toLocaleDateString()} (
                          {item.evaluation.daysUntilStockout}d)
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          {item.evaluation.stockCoverageDays}d coverage
                        </span>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setDetailItem(item)}
                          title="View Details & Audit History"
                          className="p-1.5 rounded-lg border border-slate-200 text-navy-800 hover:bg-navy-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canAdjustStock && (
                          <button
                            onClick={() => setTxItem(item)}
                            title="Record Stock Adjustment / Consumption"
                            className="p-1.5 rounded-lg border border-slate-200 text-sky-700 hover:bg-sky-50"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section C (Demand Forecast Chart) & Section D (Stockout Prediction) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                ML Demand Forecast — {selectedKey.productId} ({selectedKey.warehouseId})
              </h3>
              <p className="text-xs text-slate-500">
                {selectedForecast
                  ? `${selectedForecast.modelName} • MAE: ${
                      selectedForecast.mae ?? 'N/A'
                    } | RMSE: ${selectedForecast.rmse ?? 'N/A'} (Baseline MAE: ${
                      selectedForecast.baselineMae ?? 'N/A'
                    })`
                  : 'Select a product row to inspect demand forecast'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {([7, 14, 30] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHorizonDays(h)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    horizonDays === h
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {h}d
                </button>
              ))}
              <button
                onClick={handleRunForecast}
                disabled={runningForecast}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold hover:bg-sky-100"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${runningForecast ? 'animate-spin' : ''}`}
                />
                Retrain
              </button>
            </div>
          </div>

          {selectedForecast?.dataWarning && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <strong>Data Sufficiency Notice:</strong> {selectedForecast.dataWarning}
            </div>
          )}

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecastChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="range"
                  name="Confidence Band"
                  fill="#bae6fd"
                  stroke="none"
                  fillOpacity={0.45}
                />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual Consumption"
                  stroke="#0b1633"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  name="Forecast Demand"
                  stroke="#0284c7"
                  strokeDasharray="6 4"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Section D: Stockout Prediction Panel */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-navy-900 text-white">
            <h3 className="text-xs font-bold uppercase tracking-wider">
              Stockout Prediction Engine
            </h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
            {items
              .filter((i) => i.evaluation.riskLevel !== 'Healthy')
              .map((i) => (
                <div key={i._id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">
                      {i.productName} ({i.warehouseId})
                    </span>
                    <RiskBadge risk={i.evaluation.riskLevel} />
                  </div>
                  <div className="text-[11px] font-mono text-slate-600">
                    Avail: {i.availableStock} | Incoming: {i.evaluation.incomingStock} | Demand:{' '}
                    {i.evaluation.forecastDailyDemand}/d | Lead: {i.leadTimeDays}d
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    {i.evaluation.riskExplanation}
                  </p>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* Section F (Reorder Recommendations) + Section G (Inventory Alerts) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Intelligent Reorder Recommendations ({recommendations.length})
              </h3>
              <p className="text-xs text-slate-500">
                Human approval required before any replenishment purchase request is created
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {recommendations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No reorder recommendations generated.
              </div>
            ) : (
              recommendations.map((rec) => (
                <div key={rec._id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-navy-900">
                        {rec.recommendationId}
                      </span>
                      <span className="font-bold text-slate-900">{rec.productName}</span>
                      <span className="font-mono text-slate-500">{rec.warehouseId}</span>
                      <RiskBadge risk={rec.riskLevel} />
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        rec.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : rec.status === 'rejected'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {rec.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-500">Recommended Qty:</span>{' '}
                      <strong className="font-mono text-navy-900">
                        {rec.approvedQuantity ?? rec.recommendedQuantity}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Reorder Point:</span>{' '}
                      <strong className="font-mono">{rec.reorderPoint}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Reorder By:</span>{' '}
                      <strong>{new Date(rec.recommendedReorderDate).toLocaleDateString()}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Supplier:</span>{' '}
                      <strong>{rec.preferredSupplierName || 'TBD'}</strong>
                    </div>
                  </div>

                  <p className="text-slate-600 leading-snug">
                    {rec.agentExplanation || rec.reason}
                  </p>

                  {rec.status === 'pending' && isAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => setApproveRec(rec)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Review & Approve
                      </button>
                      <button
                        onClick={async () => {
                          await api.rejectRecommendation(rec.recommendationId, 'Deferred by Admin');
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}

                  {rec.replenishmentRequestId && (
                    <div className="text-[11px] font-semibold text-emerald-700">
                      Approved Request: <span className="font-mono">{rec.replenishmentRequestId}</span>{' '}
                      by {rec.reviewedBy}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {requests.length > 0 && (
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                Approved Replenishment Requests ({requests.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {requests.slice(0, 6).map((r) => (
                  <span
                    key={r._id}
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono text-emerald-900"
                  >
                    {r.requestId}: {r.quantity} {r.unit} {r.productName} ({r.supplierName})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Section G: Inventory Alerts */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-rose-50/70 flex items-center gap-2">
            <BellRing className="w-4 h-4 text-rose-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-900">
              Inventory Alerts ({alerts.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-[430px] overflow-y-auto">
            {alerts.map((a) => (
              <div key={a._id} className="p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-navy-900">{a.title}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {new Date(a.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-slate-600 leading-snug">{a.description}</p>
                {!a.acknowledged && canAdjustStock && (
                  <button
                    onClick={async () => {
                      await api.acknowledgeInventoryAlert(a.alertId);
                      loadAll();
                    }}
                    className="text-[11px] font-semibold text-navy-700 hover:underline"
                  >
                    Acknowledge Alert
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section E: Incoming Shipment Inventory & Warehouse Receiving */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Checkpoint 1 Incoming Shipment Inventory & Receiving Confirmation
            </h3>
            <p className="text-xs text-slate-500">
              Incoming quantities stay separate from physical stock until delivered and confirmed (idempotent receiving)
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Shipment</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3">Destination</th>
                <th className="py-2.5 px-3">Expected Qty</th>
                <th className="py-2.5 px-3">Transit Status</th>
                <th className="py-2.5 px-3">ETA</th>
                <th className="py-2.5 px-4 text-right">Warehouse Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {incomingShipments.map((inc) => (
                <tr key={inc.shipmentId}>
                  <td className="py-2.5 px-4 font-mono font-bold text-navy-900">
                    {inc.shipmentId}
                  </td>
                  <td className="py-2.5 px-3 font-medium">{inc.productName}</td>
                  <td className="py-2.5 px-3 font-mono">{inc.destinationWarehouseId}</td>
                  <td className="py-2.5 px-3 font-mono font-semibold">
                    {inc.quantity} {inc.unit}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        inc.delayStatus === 'Delayed'
                          ? 'bg-rose-100 text-rose-800'
                          : inc.currentStatus === 'Delivered'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sky-100 text-sky-900'
                      }`}
                    >
                      {inc.currentStatus}
                      {inc.delayStatus === 'Delayed' ? ` (+${inc.delayMinutes}m)` : ''}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {new Date(inc.estimatedDelivery).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {inc.receivingConfirmed ? (
                      <span className="text-emerald-700 font-semibold font-mono">
                        Confirmed ({inc.receiptTransactionId})
                      </span>
                    ) : inc.currentStatus === 'Delivered' && canAdjustStock ? (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={receiptQtyMap[inc.shipmentId] ?? inc.quantity}
                          onChange={(e) =>
                            setReceiptQtyMap((prev) => ({
                              ...prev,
                              [inc.shipmentId]: Number(e.target.value),
                            }))
                          }
                          className="w-16 px-2 py-1 border border-slate-200 rounded font-mono text-right"
                        />
                        <button
                          onClick={() => handleConfirmReceipt(inc)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                        >
                          Confirm Receipt
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">
                        {inc.currentStatus === 'Delivered' ? 'Pending operator' : 'In pipeline'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inventory Agent Copilot Trace + What-If Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Inventory Agent Copilot */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-navy-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-sky-300" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Inventory Agent — Controlled Tool Reasoning
              </h3>
            </div>
            <button
              onClick={handleRunAgent}
              disabled={agentBusy}
              className="px-3 py-1 rounded-lg bg-sky-500 text-navy-950 text-xs font-bold hover:bg-sky-400"
            >
              {agentBusy ? 'Analyzing...' : 'Analyze Risks'}
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs flex-1">
            {!agentReport ? (
              <div className="p-6 text-center text-slate-500">
                Click <strong>Analyze Risks</strong> to run the 7-tool Inventory Agent across
                PostgreSQL inventory, ML forecasts, Checkpoint 1 shipments, and supplier metrics.
              </div>
            ) : (
              <>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950">
                  <strong>Summary:</strong> {agentReport.summary}
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {agentReport.findings.map((f) => (
                    <div
                      key={`${f.productId}-${f.warehouseId}`}
                      className="p-3 rounded-xl border border-slate-200 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-navy-900">
                          {f.productName} ({f.warehouseId})
                        </span>
                        <RiskBadge risk={f.riskLevel} />
                      </div>
                      <p className="text-slate-600">{f.reasoning}</p>
                      <div className="font-semibold text-navy-800">{f.recommendedAction}</div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                    Tool Execution Trace ({agentReport.toolExecutionTrace.length} calls)
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {agentReport.toolExecutionTrace.map((t) => (
                      <div
                        key={t.step}
                        className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono font-bold text-navy-800">
                          #{t.step} {t.toolName}
                        </span>
                        <span className="text-slate-600 truncate">{t.outputSummary}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* What-If Inventory Simulator */}
        {canSimulate && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-amber-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-300" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  What-If Inventory Simulator (Non-Mutating)
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-amber-700 text-[10px] font-bold uppercase">
                SIMULATED
              </span>
            </div>

            <form onSubmit={handleRunSimulation} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Demand + (%)
                  </label>
                  <input
                    type="number"
                    value={simDemandPct}
                    onChange={(e) => setSimDemandPct(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Delay + (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={simDelayDays}
                    onChange={(e) => setSimDelayDays(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stock - (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={simStockDropPct}
                    onChange={(e) => setSimStockDropPct(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-1.5 pb-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={simSupplierFail}
                      onChange={(e) => setSimSupplierFail(e.target.checked)}
                    />
                    Supplier Fail
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={simBusy}
                className="w-full py-2 rounded-xl bg-amber-600 text-white font-bold hover:bg-amber-700"
              >
                {simBusy
                  ? 'Simulating...'
                  : `Simulate Scenario on ${selectedKey.productId} (${selectedKey.warehouseId})`}
              </button>

              {simResult && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                    {simResult.note}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Sim Stockout</div>
                      <div className="font-mono font-bold text-rose-700">
                        {simResult.simulatedOutcome.daysUntilStockout !== null
                          ? `${simResult.simulatedOutcome.daysUntilStockout} days`
                          : 'None'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Shortage Gap</div>
                      <div className="font-mono font-bold text-rose-700">
                        {simResult.simulatedOutcome.shortageQuantity}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Add&apos;l Reorder</div>
                      <div className="font-mono font-bold text-amber-700">
                        +{simResult.simulatedOutcome.additionalReorderRequirement}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Sim Risk</div>
                      <RiskBadge risk={simResult.simulatedOutcome.riskLevel} />
                    </div>
                  </div>
                  <p className="text-slate-700 font-medium">
                    {simResult.simulatedOutcome.recommendedCorrectiveAction}
                  </p>
                  <div className="h-36">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={simResult.simulatedOutcome.projectedSeries.slice(0, 12)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar
                          dataKey="projectedStock"
                          name="Simulated Projected Stock"
                          fill="#d97706"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </form>
          </div>
        )}
      </div>

      {/* Modals */}
      <CreateInventoryProductModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={loadAll}
      />
      <StockTransactionModal
        item={txItem}
        onClose={() => setTxItem(null)}
        onCompleted={() => {
          loadAll();
          loadProductForecast();
        }}
      />
      <ApproveReorderModal
        rec={approveRec}
        onClose={() => setApproveRec(null)}
        onApproved={loadAll}
      />
      <InventoryDetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
      />
    </div>
  );
};
