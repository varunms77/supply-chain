import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Search,
  Layers,
  Navigation,
  Filter,
} from 'lucide-react';
import { ALL_SHIPMENT_STATUSES, PublicShipment, Shipment } from '../../types/shipment';

type MapShipment = Shipment | PublicShipment;

interface LiveTrackingMapProps {
  shipments: MapShipment[];
  selectedShipmentId?: string | null;
  onSelectShipment?: (shipmentId: string) => void;
  onNavigateDetails?: (shipmentId: string) => void;
  heightClass?: string;
  singleMode?: boolean;
  showControls?: boolean;
}

function getMarkerColors(s: MapShipment): { fill: string; ring: string; label: string } {
  if (s.currentStatus === 'Delivered') {
    return { fill: '#059669', ring: 'rgba(5,150,105,0.25)', label: 'Delivered' };
  }
  if (s.delayStatus === 'Delayed' || s.currentStatus === 'Delayed' || s.currentStatus === 'Failed Delivery') {
    return { fill: '#e11d48', ring: 'rgba(225,29,72,0.35)', label: 'Delayed' };
  }
  if (s.delayStatus === 'At Risk' || s.currentStatus === 'On Hold') {
    return { fill: '#d97706', ring: 'rgba(217,119,6,0.3)', label: 'At Risk' };
  }
  if (s.trackingMode === 'real_gps') {
    return { fill: '#0284c7', ring: 'rgba(2,132,199,0.35)', label: 'Live GPS' };
  }
  return { fill: '#0b1633', ring: 'rgba(29,52,107,0.3)', label: 'Active' };
}

