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
  'Bengaluru->Mysuru': [
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
    { lat: 12.7999, lng: 77.4114 }, // Bidadi / NH-275
    { lat: 12.7199, lng: 77.2814 }, // Ramanagara
    { lat: 12.5836, lng: 77.0434 }, // Maddur
    { lat: 12.5218, lng: 76.8951 }, // Mandya
    { lat: 12.3526, lng: 76.6122 }, // Hebbal Ind. Estate, Mysuru
  ],
  'Bengaluru->Hubballi': [
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
    { lat: 13.3379, lng: 77.1173 }, // Tumakuru / NH-48
    { lat: 14.2251, lng: 76.398 }, // Chitradurga
    { lat: 14.4644, lng: 75.9218 }, // Davanagere
    { lat: 14.7955, lng: 75.4003 }, // Haveri
    { lat: 15.3647, lng: 75.124 }, // Tarihal, Hubballi
  ],
  'Bengaluru->Mangaluru': [
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
    { lat: 13.0996, lng: 77.3886 }, // Nelamangala / NH-75
    { lat: 13.0033, lng: 76.1004 }, // Hassan
    { lat: 12.9442, lng: 75.7866 }, // Sakleshpur
    { lat: 12.8919, lng: 75.0355 }, // Bantwal
    { lat: 12.9592, lng: 74.8124 }, // Baikampady, Mangaluru
  ],
  'Bengaluru->Kalaburagi': [
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
    { lat: 14.2251, lng: 76.398 }, // Chitradurga
    { lat: 15.1394, lng: 76.9214 }, // Ballari
    { lat: 16.212, lng: 77.3439 }, // Raichur
    { lat: 16.759, lng: 77.1376 }, // Yadgir
    { lat: 17.3297, lng: 76.8343 }, // Nandur Ind. Area, Kalaburagi
  ],
  'Bengaluru->Belagavi': [
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
    { lat: 13.3379, lng: 77.1173 }, // Tumakuru
    { lat: 14.4644, lng: 75.9218 }, // Davanagere
    { lat: 15.3647, lng: 75.124 }, // Hubballi
    { lat: 15.4589, lng: 75.0078 }, // Dharwad
    { lat: 15.8297, lng: 74.4977 }, // Udyambag, Belagavi
  ],
  'Tumakuru->Bengaluru': [
    { lat: 13.4126, lng: 77.0439 }, // Vasanthanarasapura, Tumakuru
    { lat: 13.2377, lng: 77.2454 }, // Dobbaspet / NH-48
    { lat: 13.0996, lng: 77.3886 }, // Nelamangala
    { lat: 13.0285, lng: 77.5197 }, // Peenya, Bengaluru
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
