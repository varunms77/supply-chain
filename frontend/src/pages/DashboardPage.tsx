import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Package,
  Truck,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Clock,
  Activity,
  Calendar,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  ALL_SHIPMENT_STATUSES,
  DashboardStats,
  NotificationItem,
  Shipment,
} from '../types/shipment';
import { LiveTrackingMap } from '../components/map/LiveTrackingMap';
import { ShipmentTable } from '../components/shipments/ShipmentTable';
import { DelayBadge, StatusBadge } from '../components/ui/StatusBadge';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { RealGpsWidget } from '../components/tracking/RealGpsWidget';

interface DashboardPageProps {
  shipments: Shipment[];
  stats: DashboardStats | null;
  notifications: NotificationItem[];
  loading: boolean;
  dateFilter: { dateFrom: string; dateTo: string };
  onDateFilterChange: (next: { dateFrom: string; dateTo: string }) => void;
  onOpenCreate: () => void;
  onOpenUpdateStatus: (shipment: Shipment) => void;
  selectedMapShipmentId: string | null;
  onSelectMapShipment: (id: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  shipments,
  stats,
  notifications,
  loading,
  dateFilter,
  onDateFilterChange,
  onOpenCreate,
  onOpenUpdateStatus,
  selectedMapShipmentId,
  onSelectMapShipment,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [overviewStatusFilter, setOverviewStatusFilter] = useState<string>('ALL');
  const isDriver = user?.role === 'driver';
  const isAdmin = user?.role === 'admin';

  const filteredForDashboard = useMemo(() => {
    return shipments.filter((s) => {
      if (overviewStatusFilter !== 'ALL' && s.currentStatus !== overviewStatusFilter) {
        return false;
      }
      if (dateFilter.dateFrom) {
        if (new Date(s.createdAt) < new Date(dateFilter.dateFrom)) return false;
      }
      if (dateFilter.dateTo) {
        const end = new Date(dateFilter.dateTo);
        end.setHours(23, 59, 59, 999);
        if (new Date(s.createdAt) > end) return false;
      }
      return true;
    });
  }, [shipments, overviewStatusFilter, dateFilter]);

  const delayedOrAtRisk = useMemo(
    () =>
      filteredForDashboard.filter(
        (s) =>
          s.delayStatus === 'Delayed' ||
          s.delayStatus === 'At Risk' ||
          s.currentStatus === 'Delayed' ||
          s.currentStatus === 'Failed Delivery'
      ),
    [filteredForDashboard]
  );

  const upcomingDeliveries = useMemo(
    () =>
      filteredForDashboard
        .filter((s) => !['Delivered', 'Cancelled'].includes(s.currentStatus))
        .sort(
          (a, b) =>
            new Date(a.estimatedDelivery).getTime() - new Date(b.estimatedDelivery).getTime()
        )
        .slice(0, 5),
    [filteredForDashboard]
  );

  const recentActivity = useMemo(() => {
    const events: Array<{
      id: string;
      shipmentId: string;
      status: string;
      location: string;
      updatedBy: string;
      timestamp: string;
    }> = [];
    for (const s of filteredForDashboard) {
      const latest = s.statusHistory[s.statusHistory.length - 1];
      if (latest) {
        events.push({
          id: `${s.shipmentId}-${latest.timestamp}`,
          shipmentId: s.shipmentId,
          status: latest.status,
          location: latest.location,
          updatedBy: latest.updatedBy,
          timestamp: latest.timestamp,
        });
      }
    }
    return events
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [filteredForDashboard]);

  if (loading && !stats) {
    return <DashboardSkeleton />;
  }

  const focusedDriverShipment =
    shipments.find((s) => s.shipmentId === selectedMapShipmentId) ||
    shipments.find((s) => !['Delivered', 'Cancelled'].includes(s.currentStatus)) ||
    shipments[0];

  if (isDriver) {
    const driverKpis = [
      {
        label: 'Assigned Loads',
        value: stats?.totalShipments ?? shipments.length,
        sub: `Driver ${user?.driverId || ''}`,
        icon: Package,
        accent: 'bg-navy-50 text-navy-800',
      },
      {
        label: 'Active Deliveries',
        value: stats?.activeShipments ?? 0,
        sub: `${stats?.inTransit ?? 0} currently in transit`,
        icon: Truck,
        accent: 'bg-sky-50 text-sky-700',
      },
      {
        label: 'Route Delays',
        value: stats?.delayed ?? 0,
        sub: `${stats?.atRisk ?? 0} at risk`,
        icon: AlertTriangle,
        accent: 'bg-rose-50 text-rose-700',
      },
      {
        label: 'Completed Runs',
        value: stats?.delivered ?? 0,
        sub: 'Delivered with POD',
        icon: CheckCircle2,
        accent: 'bg-emerald-50 text-emerald-700',
      },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-navy-900 tracking-tight">
              Driver Route Console
            </h2>
            <p className="text-xs text-slate-500">
              Showing only shipments assigned to {user?.name} ({user?.driverId}) • Mode A Live GPS Enabled
            </p>
          </div>
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            Driver Privacy Scope Active (No Vendor/Fleet Data Exposed)
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {driverKpis.map((kpi) => {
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

        {focusedDriverShipment && (
          <RealGpsWidget
            shipment={focusedDriverShipment}
            onUpdated={() => {}}
          />
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2">
            <LiveTrackingMap
              shipments={filteredForDashboard}
              selectedShipmentId={selectedMapShipmentId}
              onSelectShipment={onSelectMapShipment}
              onNavigateDetails={(id) => navigate(`/shipments/${id}`)}
              heightClass="h-[420px]"
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-navy-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-300" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  My Route Alerts & Feed
                </h3>
              </div>
            </div>
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No alerts on your assigned routes.
                </div>
              ) : (
                notifications.slice(0, 10).map((n) => (
                  <div key={n._id || n.notificationId} className="p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy-900">{n.title}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {new Date(n.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-1">{n.description}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <ShipmentTable
          shipments={filteredForDashboard}
          loading={loading}
          onTrackOnMap={(id) => {
            onSelectMapShipment(id);
            window.scrollTo({ top: 180, behavior: 'smooth' });
          }}
          onOpenUpdateStatus={onOpenUpdateStatus}
        />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Shipments',
      value: stats?.totalShipments ?? shipments.length,
      sub: 'Persisted in PostgreSQL',
      icon: Package,
      accent: 'bg-navy-50 text-navy-800',
    },
    {
      label: 'Active Shipments',
      value: stats?.activeShipments ?? 0,
      sub: 'Open operational loads',
      icon: Truck,
      accent: 'bg-sky-50 text-sky-700',
    },
    {
      label: 'In Transit',
      value: stats?.inTransit ?? 0,
      sub: 'On highway / final mile',
      icon: Navigation,
      accent: 'bg-indigo-50 text-indigo-700',
    },
    {
      label: 'Delayed',
      value: stats?.delayed ?? 0,
      sub: `${stats?.atRisk ?? 0} additional at risk`,
      icon: AlertTriangle,
      accent: 'bg-rose-50 text-rose-700',
    },
    {
      label: 'Delivered',
      value: stats?.delivered ?? 0,
      sub: 'Completed with timestamp',
      icon: CheckCircle2,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'On-Time Delivery %',
      value: `${stats?.onTimePercentage ?? 100}%`,
      sub: 'SLA adherence rate',
      icon: TrendingUp,
      accent: 'bg-teal-50 text-teal-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Section A: Shipment Overview & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-navy-900 tracking-tight">
            {isAdmin ? 'Executive Supply Chain Control Tower' : 'Dispatch Operations Console'}
          </h2>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'Full administrative visibility, SLA analytics, and system governance • Updates automatically'
              : 'Live fleet dispatch, route monitoring, and operational exception handling'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              value={dateFilter.dateFrom}
              onChange={(e) =>
                onDateFilterChange({ ...dateFilter, dateFrom: e.target.value })
              }
              className="focus:outline-none text-slate-700"
              aria-label="Date from"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={dateFilter.dateTo}
              onChange={(e) =>
                onDateFilterChange({ ...dateFilter, dateTo: e.target.value })
              }
              className="focus:outline-none text-slate-700"
              aria-label="Date to"
            />
          </div>

          <select
            value={overviewStatusFilter}
            onChange={(e) => setOverviewStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500"
          >
            <option value="ALL">All Statuses</option>
            {ALL_SHIPMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 6 Live KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs hover:shadow-md transition-shadow"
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

      {/* Section B (Live Tracking Map) + Section D/G (Alerts & Live Activity Feed) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2">
          <LiveTrackingMap
            shipments={filteredForDashboard}
            selectedShipmentId={selectedMapShipmentId}
            onSelectShipment={onSelectMapShipment}
            onNavigateDetails={(id) => navigate(`/shipments/${id}`)}
            heightClass="h-[460px]"
          />
        </div>

        <div className="space-y-6">
          {/* Section D: Delayed & At-Risk Shipment Alerts */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-900">
                  Delayed & At-Risk Alerts ({delayedOrAtRisk.length})
                </h3>
              </div>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {delayedOrAtRisk.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  All active shipments are currently on schedule.
                </div>
              ) : (
                delayedOrAtRisk.map((s) => (
                  <div
                    key={s._id}
                    onClick={() => onSelectMapShipment(s.shipmentId)}
                    className="p-3.5 hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/shipments/${s.shipmentId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-mono text-xs font-bold text-navy-900 hover:underline"
                      >
                        {s.shipmentId}
                      </Link>
                      <DelayBadge
                        delayStatus={s.delayStatus}
                        delayMinutes={s.delayMinutes}
                      />
                    </div>
                    <p className="text-xs text-slate-700 font-medium mt-1">
                      {s.origin.city} → {s.destination.city} ({s.product.name})
                    </p>
                    {s.delayReason && (
                      <p className="text-[11px] text-rose-700 mt-0.5 line-clamp-1">
                        {s.delayReason}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Section G: Real-Time Activity Feed */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-navy-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-300" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Real-Time Activity Feed
                </h3>
              </div>
              <span className="text-[10px] font-mono text-sky-300">LIVE STREAM</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {notifications.slice(0, 8).map((n) => (
                <div key={n._id || n.notificationId} className="p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{n.title}</span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {new Date(n.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-0.5 leading-snug">{n.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Section C (Recent Activity), Section E (Upcoming Deliveries), Section F (Admin SLA Chart / Dispatcher Dispatch Queue) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {isAdmin ? (
          <div className="lg:col-span-1 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-navy-900">Executive SLA Performance</h3>
                <p className="text-xs text-slate-500">On-time vs delayed vs active schedule</p>
              </div>
              <span className="px-2 py-0.5 rounded bg-navy-900 text-white text-[10px] font-bold">
                ADMIN
              </span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats?.performanceSeries || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="onTime" name="On Time" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="active" name="Active" fill="#1d346b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="delayed" name="Delayed" fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-1 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-navy-900">Dispatch Status Breakdown</h3>
                <p className="text-xs text-slate-500">Live operational queue counts</p>
              </div>
              <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold">
                DISPATCHER
              </span>
            </div>
            <div className="space-y-2 pt-1">
              {(stats?.statusBreakdown || []).slice(0, 7).map((item) => (
                <div key={item.status} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 font-medium">{item.status}</span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 font-mono font-bold text-navy-900">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section E: Upcoming Deliveries */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-navy-700" />
              <h3 className="text-sm font-bold text-navy-900">Upcoming Deliveries</h3>
            </div>
            <Link
              to="/shipments"
              className="text-xs font-semibold text-navy-700 hover:underline inline-flex items-center gap-1"
            >
              All <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {upcomingDeliveries.map((s) => (
              <Link
                key={s._id}
                to={`/shipments/${s.shipmentId}`}
                className="flex items-center justify-between p-3.5 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-navy-900">
                      {s.shipmentId}
                    </span>
                    <StatusBadge status={s.currentStatus} />
                  </div>
                  <p className="text-xs text-slate-600 mt-1 truncate">
                    {s.destination.name} ({s.destination.city})
                  </p>
                </div>
                <div className="text-right shrink-0 ml-3">
                  <div className="text-xs font-bold text-navy-900">
                    {new Date(s.estimatedDelivery).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(s.estimatedDelivery).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Section C: Recent Shipment Activity */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-navy-900">Recent Shipment Milestones</h3>
            <span className="text-[11px] text-slate-500">Latest Status Events</span>
          </div>
          <div className="divide-y divide-slate-100">
            {recentActivity.map((ev) => (
              <Link
                key={ev.id}
                to={`/shipments/${ev.shipmentId}`}
                className="block p-3.5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-navy-900">
                    {ev.shipmentId}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-800 mt-0.5">{ev.status}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {ev.location} • by {ev.updatedBy}
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Live Shipment Management Table */}
      <ShipmentTable
        shipments={filteredForDashboard}
        loading={loading}
        onTrackOnMap={(id) => {
          onSelectMapShipment(id);
          window.scrollTo({ top: 180, behavior: 'smooth' });
        }}
        onOpenUpdateStatus={onOpenUpdateStatus}
        onOpenCreate={onOpenCreate}
      />
    </div>
  );
};