function createVehicleIcon(s: MapShipment, isSelected: boolean): L.DivIcon {
  const { fill, ring } = getMarkerColors(s);
  const isMoving =
    s.trackingMode === 'real_gps' ||
    Boolean(s.simulationState?.active && !s.simulationState?.paused);
  const size = isSelected ? 36 : 30;
  const heading = (s as Shipment).currentLocation?.heading ?? 0;

  return L.divIcon({
    className: 'paperflow-div-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
        ${
          isMoving
            ? `<span class="marker-pulse-ring" style="position:absolute;inset:-6px;border-radius:9999px;background:${ring};"></span>`
            : ''
        }
        <div style="
          width:${size}px;
          height:${size}px;
          border-radius:9999px;
          background:${fill};
          border:${isSelected ? '3px solid #ffffff' : '2px solid #ffffff'};
          box-shadow:0 4px 12px rgba(11,22,51,0.35);
          display:flex;
          align-items:center;
          justify-content:center;
          transform:rotate(${heading ? 0 : 0}deg);
        ">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
            <path d="M15 18H9"/>
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
            <circle cx="17" cy="18" r="2"/>
            <circle cx="7" cy="18" r="2"/>
          </svg>
        </div>
      </div>
    `,
  });
}

function createPinIcon(kind: 'origin' | 'destination'): L.DivIcon {
  const color = kind === 'origin' ? '#1d346b' : '#059669';
  const text = kind === 'origin' ? 'O' : 'D';
  return L.divIcon({
    className: 'paperflow-div-icon',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `
      <div style="width:22px;height:22px;border-radius:6px;background:${color};color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.28);">
        ${text}
      </div>
    `,
  });
}

export const LiveTrackingMap: React.FC<LiveTrackingMapProps> = ({
  shipments,
  selectedShipmentId,
  onSelectShipment,
  onNavigateDetails,
  heightClass = 'h-[460px]',
  singleMode = false,
  showControls = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedBoundsRef = useRef(false);

  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredShipments = useMemo(() => {
    if (singleMode) return shipments;
    return shipments.filter((s) => {
      if (statusFilter === 'ACTIVE' && ['Delivered', 'Cancelled'].includes(s.currentStatus)) {
        return false;
      }
      if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'ACTIVE' &&
        s.currentStatus !== statusFilter
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          s.trackingNumber.toLowerCase().includes(q) ||
          s.shipmentId.toLowerCase().includes(q) ||
          s.destination.city.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [shipments, singleMode, statusFilter, searchQuery]);

  const selectedShipment = useMemo(
    () =>
      shipments.find(
        (s) => s.shipmentId === selectedShipmentId || (s as Shipment)._id === selectedShipmentId
      ) || (singleMode ? shipments[0] : undefined),
    [shipments, selectedShipmentId, singleMode]
  );

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [41.1, -74.9],
      zoom: 7,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasFittedBoundsRef.current = false;
    };
  }, []);

  // Re-render markers and routes whenever shipments or selection changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    filteredShipments.forEach((s) => {
      const isSelected =
        Boolean(selectedShipment) && selectedShipment?.shipmentId === s.shipmentId;

      // Route geometry
      const geometry = s.route?.geometry || [];
      if (geometry.length > 1) {
        const waypointIdx =
          (s as Shipment).simulationState?.waypointIndex ??
          Math.floor(
            ((s.simulationState?.progressPercent || 0) / 100) * (geometry.length - 1)
          );

        if (isSelected || singleMode) {
          const completed = geometry.slice(0, Math.max(1, waypointIdx + 1));
          const remaining = geometry.slice(Math.max(0, waypointIdx));

          if (completed.length > 1) {
            L.polyline(completed, {
              color: '#0b1633',
              weight: 4.5,
              opacity: 0.9,
            }).addTo(group);
          }
          if (remaining.length > 1) {
            L.polyline(remaining, {
              color: s.delayStatus === 'Delayed' ? '#e11d48' : '#3b82f6',
              weight: 3.5,
              dashArray: '8, 6',
              opacity: 0.85,
            }).addTo(group);
          }

          // Origin & destination pins for focused route
          const origPin = L.marker([s.origin.coordinates.lat, s.origin.coordinates.lng], {
            icon: createPinIcon('origin'),
          }).bindTooltip(`Origin: ${s.origin.name} (${s.origin.city})`, {
            direction: 'top',
          });
          origPin.addTo(group);

          const destPin = L.marker(
            [s.destination.coordinates.lat, s.destination.coordinates.lng],
            { icon: createPinIcon('destination') }
          ).bindTooltip(`Destination: ${s.destination.name} (${s.destination.city})`, {
            direction: 'top',
          });
          destPin.addTo(group);

          // Route checkpoints
          (s.route?.checkpoints || []).forEach((cp) => {
            L.circleMarker([cp.lat, cp.lng], {
              radius: 5,
              color: cp.reached ? '#059669' : '#64748b',
              fillColor: cp.reached ? '#10b981' : '#e2e8f0',
              fillOpacity: 1,
              weight: 2,
            })
              .bindTooltip(`${cp.name} ${cp.reached ? '(Reached)' : '(Pending)'}`)
              .addTo(group);
          });
        } else {
          // Subtle fleet route line for non-selected shipments
          L.polyline(geometry, {
            color: s.delayStatus === 'Delayed' ? '#fda4af' : '#94a3b8',
            weight: 2,
            opacity: 0.45,
            dashArray: '4, 6',
          }).addTo(group);
        }
      }

      if (s.currentLocation) {
        const pos: L.LatLngExpression = [s.currentLocation.lat, s.currentLocation.lng];
        boundsPoints.push(pos);

        const modeLabel =
          s.trackingMode === 'real_gps'
            ? '<span style="background:#059669;color:#fff;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;">LIVE REAL GPS</span>'
            : s.trackingMode === 'simulated'
            ? '<span style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;">DEMO / SIMULATED</span>'
            : '<span style="background:#f1f5f9;color:#475569;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:600;">CHECKPOINT</span>';

        const etaText = new Date(s.estimatedDelivery).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

        const popupEl = document.createElement('div');
        popupEl.style.minWidth = '230px';
        popupEl.innerHTML = `
          <div style="font-family:Inter,sans-serif;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
              <strong style="font-size:13px;color:#0b1633;">${s.shipmentId}</strong>
              ${modeLabel}
            </div>
            <div style="font-size:11px;color:#64748b;font-family:JetBrains Mono,monospace;margin-bottom:6px;">
              ${s.trackingNumber}
            </div>
            <div style="font-size:12px;color:#0f172a;font-weight:600;margin-bottom:4px;">
              ${s.product.name} (${s.quantity} ${s.unit})
            </div>
            <div style="font-size:11px;color:#334155;margin-bottom:2px;">
              <strong>Status:</strong> ${s.currentStatus} ${
                s.delayStatus === 'Delayed' ? `<span style="color:#e11d48;font-weight:700;">(Delayed +${s.delayMinutes}m)</span>` : ''
              }
            </div>
            <div style="font-size:11px;color:#334155;margin-bottom:2px;">
              <strong>Destination:</strong> ${s.destination.name} (${s.destination.city})
            </div>
            <div style="font-size:11px;color:#334155;margin-bottom:8px;">
              <strong>Current ETA:</strong> ${etaText}
            </div>
            ${
              onNavigateDetails
                ? `<button data-nav-id="${s.shipmentId}" style="width:100%;background:#0b1633;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-size:11px;font-weight:600;cursor:pointer;">View Shipment Details →</button>`
                : ''
            }
          </div>
        `;

        const btn = popupEl.querySelector('[data-nav-id]');
        if (btn && onNavigateDetails) {
          btn.addEventListener('click', () => onNavigateDetails(s.shipmentId));
        }

        const marker = L.marker(pos, {
          icon: createVehicleIcon(s, isSelected),
          zIndexOffset: isSelected ? 1000 : 0,
        })
          .bindPopup(popupEl)
          .on('click', () => {
            onSelectShipment?.(s.shipmentId);
          });

        marker.addTo(group);
      }
    });

    if (!hasFittedBoundsRef.current && boundsPoints.length > 0) {
      if (singleMode && selectedShipment) {
        const allPts: L.LatLngExpression[] = [
          [selectedShipment.origin.coordinates.lat, selectedShipment.origin.coordinates.lng],
          [
            selectedShipment.destination.coordinates.lat,
            selectedShipment.destination.coordinates.lng,
          ],
          ...boundsPoints,
        ];
        map.fitBounds(L.latLngBounds(allPts), { padding: [45, 45] });
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [40, 40], maxZoom: 9 });
      }
      hasFittedBoundsRef.current = true;
    }
  }, [filteredShipments, selectedShipment, singleMode, onSelectShipment, onNavigateDetails]);

  const handleFocusSelected = () => {
    const map = mapRef.current;
    if (!map || !selectedShipment?.currentLocation) return;
    map.flyTo(
      [selectedShipment.currentLocation.lat, selectedShipment.currentLocation.lng],
      10,
      { duration: 0.8 }
    );
  };

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = filteredShipments
      .filter((s) => s.currentLocation)
      .map((s) => [s.currentLocation!.lat, s.currentLocation!.lng]);
    if (pts.length > 0) {
      map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 9 });
    }
  };

  const progress = selectedShipment?.simulationState?.progressPercent ?? 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {showControls && (
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-navy-900 text-white flex items-center justify-center">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                {singleMode ? 'Live Route & Vehicle Telemetry' : 'Live Fleet Tracking Map'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {filteredShipments.length} shipment{filteredShipments.length === 1 ? '' : 's'} shown
                {selectedShipment?.route?.source === 'demo_waypoints'
                  ? ' • Corridor demo route geometry'
                  : ''}
              </p>
            </div>
          </div>

          {!singleMode && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tracking #..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500 w-40"
                />
              </div>

              <div className="relative flex items-center">
                <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="pl-7 pr-6 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-500"
                >
                  <option value="ACTIVE">Active Fleet</option>
                  <option value="ALL">All Statuses</option>
                  {ALL_SHIPMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {selectedShipment && (
                <button
                  onClick={handleFocusSelected}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 transition-colors"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Focus {selectedShipment.shipmentId}
                </button>
              )}

              <button
                onClick={handleFitAll}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                Fit All
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`relative w-full ${heightClass}`}>
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Map Legend Overlay */}
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-navy-900" /> Normal Transit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Real GPS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> At Risk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Delayed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Delivered
          </span>
        </div>
      </div>

      {/* Route Progress Footer when a shipment is focused */}
      {selectedShipment && (
        <div className="px-4 py-2.5 bg-navy-950 text-white flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono font-semibold text-sky-300">
              {selectedShipment.shipmentId}
            </span>
            <span className="text-navy-200 truncate">
              {selectedShipment.origin.city}, {selectedShipment.origin.state} →{' '}
              {selectedShipment.destination.city}, {selectedShipment.destination.state}
            </span>
            {selectedShipment.route?.distanceKm ? (
              <span className="text-navy-300 hidden sm:inline">
                ({selectedShipment.route.distanceKm} km)
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-3 flex-1 max-w-xs">
            <span className="text-[11px] text-navy-200 whitespace-nowrap">Route Progress</span>
            <div className="flex-1 h-2 bg-navy-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  selectedShipment.delayStatus === 'Delayed' ? 'bg-rose-500' : 'bg-sky-400'
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="font-mono font-semibold text-white w-9 text-right">
              {progress}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
