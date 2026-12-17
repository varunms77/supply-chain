import React from 'react';
import { DelayStatus, ShipmentStatus, TrackingMode } from '../../types/shipment';

const STATUS_STYLES: Record<ShipmentStatus, string> = {
  'Order Created': 'bg-slate-100 text-slate-700 border-slate-200',
  Confirmed: 'bg-sky-50 text-sky-700 border-sky-200',
  Packed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Ready for Dispatch': 'bg-violet-50 text-violet-700 border-violet-200',
  Dispatched: 'bg-blue-50 text-blue-700 border-blue-200',
  'In Transit': 'bg-navy-50 text-navy-700 border-navy-200',
  'Arrived at Checkpoint': 'bg-cyan-50 text-cyan-700 border-cyan-200',
  'Out for Delivery': 'bg-teal-50 text-teal-700 border-teal-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Delayed: 'bg-rose-50 text-rose-700 border-rose-200',
  'On Hold': 'bg-amber-50 text-amber-800 border-amber-200',
  'Failed Delivery': 'bg-red-100 text-red-800 border-red-300',
  Cancelled: 'bg-slate-200 text-slate-600 border-slate-300',
};

export const StatusBadge: React.FC<{ status: ShipmentStatus; size?: 'sm' | 'md' }> = ({
  status,
  size = 'sm',
}) => {
  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-full border whitespace-nowrap ${padding} ${
        STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === 'Delayed' || status === 'Failed Delivery'
            ? 'bg-rose-500 animate-pulse'
            : status === 'Delivered'
            ? 'bg-emerald-500'
            : status === 'In Transit' || status === 'Out for Delivery'
            ? 'bg-navy-600 animate-pulse'
            : 'bg-current opacity-60'
        }`}
      />
      {status}
    </span>
  );
};

export const DelayBadge: React.FC<{
  delayStatus: DelayStatus;
  delayMinutes?: number;
}> = ({ delayStatus, delayMinutes = 0 }) => {
  const styles: Record<DelayStatus, string> = {
    'On Time': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'At Risk': 'bg-amber-50 text-amber-800 border-amber-200',
    Delayed: 'bg-rose-50 text-rose-700 border-rose-200',
    Delivered: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${styles[delayStatus]}`}
    >
      {delayStatus}
      {delayStatus === 'Delayed' && delayMinutes > 0 ? ` (+${delayMinutes}m)` : ''}
    </span>
  );
};

export const TrackingModeBadge: React.FC<{
  mode: TrackingMode;
  paused?: boolean;
}> = ({ mode, paused }) => {
  if (mode === 'real_gps') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold tracking-wide uppercase">
        <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
        LIVE REAL GPS
      </span>
    );
  }
  if (mode === 'simulated') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold tracking-wide uppercase">
        <span
          className={`w-1.5 h-1.5 rounded-full bg-amber-600 ${paused ? '' : 'animate-pulse'}`}
        />
        {paused ? 'DEMO / SIMULATED (PAUSED)' : 'DEMO / SIMULATED'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-semibold uppercase">
      STATIC / CHECKPOINT
    </span>
  );
};
