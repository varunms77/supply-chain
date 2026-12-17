import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  FileText,
  Search,
  Package,
  MapPin,
  Clock,
  CheckCircle2,
  ArrowLeft,
  Wifi,
  AlertCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { PublicShipment, STANDARD_STATUSES } from '../types/shipment';
import { useSocket } from '../context/SocketContext';
import { DelayBadge, StatusBadge, TrackingModeBadge } from '../components/ui/StatusBadge';
import { LiveTrackingMap } from '../components/map/LiveTrackingMap';

export const PublicTrackingPage: React.FC = () => {
  const { trackingNumber: routeTracking } = useParams<{ trackingNumber?: string }>();
  const navigate = useNavigate();
  const { connectionStatus, joinTrackingRoom, leaveTrackingRoom, subscribe } = useSocket();

  const [inputValue, setInputValue] = useState(routeTracking || 'DM-2026-0001');
  const [shipment, setShipment] = useState<PublicShipment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const lookup = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getPublicTracking(clean);
      setShipment(res.shipment);
    } catch (err: any) {
      setShipment(null);
      setError(err.message || 'Tracking number not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (routeTracking) {
      setInputValue(routeTracking);
      lookup(routeTracking);
    }
  }, [routeTracking]);

  useEffect(() => {
    if (!shipment?.trackingNumber) return;
    const tn = shipment.trackingNumber;
    joinTrackingRoom(tn);

    const handlePublicUpdate = (payload: any) => {
      if (payload?.shipment?.trackingNumber === tn) {
        setShipment(payload.shipment);
      }
    };

    const unsubs = [
      subscribe('shipment:statusUpdated', handlePublicUpdate),
      subscribe('shipment:locationUpdated', handlePublicUpdate),
      subscribe('shipment:etaUpdated', handlePublicUpdate),
      subscribe('shipment:delayed', handlePublicUpdate),
      subscribe('shipment:delivered', handlePublicUpdate),
    ];

    return () => {
      leaveTrackingRoom(tn);
      unsubs.forEach((u) => u());
    };
  }, [shipment?.trackingNumber, joinTrackingRoom, leaveTrackingRoom, subscribe]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputValue.trim().toUpperCase();
    if (!clean) return;
    navigate(`/track/${clean}`);
    lookup(clean);
  };

  const currentStageIdx = shipment
    ? STANDARD_STATUSES.indexOf(
        shipment.currentStatus as (typeof STANDARD_STATUSES)[number]
      )
    : -1;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Public Navy Header */}
      <header className="bg-navy-900 text-white border-b border-navy-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white text-navy-900 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight">PaperFlow AI</div>
              <div className="text-[11px] text-navy-300">
                Dunder Mifflin Customer Shipment Tracking
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-navy-800 text-xs text-sky-300 font-medium">
              <Wifi className="w-3.5 h-3.5" />
              {connectionStatus === 'connected' ? 'Live Updates Active' : connectionStatus}
            </span>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-xs font-semibold text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Control Tower
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Search Box */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h1 className="text-lg font-extrabold text-navy-900">
            Track Your Paper Shipment
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Enter your Dunder Mifflin tracking number to view real-time transit milestones and ETA.
          </p>

          <form onSubmit={handleSearchSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="e.g. DM-2026-0001"
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-navy-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-bold hover:bg-navy-800 transition-colors"
            >
              {loading ? 'Searching...' : 'Track Shipment'}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Sample tracking numbers:</span>
            {['DM-2026-0001', 'DM-2026-0002', 'DM-2026-0008'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setInputValue(sample);
                  navigate(`/track/${sample}`);
                }}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-navy-50 font-mono text-navy-800 font-semibold"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-sm text-rose-800">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {shipment && (
          <div className="space-y-6">
            {/* Summary Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-500 font-medium">Tracking Number</div>
                  <div className="text-2xl font-extrabold text-navy-900 font-mono">
                    {shipment.trackingNumber}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 font-semibold mb-1">
                    <Package className="w-3.5 h-3.5" /> Product
                  </div>
                  <div className="font-bold text-slate-900">{shipment.product.name}</div>
                  <div className="text-slate-600">
                    {shipment.quantity} {shipment.unit} • {shipment.product.paperType}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 font-semibold mb-1">
                    <MapPin className="w-3.5 h-3.5" /> Origin
                  </div>
                  <div className="font-bold text-slate-900">{shipment.origin.name}</div>
                  <div className="text-slate-600">
                    {shipment.origin.city}, {shipment.origin.state}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 font-semibold mb-1">
                    <MapPin className="w-3.5 h-3.5" /> Destination
                  </div>
                  <div className="font-bold text-slate-900">{shipment.destination.name}</div>
                  <div className="text-slate-600">
                    {shipment.destination.city}, {shipment.destination.state}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 font-semibold mb-1">
                    <Clock className="w-3.5 h-3.5" /> Delivery Window
                  </div>
                  <div className="font-bold text-navy-900">
                    {shipment.actualDelivery
                      ? `Delivered: ${new Date(shipment.actualDelivery).toLocaleString()}`
                      : `ETA: ${new Date(shipment.estimatedDelivery).toLocaleString()}`}
                  </div>
                  <div className="text-slate-500">
                    Scheduled: {new Date(shipment.expectedDelivery).toLocaleDateString()}
                  </div>
                </div>
              </div>

              {/* Clean Progress Bar */}
              <div className="pt-2 overflow-x-auto">
                <div className="flex items-center justify-between min-w-[680px] gap-1">
                  {STANDARD_STATUSES.map((stage, idx) => {
                    const reached =
                      currentStageIdx >= idx ||
                      (shipment.currentStatus === 'Delivered' &&
                        idx === STANDARD_STATUSES.length - 1);
                    return (
                      <div key={stage} className="flex-1 flex flex-col items-center">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                            reached
                              ? 'bg-navy-900 text-white'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {reached ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                        </div>
                        <span className="mt-1.5 text-[10px] font-semibold text-center text-slate-600">
                          {stage}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Map + Public Timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <LiveTrackingMap
                  shipments={[shipment]}
                  selectedShipmentId={shipment.shipmentId}
                  singleMode
                  showControls={false}
                  heightClass="h-[360px]"
                />
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-sm font-bold text-navy-900 mb-4">Shipment Timeline</h3>
                <div className="space-y-3.5 max-h-[340px] overflow-y-auto">
                  {[...shipment.statusHistory].reverse().map((ev, i) => (
                    <div key={`${ev.timestamp}-${i}`} className="flex gap-3">
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                          i === 0 ? 'bg-navy-900' : 'bg-slate-300'
                        }`}
                      />
                      <div className="flex-1 pb-2.5 border-b border-slate-100 last:border-none">
                        <div className="text-xs font-bold text-navy-900">{ev.status}</div>
                        <div className="text-[11px] text-slate-600">{ev.location}</div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {new Date(ev.timestamp).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
