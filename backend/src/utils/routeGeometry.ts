import { env } from '../config/env';

export interface LatLng {
  lat: number;
  lng: number;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function calculateHeading(from: LatLng, to: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

/**
 * Generates smooth intermediate highway-curved waypoints between origin and destination
 * so simulated markers move along realistic multi-segment paths instead of teleporting.
 * Clearly labeled as 'demo_waypoints' unless OSRM_BASE_URL returns live road geometry.
 */
function interpolateWaypoints(points: LatLng[], stepsPerSegment = 10): [number, number][] {
  const result: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      // Slight gentle curve offset on mid-segment for natural road feel
      const curveOffset = Math.sin(t * Math.PI) * 0.015;
      const lat = Number((start.lat + (end.lat - start.lat) * t + curveOffset).toFixed(6));
      const lng = Number((start.lng + (end.lng - start.lng) * t - curveOffset * 0.5).toFixed(6));
      result.push([lat, lng]);
    }
  }
  const last = points[points.length - 1];
  result.push([Number(last.lat.toFixed(6)), Number(last.lng.toFixed(6))]);
  return result;
}

const KNOWN_CORRIDOR_WAYPOINTS: Record<string, LatLng[]> = {
  'Scranton->New York': [
    { lat: 41.4089, lng: -75.6624 },
    { lat: 41.2459, lng: -75.3492 }, // Tobyhanna / I-380
    { lat: 40.9854, lng: -75.1946 }, // Stroudsburg / I-80
    { lat: 40.8842, lng: -74.5446 }, // Dover NJ / I-80
    { lat: 40.7895, lng: -74.0565 }, // Secaucus NJ
    { lat: 40.7128, lng: -74.006 }, // New York
  ],
  'Scranton->Philadelphia': [
    { lat: 41.4089, lng: -75.6624 },
    { lat: 41.0534, lng: -75.7749 }, // Hazleton / I-476
    { lat: 40.6084, lng: -75.4902 }, // Allentown
    { lat: 40.1215, lng: -75.3399 }, // Norristown
    { lat: 39.9526, lng: -75.1652 }, // Philadelphia
  ],
  'Scranton->Stamford': [
    { lat: 41.4089, lng: -75.6624 },
    { lat: 41.3204, lng: -74.8013 }, // Milford PA / I-84
    { lat: 41.5034, lng: -74.0104 }, // Newburgh NY
    { lat: 41.3948, lng: -73.454 }, // Danbury CT
    { lat: 41.0534, lng: -73.5387 }, // Stamford CT
  ],
  'Scranton->Boston': [
    { lat: 41.4089, lng: -75.6624 },
    { lat: 41.5034, lng: -74.0104 }, // Newburgh
    { lat: 41.7658, lng: -72.6734 }, // Hartford CT
    { lat: 42.2626, lng: -71.8023 }, // Worcester MA
    { lat: 42.3601, lng: -71.0589 }, // Boston MA
  ],
  'Scranton->Buffalo': [
    { lat: 41.4089, lng: -75.6624 },
    { lat: 42.0987, lng: -75.918 }, // Binghamton NY
    { lat: 42.444, lng: -76.5019 }, // Ithaca NY
    { lat: 43.1566, lng: -77.6088 }, // Rochester NY
    { lat: 42.8864, lng: -78.8784 }, // Buffalo NY
  ],
};

export async function buildRouteGeometry(
  origin: LatLng & { city?: string },
  destination: LatLng & { city?: string }
): Promise<{
  geometry: [number, number][];
  distanceKm: number;
  source: 'osrm' | 'demo_waypoints';
  checkpoints: { name: string; lat: number; lng: number; reached: boolean }[];
}> {
  if (env.osrmBaseUrl) {
    try {
      const url = `${env.osrmBaseUrl.replace(/\/$/, '')}/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const data = (await res.json()) as any;
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length > 2) {
          const geometry: [number, number][] = coords.map(([lng, lat]: [number, number]) => [lat, lng]);
          const distanceKm = Number(((data.routes[0].distance || 0) / 1000).toFixed(1));
          const midIdx = Math.floor(geometry.length / 2);
          return {
            geometry,
            distanceKm,
            source: 'osrm',
            checkpoints: [
              {
                name: `${origin.city || 'Origin'} Dispatch Gate`,
                lat: geometry[0][0],
                lng: geometry[0][1],
                reached: true,
              },
              {
                name: 'Regional Highway Weigh & Relay Hub',
                lat: geometry[midIdx][0],
                lng: geometry[midIdx][1],
                reached: false,
              },
              {
                name: `${destination.city || 'Destination'} Receiving Dock`,
                lat: geometry[geometry.length - 1][0],
                lng: geometry[geometry.length - 1][1],
                reached: false,
              },
            ],
          };
        }
      }
    } catch {
      // Fallback gracefully to demo waypoints
    }
  }

  const key = `${origin.city || ''}->${destination.city || ''}`;
  const corridor = KNOWN_CORRIDOR_WAYPOINTS[key];

  let controlPoints: LatLng[];
  if (corridor) {
    controlPoints = corridor;
  } else {
    const mid1: LatLng = {
      lat: origin.lat + (destination.lat - origin.lat) * 0.33 + 0.04,
      lng: origin.lng + (destination.lng - origin.lng) * 0.33 - 0.03,
    };
    const mid2: LatLng = {
      lat: origin.lat + (destination.lat - origin.lat) * 0.67 - 0.03,
      lng: origin.lng + (destination.lng - origin.lng) * 0.67 + 0.04,
    };
    controlPoints = [
      { lat: origin.lat, lng: origin.lng },
      mid1,
      mid2,
      { lat: destination.lat, lng: destination.lng },
    ];
  }

  const geometry = interpolateWaypoints(controlPoints, 8);
  let totalKm = 0;
  for (let i = 1; i < geometry.length; i++) {
    totalKm += haversineKm(
      { lat: geometry[i - 1][0], lng: geometry[i - 1][1] },
      { lat: geometry[i][0], lng: geometry[i][1] }
    );
  }

  const cp1Idx = Math.floor(geometry.length * 0.35);
  const cp2Idx = Math.floor(geometry.length * 0.72);

  return {
    geometry,
    distanceKm: Number(totalKm.toFixed(1)),
    source: 'demo_waypoints',
    checkpoints: [
      {
        name: `${origin.city || 'Origin'} Dispatch Gate`,
        lat: geometry[0][0],
        lng: geometry[0][1],
        reached: true,
      },
      {
        name: 'Interstate Transit Checkpoint Alpha',
        lat: geometry[cp1Idx][0],
        lng: geometry[cp1Idx][1],
        reached: false,
      },
      {
        name: `${destination.city || 'Destination'} Regional Hub`,
        lat: geometry[cp2Idx][0],
        lng: geometry[cp2Idx][1],
        reached: false,
      },
    ],
  };
}
