import React, { useEffect, useState } from 'react';
import {
  X,
  Play,
  Pause,
  Square,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  RotateCcw,
  Sliders,
  Loader2,
} from 'lucide-react';
import { Shipment, ShipmentStatus, VALID_STATUS_TRANSITIONS } from '../../types/shipment';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, TrackingModeBadge } from '../ui/StatusBadge';
import { useAuth } from '../../context/AuthContext';

interface DemoControlPanelProps {
  open: boolean;
  onClose: () => void;
  shipments: Shipment[];
  selectedShipmentId?: string | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onRefreshAll: () => void;
}

export const DemoControlPanel: React.FC<DemoControlPanelProps> = ({
  open,
  onClose,
  shipments,
  selectedShipmentId,
  onSelectShipment,
  onShipmentUpdated,
  onRefreshAll,
}) => {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [intervalMs, setIntervalMs] = useState(2000);
  const [atRiskThreshold, setAtRiskThreshold] = useState(30);
  const [delayThreshold, setDelayThreshold] = useState(0);

  const selected =
    shipments.find((s) => s.shipmentId === selectedShipmentId || s._id === selectedShipmentId) ||
    shipments[0];

  useEffect(() => {
    if (!open) return;
    api
      .getDelayConfig()
      .then((cfg) => {
        setAtRiskThreshold(cfg.atRiskThresholdMinutes);
        setDelayThreshold(cfg.delayThresholdMinutes);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const runAction = async (fn: () => Promise<Shipment>, title: string) => {
    setBusy(true);
    try {
      const updated = await fn();
      onShipmentUpdated(updated);
      pushToast({ type: 'info', title, message: `${updated.shipmentId} updated in real time.` });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Action Failed', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveThresholds = async () => {
    setBusy(true);
    try {
      await api.updateDelayConfig({
        atRiskThresholdMinutes: Number(atRiskThreshold),
        delayThresholdMinutes: Number(delayThreshold),
      });
      pushToast({
        type: 'success',
        title: 'Delay Thresholds Saved',
        message: `At-Risk buffer: ${atRiskThreshold}m • Delay tolerance: ${delayThreshold}m`,
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Update Failed', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setBusy(true);
    try {
      await api.resetDemoData();
      onRefreshAll();
      pushToast({
        type: 'success',
        title: 'Demo Dataset Reset',
        message: 'Restored all 16 Dunder Mifflin shipments & notifications.',
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reset Failed', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const simActive = Boolean(selected?.simulationState?.active);
  const simPaused = Boolean(selected?.simulationState?.paused);
  const validNext = selected ? VALID_STATUS_TRANSITIONS[selected.currentStatus] || [] : [];

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col">
      <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-5 h-5 text-amber-300" />
          <div>
            <h2 className="text-sm font-bold">Hackathon Demo Control Panel</h2>
            <p className="text-[11px] text-navy-200">
              Mode B Simulated GPS & Real-Time Scenario Trigger
            </p>
          </div>
        </div>
        <button onClick={onClose} className="text-navy-200 hover:text-white">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>DEMO / SIMULATED GPS NOTICE:</strong> Actions below run the backend
          route simulation engine and emit real Socket.IO events & MongoDB writes.
          Simulated coordinates are explicitly tagged <code className="font-mono">DEMO / SIMULATED</code>.
        </div>

        {/* Shipment Selector */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Select Target Shipment
          </label>
          <select
            value={selected?.shipmentId || ''}
            onChange={(e) => onSelectShipment(e.target.value)}
            className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-navy-500 focus:outline-none"
          >
            {shipments.map((s) => (
              <option key={s._id} value={s.shipmentId}>
                {s.shipmentId} ({s.trackingNumber}) — {s.origin.city} → {s.destination.city} [
                {s.currentStatus}]
              </option>
            ))}
          </select>
        </div>

        {selected && (
          <>
            {/* Selected Shipment Snapshot */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-navy-900">
                  {selected.shipmentId}
                </span>
                <TrackingModeBadge
                  mode={selected.trackingMode}
                  paused={selected.simulationState?.paused}
                />
              </div>
              <div className="flex items-center justify-between">
                <StatusBadge status={selected.currentStatus} />
                <span className="text-xs font-mono text-slate-600">
                  Progress: {selected.simulationState?.progressPercent ?? 0}%
                </span>
              </div>
              <div className="text-xs text-slate-600">
                {selected.product.name} ({selected.quantity} {selected.unit})
              </div>
            </div>

            {/* Simulated GPS Controls */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700">
                Simulated GPS Engine (Mode B)
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Speed Multiplier
                  </label>
                  <select
                    value={speedMultiplier}
                    onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value={1}>1x (Normal)</option>
                    <option value={2}>2x (Fast)</option>
                    <option value={4}>4x (Rapid Demo)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tick Interval
                  </label>
                  <select
                    value={intervalMs}
                    onChange={(e) => setIntervalMs(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value={1000}>1.0 sec</option>
                    <option value={2000}>2.0 sec</option>
                    <option value={3000}>3.0 sec</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {!simActive ? (
                  <button
                    disabled={
                      busy ||
                      selected.currentStatus === 'Delivered' ||
                      selected.currentStatus === 'Cancelled'
                    }
                    onClick={() =>
                      runAction(
                        async () =>
                          (
                            await api.startSimulation(selected._id, {
                              intervalMs,
                              speedMultiplier,
                            })
                          ).shipment,
                        'Simulation Started'
                      )
                    }
                    className="col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800 disabled:opacity-40"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                    Start Simulated GPS Tracking
                  </button>
                ) : (
                  <>
                    {!simPaused ? (
                      <button
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            async () => (await api.pauseSimulation(selected._id)).shipment,
                            'Simulation Paused'
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
                      >
                        <Pause className="w-4 h-4" />
                        Pause Tracking
                      </button>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            async () => (await api.resumeSimulation(selected._id)).shipment,
                            'Simulation Resumed'
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        <Play className="w-4 h-4" />
                        Resume Tracking
                      </button>
                    )}

                    <button
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          async () => (await api.stopSimulation(selected._id)).shipment,
                          'Simulation Stopped'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900"
                    >
                      <Square className="w-4 h-4" />
                      Stop Tracking
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Quick Scenario Triggers */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700">
                Quick Scenario Triggers
              </h3>
              <div className="grid grid-cols-1 gap-2">
                <button
                  disabled={
                    busy ||
                    selected.currentStatus === 'Delivered' ||
                    selected.currentStatus === 'Cancelled'
                  }
                  onClick={() =>
                    runAction(
                      async () =>
                        (
                          await api.triggerDemoDelay(selected._id, {
                            delayMinutes: 85,
                            reason: 'Severe I-80 bottleneck & Paper Mill dock delay (Demo)',
                          })
                        ).shipment,
                      'Delay Alert Triggered'
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold hover:bg-rose-100 disabled:opacity-40"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Trigger Delay (+85 min & Emit Alert)
                </button>

                <button
                  disabled={busy || !validNext.includes('Arrived at Checkpoint')}
                  onClick={() =>
                    runAction(
                      async () =>
                        (
                          await api.updateStatus(selected._id, {
                            status: 'Arrived at Checkpoint',
                            location:
                              selected.route?.checkpoints?.find((c) => !c.reached)?.name ||
                              'Interstate Transit Checkpoint',
                            notes: 'Simulated checkpoint arrival scan',
                          })
                        ).shipment,
                      'Checkpoint Reached'
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold hover:bg-sky-100 disabled:opacity-40"
                >
                  <MapPin className="w-4 h-4" />
                  Simulate Arrival at Checkpoint
                </button>

                <button
                  disabled={busy || !validNext.includes('Delivered')}
                  onClick={() =>
                    runAction(
                      async () =>
                        (
                          await api.updateStatus(selected._id, {
                            status: 'Delivered',
                            location: `${selected.destination.name}, ${selected.destination.city}`,
                            notes: 'Delivery completed via Demo Control Panel',
                          })
                        ).shipment,
                      'Delivery Completed'
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-40"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Complete Delivery (Record Actual Time)
                </button>
              </div>

              {/* Direct Valid Status Transition */}
              {validNext.length > 0 && (
                <div className="pt-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Transition to Valid Next Status
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {validNext.map((st: ShipmentStatus) => (
                      <button
                        key={st}
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            async () =>
                              (
                                await api.updateStatus(selected._id, {
                                  status: st,
                                  notes: `Status changed to ${st} from Demo Control Panel`,
                                })
                              ).shipment,
                            `Moved to ${st}`
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white hover:bg-navy-50 hover:border-navy-300 text-navy-900"
                      >
                        → {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Configurable Delay Alert Thresholds (Admin editable, Dispatcher read-only) */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700">
              Delay Detection Thresholds
            </h3>
            {user?.role !== 'admin' && (
              <span className="text-[10px] font-semibold text-slate-500 uppercase">
                Admin Only
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                At-Risk Buffer (min)
              </label>
              <input
                type="number"
                min={0}
                disabled={user?.role !== 'admin'}
                value={atRiskThreshold}
                onChange={(e) => setAtRiskThreshold(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Delay Tolerance (min)
              </label>
              <input
                type="number"
                min={0}
                disabled={user?.role !== 'admin'}
                value={delayThreshold}
                onChange={(e) => setDelayThreshold(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100"
              />
            </div>
          </div>
          {user?.role === 'admin' && (
            <button
              disabled={busy}
              onClick={handleSaveThresholds}
              className="w-full py-2 rounded-lg border border-navy-200 bg-navy-50 text-navy-900 text-xs font-semibold hover:bg-navy-100"
            >
              Update Detection Thresholds
            </button>
          )}
        </div>

        {user?.role === 'admin' && (
          <div className="pt-3 border-t border-slate-200">
            <button
              disabled={busy}
              onClick={handleResetDemo}
              className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset 16 Dunder Mifflin Seed Shipments
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
