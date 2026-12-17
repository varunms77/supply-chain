import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  ArrowUpDown,
  Eye,
  MapPin,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { ALL_SHIPMENT_STATUSES, Shipment } from '../../types/shipment';
import { DelayBadge, StatusBadge, TrackingModeBadge } from '../ui/StatusBadge';
import { useAuth } from '../../context/AuthContext';

interface ShipmentTableProps {
  shipments: Shipment[];
  loading?: boolean;
  onTrackOnMap?: (shipmentId: string) => void;
  onOpenUpdateStatus: (shipment: Shipment) => void;
  onOpenCreate?: () => void;
}

export const ShipmentTable: React.FC<ShipmentTableProps> = ({
  shipments,
  loading = false,
  onTrackOnMap,
  onOpenUpdateStatus,
  onOpenCreate,
}) => {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [destinationFilter, setDestinationFilter] = useState('ALL');
  const [sortAsc, setSortAsc] = useState<boolean | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const isDriver = user?.role === 'driver';

  const suppliers = useMemo(
    () =>
      Array.from(
        new Set(shipments.map((s) => s.supplier?.name).filter((n): n is string => Boolean(n)))
      ).sort(),
    [shipments]
  );

  const destinations = useMemo(
    () => Array.from(new Set(shipments.map((s) => s.destination.city))).sort(),
    [shipments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = shipments.filter((s) => {
      if (statusFilter !== 'ALL' && s.currentStatus !== statusFilter) return false;
      if (supplierFilter !== 'ALL' && s.supplier?.name !== supplierFilter) return false;
      if (destinationFilter !== 'ALL' && s.destination.city !== destinationFilter) return false;
      if (q) {
        return (
          s.shipmentId.toLowerCase().includes(q) ||
          s.trackingNumber.toLowerCase().includes(q) ||
          s.product.name.toLowerCase().includes(q) ||
          s.destination.name.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortAsc !== null) {
      return [...list].sort((a, b) => {
        const diff =
          new Date(a.estimatedDelivery).getTime() - new Date(b.estimatedDelivery).getTime();
        return sortAsc ? diff : -diff;
      });
    }
    return list;
  }, [shipments, search, statusFilter, supplierFilter, destinationFilter, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header & Filters */}
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-navy-900">Shipment Management</h3>
          <p className="text-xs text-slate-500">
            Showing {filtered.length} of {shipments.length} tracked shipments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID or Tracking #..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500 w-48"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500"
          >
            <option value="ALL">All Statuses</option>
            {ALL_SHIPMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          {!isDriver && (
            <select
              value={supplierFilter}
              onChange={(e) => {
                setSupplierFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500 max-w-[160px]"
            >
              <option value="ALL">All Suppliers</option>
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          )}

          <select
            value={destinationFilter}
            onChange={(e) => {
              setDestinationFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500"
          >
            <option value="ALL">All Destinations</option>
            {destinations.map((dest) => (
              <option key={dest} value={dest}>
                {dest}
              </option>
            ))}
          </select>

          <button
            onClick={() => setSortAsc((prev) => (prev === null ? true : !prev))}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              sortAsc !== null
                ? 'bg-navy-50 border-navy-200 text-navy-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            ETA {sortAsc === true ? '↑' : sortAsc === false ? '↓' : ''}
          </button>

          {onOpenCreate && (user?.role === 'admin' || user?.role === 'dispatcher') && (
            <button
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Shipment
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4">Shipment ID</th>
              <th className="py-3 px-3">Tracking #</th>
              <th className="py-3 px-3">Product</th>
              <th className="py-3 px-3">Qty</th>
              {!isDriver && <th className="py-3 px-3">Supplier</th>}
              <th className="py-3 px-3">Origin</th>
              <th className="py-3 px-3">Destination</th>
              <th className="py-3 px-3">Vehicle</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3">Current ETA</th>
              <th className="py-3 px-3">Updated</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={12} className="p-4">
                    <div className="h-5 bg-slate-100 rounded animate-pulse" />
                  </td>
                </tr>
              ))
            ) : paged.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-12 text-center text-slate-500">
                  No shipments match the active filters.
                </td>
              </tr>
            ) : (
              paged.map((s) => (
                <tr key={s._id} className="hover:bg-slate-50/90 transition-colors">
                  <td className="py-3 px-4 font-mono font-bold text-navy-900 whitespace-nowrap">
                    <Link to={`/shipments/${s.shipmentId}`} className="hover:underline">
                      {s.shipmentId}
                    </Link>
                    {s.trackingMode !== 'none' && (
                      <div className="mt-1">
                        <TrackingModeBadge
                          mode={s.trackingMode}
                          paused={s.simulationState?.paused}
                        />
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {s.trackingNumber}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900 max-w-[170px] truncate">
                      {s.product.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[170px]">
                      {s.product.paperType}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">
                    {s.quantity} {s.unit}
                  </td>
                  {!isDriver && (
                    <td className="py-3 px-3 text-slate-600 max-w-[150px] truncate">
                      {s.supplier?.name || '—'}
                    </td>
                  )}
                  <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                    {s.origin.city}, {s.origin.state}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-medium text-slate-800">{s.destination.city}</div>
                    <div className="text-[11px] text-slate-500 max-w-[140px] truncate">
                      {s.destination.name}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                    <div>{s.vehicle.registration}</div>
                    <div className="text-[11px] text-slate-500">{s.driver.name}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={s.currentStatus} />
                      <DelayBadge
                        delayStatus={s.delayStatus}
                        delayMinutes={s.delayMinutes}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                    <div className="font-medium">
                      {new Date(s.estimatedDelivery).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(s.estimatedDelivery).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap text-slate-500">
                    {new Date(s.updatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        to={`/shipments/${s.shipmentId}`}
                        title="View Details"
                        className="p-1.5 rounded-lg border border-slate-200 text-navy-800 hover:bg-navy-50 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Link>
                      {onTrackOnMap && (
                        <button
                          onClick={() => onTrackOnMap(s.shipmentId)}
                          title="Focus on Map"
                          className="p-1.5 rounded-lg border border-slate-200 text-sky-700 hover:bg-sky-50 transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => onOpenUpdateStatus(s)}
                        title="Update Status"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
        <span>
          Page {safePage} of {totalPages}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
