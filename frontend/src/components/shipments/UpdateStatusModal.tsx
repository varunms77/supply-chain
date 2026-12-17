import React, { useState } from 'react';
import { X, ShieldAlert, Loader2 } from 'lucide-react';
import {
  ALL_SHIPMENT_STATUSES,
  Shipment,
  ShipmentStatus,
  VALID_STATUS_TRANSITIONS,
} from '../../types/shipment';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../ui/StatusBadge';

interface UpdateStatusModalProps {
  shipment: Shipment | null;
  onClose: () => void;
  onUpdated: (shipment: Shipment) => void;
}

export const UpdateStatusModal: React.FC<UpdateStatusModalProps> = ({
  shipment,
  onClose,
  onUpdated,
}) => {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [nextStatus, setNextStatus] = useState<ShipmentStatus | ''>('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [isCorrection, setIsCorrection] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!shipment) return null;

  const isTerminal =
    shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled';
  const validNext = VALID_STATUS_TRANSITIONS[shipment.currentStatus] || [];
  const driverAllowed: ShipmentStatus[] = [
    'In Transit',
    'Arrived at Checkpoint',
    'Out for Delivery',
    'Delivered',
    'Failed Delivery',
    'Delayed',
  ];
  const roleFilteredNext =
    user?.role === 'driver'
      ? validNext.filter((s) => driverAllowed.includes(s))
      : validNext;
  const candidateStatuses: ShipmentStatus[] =
    isCorrection && user?.role === 'admin'
      ? ALL_SHIPMENT_STATUSES.filter((s) => s !== shipment.currentStatus)
      : roleFilteredNext;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextStatus) {
      setError('Please select a target status.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const res = await api.updateStatus(shipment._id, {
        status: nextStatus,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        isCorrection,
        correctionReason: isCorrection ? correctionReason.trim() : undefined,
      });
      pushToast({
        type: 'success',
        title: `${shipment.shipmentId} → ${nextStatus}`,
        message: 'Status updated in MongoDB and broadcasted via Socket.IO.',
      });
      onUpdated(res.shipment);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Status update rejected');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">Update Shipment Status</h3>
            <p className="text-xs text-navy-200 font-mono">
              {shipment.shipmentId} • {shipment.trackingNumber}
            </p>
          </div>
          <button onClick={onClose} className="text-navy-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-xs font-semibold text-slate-600">Current Status</span>
            <StatusBadge status={shipment.currentStatus} />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {error}
            </div>
          )}

          {isTerminal && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Terminal State Protection Active
              </div>
              <p className="text-xs text-amber-800">
                Shipments marked "{shipment.currentStatus}" cannot move back into earlier
                stages without an authorized Admin Correction workflow.
              </p>
              {user?.role === 'admin' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCorrection}
                    onChange={(e) => {
                      setIsCorrection(e.target.checked);
                      setNextStatus('');
                    }}
                    className="rounded border-amber-400"
                  />
                  Authorize Admin Correction Override
                </label>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Status *
            </label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as ShipmentStatus)}
              disabled={candidateStatuses.length === 0}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none disabled:bg-slate-100"
            >
              <option value="">
                {candidateStatuses.length === 0
                  ? 'No transitions available'
                  : 'Select valid next status...'}
              </option>
              {candidateStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {isCorrection && (
            <div>
              <label className="block text-xs font-semibold text-amber-900 mb-1">
                Admin Correction Audit Reason *
              </label>
              <input
                required
                minLength={5}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Explain why terminal status is being corrected..."
                className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Checkpoint / Location
            </label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={shipment.currentLocation?.label || 'e.g. I-80 Weigh Station, NJ'}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Operational Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional dispatch, customs, or delivery notes..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || candidateStatuses.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Status Update
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
