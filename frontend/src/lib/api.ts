import {
  AuthUser,
  DashboardStats,
  MetaResources,
  NotificationItem,
  PublicShipment,
  Shipment,
  ShipmentStatus,
} from '../types/shipment';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

function getToken(): string | null {
  return localStorage.getItem('paperflow_token');
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  requireAuthHeader = true
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (requireAuthHeader) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const message = json.error || `Request failed (${res.status})`;
    const details = Array.isArray(json.details)
      ? json.details.map((d: any) => `${d.path}: ${d.message}`).join('; ')
      : '';
    throw new Error(details ? `${message} — ${details}` : message);
  }

  return json.data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
      false
    ),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    role?: 'dispatcher' | 'driver';
  }) =>
    request<{ token: string; user: AuthUser }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      false
    ),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  getStats: (params?: { dateFrom?: string; dateTo?: string }) => {
    const q = new URLSearchParams();
    if (params?.dateFrom) q.set('dateFrom', params.dateFrom);
    if (params?.dateTo) q.set('dateTo', params.dateTo);
    const qs = q.toString();
    return request<DashboardStats>(`/api/shipments/stats${qs ? `?${qs}` : ''}`);
  },

  getShipments: (params?: {
    page?: number;
    limit?: number;
    status?: string;
    supplier?: string;
    destination?: string;
    delayStatus?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== 'ALL') {
          q.set(k, String(v));
        }
      });
    }
    const qs = q.toString();
    return request<{
      shipments: Shipment[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/shipments${qs ? `?${qs}` : ''}`);
  },

  getShipment: (id: string) =>
    request<{ shipment: Shipment }>(`/api/shipments/${encodeURIComponent(id)}`),

  getPublicTracking: (trackingNumber: string) =>
    request<{ shipment: PublicShipment }>(
      `/api/shipments/tracking/${encodeURIComponent(trackingNumber)}`,
      {},
      false
    ),

  createShipment: (payload: Record<string, any>) =>
    request<{ shipment: Shipment }>('/api/shipments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStatus: (
    id: string,
    payload: {
      status: ShipmentStatus;
      location?: string;
      notes?: string;
      isCorrection?: boolean;
      correctionReason?: string;
      delayReason?: string;
    }
  ) =>
    request<{ shipment: Shipment }>(`/api/shipments/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateLocation: (
    id: string,
    payload: {
      lat: number;
      lng: number;
      accuracy?: number;
      speed?: number;
      heading?: number;
      source?: 'real_gps' | 'simulated' | 'checkpoint' | 'origin';
      label?: string;
    }
  ) =>
    request<{ shipment: Shipment }>(`/api/shipments/${encodeURIComponent(id)}/location`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateEta: (id: string, payload: { estimatedDelivery: string; reason?: string }) =>
    request<{ shipment: Shipment }>(`/api/shipments/${encodeURIComponent(id)}/eta`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  startSimulation: (id: string, options?: { intervalMs?: number; speedMultiplier?: number }) =>
    request<{ shipment: Shipment }>(
      `/api/shipments/${encodeURIComponent(id)}/simulation/start`,
      { method: 'POST', body: JSON.stringify(options || {}) }
    ),

  pauseSimulation: (id: string) =>
    request<{ shipment: Shipment }>(
      `/api/shipments/${encodeURIComponent(id)}/simulation/pause`,
      { method: 'POST' }
    ),

  resumeSimulation: (id: string) =>
    request<{ shipment: Shipment }>(
      `/api/shipments/${encodeURIComponent(id)}/simulation/resume`,
      { method: 'POST' }
    ),

  stopSimulation: (id: string) =>
    request<{ shipment: Shipment }>(
      `/api/shipments/${encodeURIComponent(id)}/simulation/stop`,
      { method: 'POST' }
    ),

  triggerDemoDelay: (id: string, payload?: { delayMinutes?: number; reason?: string }) =>
    request<{ shipment: Shipment }>(
      `/api/shipments/${encodeURIComponent(id)}/demo/trigger-delay`,
      { method: 'POST', body: JSON.stringify(payload || {}) }
    ),

  getNotifications: (limit = 40) =>
    request<{ notifications: NotificationItem[]; unreadCount: number }>(
      `/api/notifications?limit=${limit}`
    ),

  markNotificationRead: (id: string) =>
    request<{ notification: NotificationItem; unreadCount: number }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: 'PATCH' }
    ),

  markAllNotificationsRead: () =>
    request<{ unreadCount: number }>('/api/notifications/read-all', { method: 'PATCH' }),

  getMetaResources: () => request<MetaResources>('/api/meta/resources'),

  getDelayConfig: () =>
    request<{ atRiskThresholdMinutes: number; delayThresholdMinutes: number; dbMode: string }>(
      '/api/meta/delay-config'
    ),

  updateDelayConfig: (payload: {
    atRiskThresholdMinutes?: number;
    delayThresholdMinutes?: number;
  }) =>
    request<{ atRiskThresholdMinutes: number; delayThresholdMinutes: number }>(
      '/api/meta/delay-config',
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),

  resetDemoData: () =>
    request<{ message: string; shipments: number }>('/api/meta/demo/reset', {
      method: 'POST',
    }),
};
