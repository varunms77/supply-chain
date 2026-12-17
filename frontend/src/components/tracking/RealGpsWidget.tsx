import React, { useEffect, useRef, useState } from 'react';
import { LocateFixed, Radio, Square, AlertCircle } from 'lucide-react';
import { Shipment } from '../../types/shipment';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

interface RealGpsWidgetProps {
  shipment: Shipment;
  onUpdated: (shipment: Shipment) => void;
}

export const RealGpsWidget: React.FC<RealGpsWidgetProps> = ({ shipment, onUpdated }) => {
  const { pushToast } = useToast();
  const [sharing, setSharing] = useState(false);
  const [lastCoords, setLastCoords] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    speed?: number;
  } | null>(null);
  const [error, setError] = useState('');
  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);

  const isTerminal =
    shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled';

  const stopSharing = () => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setSharing(false);
  };

  useEffect(() => {
    if (isTerminal && sharing) {
      stopSharing();
      pushToast({
        type: 'info',
        title: 'Real GPS Tracking Stopped',
        message: `Delivery ${shipment.currentStatus.toLowerCase()} — device location sharing ended.`,
      });
    }
  }, [isTerminal, sharing, shipment.currentStatus, pushToast]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const startSharing = () => {
    setError('');
    if (!('geolocation' in navigator)) {
      setError('Browser geolocation is not supported in this browser.');
      return;
    }
    if (isTerminal) {
      setError(`Cannot share live GPS for a ${shipment.currentStatus} shipment.`);
      return;
    }

    setSharing(true);
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        // Throttle backend updates to every 3 seconds
        if (now - lastSentAtRef.current < 3000) return;
        lastSentAtRef.current = now;

        const payload = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : undefined,
          speed:
            pos.coords.speed !== null && pos.coords.speed >= 0
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : undefined,
          heading:
            pos.coords.heading !== null && !Number.isNaN(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : undefined,
          source: 'real_gps' as const,
        };

        setLastCoords(payload);
        try {
          const res = await api.updateLocation(shipment._id, payload);
          onUpdated(res.shipment);
        } catch (err: any) {
          setError(err.message || 'Failed to transmit GPS coordinates');
          stopSharing();
        }
      },
      (geoErr) => {
        const msg =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission denied by browser. Please allow geolocation access.'
            : geoErr.message || 'Unable to acquire device GPS position.';
        setError(msg);
        stopSharing();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );

    watchIdRef.current = id;
    pushToast({
      type: 'success',
      title: 'Mode A — Live Driver GPS Active',
      message: 'Transmitting real browser geolocation coordinates to Control Tower.',
    });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <LocateFixed className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-navy-900">
              Mode A — Real Device GPS Sharing
            </h4>
            <p className="text-[11px] text-slate-500">
              Uses browser Geolocation API (actual device coordinates)
            </p>
          </div>
        </div>

        {!sharing ? (
          <button
            onClick={startSharing}
            disabled={isTerminal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 transition-colors"
          >
            <Radio className="w-3.5 h-3.5" />
            Share Live GPS
          </button>
        ) : (
          <button
            onClick={stopSharing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
          >
            <Square className="w-3.5 h-3.5" />
            Stop Sharing
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {sharing && lastCoords && (
        <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs font-mono text-emerald-900 flex flex-wrap gap-4">
          <span>Lat: {lastCoords.lat}</span>
          <span>Lng: {lastCoords.lng}</span>
          {lastCoords.accuracy && <span>±{lastCoords.accuracy}m</span>}
          {lastCoords.speed !== undefined && <span>{lastCoords.speed} km/h</span>}
        </div>
      )}
    </div>
  );
};
