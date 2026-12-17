import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ExternalLink,
  MapPin,
  Truck,
  User,
  Building2,
  Package,
  Clock,
  CheckCircle2,
  Play,
  Pause,
  Square,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { Shipment, STANDARD_STATUSES } from '../types/shipment';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DelayBadge, StatusBadge, TrackingModeBadge } from '../components/ui/StatusBadge';
import { LiveTrackingMap } from '../components/map/LiveTrackingMap';
import { RealGpsWidget } from '../components/tracking/RealGpsWidget';
import { SkeletonBlock } from '../components/ui/Skeleton';

interface ShipmentDetailsPageProps {
  onOpenUpdateStatus: (shipment: Shipment) => void;
}

export const ShipmentDetailsPage: React.FC<ShipmentDetailsPageProps> = ({
  onOpenUpdateStatus,
}) => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const { joinShipmentRoom, leaveShipmentRoom, subscribe } = useSocket();

  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadShipment = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getShipment(id);
      setShipment(res.shipment);
    } catch (err: any) {
      setError(err.message || 'Failed to load shipment details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadShipment();
  }, [loadShipment]);

  useEffect(() => {
    if (!id) return;
    joinShipmentRoom(id);

    const handleLive = (payload: any) => {
      if (
        payload?.shipment &&
        (payload.shipment.shipmentId === id || payload.shipment._id === id)
      ) {
        setShipment(payload.shipment);
      }
    };

    const unsubs = [
      subscribe('shipment:statusUpdated', handleLive),
      subscribe('shipment:locationUpdated', handleLive),
      subscribe('shipment:etaUpdated', handleLive),
      subscribe('shipment:delayed', handleLive),
      subscribe('shipment:delivered', handleLive),
      subscribe('simulation:stateChanged', handleLive),
    ];

    return () => {
      leaveShipmentRoom(id);
      unsubs.forEach((u) => u());
    };
  }, [id, joinShipmentRoom, leaveShipmentRoom, subscribe]);

  const handleSimAction = async (action: 'start' | 'pause' | 'resume' | 'stop') => {
    if (!shipment) return;
    setBusy(true);
    try {
      const res =
        action === 'start'
          ? await api.startSimulation(shipment._id, { intervalMs: 2000, speedMultiplier: 1 })
          : action === 'pause'
          ? await api.pauseSimulation(shipment._id)
          : action === 'resume'
          ? await api.resumeSimulation(shipment._id)
          : await api.stopSimulation(shipment._id);
      setShipment(res.shipment);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Simulation Error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-20 w-full" />
        <SkeletonBlock className="h-96 w-full" />
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-navy-900">Shipment Not Found</h2>
        <p className="text-xs text-slate-600">{error}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Control Tower
        </Link>
      </div>
    );
  }

  const currentStageIdx = STANDARD_STATUSES.indexOf(
    shipment.currentStatus as (typeof STANDARD_STATUSES)[number]
  );
  const canManage = user?.role === 'admin' || user?.role === 'dispatcher';
  const isTerminal =
    shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Link to="/shipments" className="hover:text-navy-900 inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Shipments
            </Link>
            <span>/</span>
            <span className="font-mono font-semibold text-navy-900">{shipment.shipmentId}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-extrabold text-navy-900 font-mono">
              {shipment.shipmentId}
            </h2>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
              Tracking: {shipment.trackingNumber}
            </span>
            <StatusBadge status={shipment.currentStatus} size="md" />
            <DelayBadge
              delayStatus={shipment.delayStatus}
              delayMinutes={shipment.delayMinutes}
            />
            <TrackingModeBadge
              mode={shipment.trackingMode}
              paused={shipment.simulationState?.paused}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/track/${shipment.trackingNumber}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Customer Public View
          </Link>

          <button
            onClick={() => onOpenUpdateStatus(shipment)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Update Status
          </button>

          {canManage && !isTerminal && (
            <>
              {!shipment.simulationState?.active ? (
                <button
                  disabled={busy}
                  onClick={() => handleSimAction('start')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start Demo GPS
                </button>
              ) : shipment.simulationState.paused ? (
                <button
                  disabled={busy}
                  onClick={() => handleSimAction('resume')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  Resume Demo
                </button>
              ) : (
                <>
                  <button
                    disabled={busy}
                    onClick={() => handleSimAction('pause')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-white text-xs font-semibold"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => handleSimAction('stop')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Visual Progress Stepper */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
          Shipment Lifecycle Progress
        </h3>
        <div className="flex items-center justify-between min-w-[780px] gap-2">
          {STANDARD_STATUSES.map((stage, idx) => {
            const reached =
              currentStageIdx >= idx ||
              (shipment.currentStatus === 'Delivered' && idx === STANDARD_STATUSES.length - 1);
            const isCurrent = shipment.currentStatus === stage;
            return (
              <div key={stage} className="flex-1 flex flex-col items-center relative">
                {idx > 0 && (
                  <div
                    className={`absolute top-3.5 right-1/2 w-full h-0.5 -z-0 ${
                      reached ? 'bg-navy-800' : 'bg-slate-200'
                    }`}
                  />
                )}
                <div
                  className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
                    isCurrent
                      ? 'bg-navy-900 text-white border-navy-900 ring-4 ring-navy-100'
                      : reached
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-400 border-slate-300'
                  }`}
                >
                  {reached && !isCurrent ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                </div>
                <span
                  className={`mt-2 text-[11px] text-center font-semibold leading-tight ${
                    isCurrent
                      ? 'text-navy-900'
                      : reached
                      ? 'text-slate-700'
                      : 'text-slate-400'
                  }`}
                >
                  {stage}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mode A Real GPS Widget (Drivers on assigned loads & Admins) */}
      {(user?.role === 'driver' || user?.role === 'admin') && (
        <RealGpsWidget shipment={shipment} onUpdated={setShipment} />
      )}

      {/* Metadata Cards + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-700">
              <Package className="w-4 h-4" /> {user?.role === 'driver' ? 'Cargo Details' : 'Cargo & Supplier'}
            </div>
            <div className="text-sm font-bold text-slate-900">{shipment.product.name}</div>
            <div className="text-xs text-slate-600 space-y-1">
              <div>
                <strong>Category:</strong> {shipment.product.category} ({shipment.product.paperType})
              </div>
              <div>
                <strong>Quantity:</strong> {shipment.quantity} {shipment.unit}
              </div>
              <div>
                <strong>Order Ref:</strong>{' '}
                <span className="font-mono">{shipment.orderReference}</span>
              </div>
              {user?.role !== 'driver' && shipment.supplier && (
                <>
                  <div>
                    <strong>Supplier:</strong> {shipment.supplier.name}
                  </div>
                  <div>
                    <strong>Contact:</strong> {shipment.supplier.contactName} ({shipment.supplier.phone})
                  </div>
                  {user?.role === 'admin' && shipment.supplier.email && (
                    <div>
                      <strong>Vendor Email:</strong> {shipment.supplier.email}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-700">
              <Building2 className="w-4 h-4" /> Route Endpoints
            </div>
            <div className="text-xs space-y-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Origin Warehouse</div>
                <div className="font-semibold text-slate-900">{shipment.origin.name}</div>
                <div className="text-slate-600">{shipment.origin.address}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Destination</div>
                <div className="font-semibold text-slate-900">{shipment.destination.name}</div>
                <div className="text-slate-600">{shipment.destination.address}</div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-700">
              <Truck className="w-4 h-4" /> Fleet & Schedule
            </div>
            <div className="text-xs text-slate-600 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <strong>Driver:</strong> {shipment.driver.name} ({shipment.driver.phone})
              </div>
              {user?.role === 'admin' && shipment.driver.licenseNumber && (
                <div>
                  <strong>CDL License:</strong>{' '}
                  <span className="font-mono">{shipment.driver.licenseNumber}</span>
                </div>
              )}
              <div>
                <strong>Vehicle:</strong> {shipment.vehicle.registration} ({shipment.vehicle.vehicleType})
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <strong>Expected:</strong> {new Date(shipment.expectedDelivery).toLocaleString()}
              </div>
              <div>
                <strong>Current ETA:</strong>{' '}
                <span className="font-semibold text-navy-900">
                  {new Date(shipment.estimatedDelivery).toLocaleString()}
                </span>
              </div>
              {shipment.actualDelivery && (
                <div className="text-emerald-700 font-semibold">
                  <strong>Actual Delivery:</strong>{' '}
                  {new Date(shipment.actualDelivery).toLocaleString()}
                </div>
              )}
              <div className="pt-1 border-t border-slate-100">
                <strong>Last Known Location:</strong>{' '}
                <span>{shipment.currentLocation.label}</span>
                <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                  {shipment.currentLocation.lat.toFixed(5)}, {shipment.currentLocation.lng.toFixed(5)}
                  {shipment.currentLocation.speed
                    ? ` • ${shipment.currentLocation.speed} km/h`
                    : ''}
                </div>
              </div>
            </div>
          </div>

          {user?.role !== 'driver' && shipment.internalNotes && (
            <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-4 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                Internal Operational Notes
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">{shipment.internalNotes}</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 space-y-6">
          <LiveTrackingMap
            shipments={[shipment]}
            selectedShipmentId={shipment.shipmentId}
            singleMode
            heightClass="h-[420px]"
          />

          {/* Chronological Status History */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-navy-900 mb-4">
              Complete Shipment Status History ({shipment.statusHistory.length} events)
            </h3>
            <div className="space-y-4">
              {[...shipment.statusHistory].reverse().map((ev, i) => (
                <div key={`${ev.timestamp}-${i}`} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-3 h-3 rounded-full mt-1 ${
                        i === 0 ? 'bg-navy-900 ring-4 ring-navy-100' : 'bg-slate-300'
                      }`}
                    />
                    {i < shipment.statusHistory.length - 1 && (
                      <div className="w-0.5 flex-1 bg-slate-200 mt-1" />
                    )}
                  </div>
                  <div className="flex-1 pb-3 border-b border-slate-100 last:border-none">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={ev.status} />
                        {ev.isCorrection && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                            ADMIN CORRECTION
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-slate-500">
                        {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-700 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium">{ev.location}</span>
                      <span className="text-slate-400">• Updated by {ev.updatedBy}</span>
                    </div>
                    {ev.notes && <p className="mt-1 text-xs text-slate-500">{ev.notes}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Location Telemetry History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-navy-900">
                Recent GPS Location History
              </h3>
              <span className="text-xs text-slate-500">
                Latest {Math.min(10, shipment.locationHistory.length)} pings
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-3">Coordinates</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3">Speed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...shipment.locationHistory]
                    .reverse()
                    .slice(0, 10)
                    .map((loc, idx) => (
                      <tr key={`${loc.timestamp}-${idx}`}>
                        <td className="py-2 px-4 font-mono text-slate-600">
                          {new Date(loc.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-navy-900">
                          {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              loc.source === 'real_gps'
                                ? 'bg-emerald-100 text-emerald-800'
                                : loc.source === 'simulated'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {loc.source === 'simulated'
                              ? 'DEMO / SIMULATED'
                              : loc.source === 'real_gps'
                              ? 'REAL GPS'
                              : loc.source}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-600">
                          {loc.speed !== undefined ? `${loc.speed} km/h` : '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
