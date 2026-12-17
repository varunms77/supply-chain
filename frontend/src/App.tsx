import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider, useSocket } from './context/SocketContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { api } from './lib/api';
import { DashboardStats, NotificationItem, Shipment } from './types/shipment';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { DashboardPage } from './pages/DashboardPage';
import { ShipmentsPage } from './pages/ShipmentsPage';
import { ShipmentDetailsPage } from './pages/ShipmentDetailsPage';
import { InventoryPage } from './pages/InventoryPage';
import { CreateShipmentModal } from './components/shipments/CreateShipmentModal';
import { UpdateStatusModal } from './components/shipments/UpdateStatusModal';
import { DemoControlPanel } from './components/demo/DemoControlPanel';

const ControlTowerWorkspace: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { subscribe } = useSocket();
  const { pushToast } = useToast();

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dataLoading, setDataLoading] = useState(true);

  const [dateFilter, setDateFilter] = useState({ dateFrom: '', dateTo: '' });
  const [selectedMapShipmentId, setSelectedMapShipmentId] = useState<string | null>(
    'DM-SHP-1001'
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [demoPanelOpen, setDemoPanelOpen] = useState(false);
  const [statusModalShipment, setStatusModalShipment] = useState<Shipment | null>(null);

  const refreshStats = useCallback(async () => {
    try {
      const s = await api.getStats({
        dateFrom: dateFilter.dateFrom || undefined,
        dateTo: dateFilter.dateTo || undefined,
      });
      setStats(s);
    } catch {
      // handled gracefully
    }
  }, [dateFilter]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setDataLoading(true);
    try {
      const [shpRes, statsRes, notifRes] = await Promise.all([
        api.getShipments({ limit: 100 }),
        api.getStats({
          dateFrom: dateFilter.dateFrom || undefined,
          dateTo: dateFilter.dateTo || undefined,
        }),
        api.getNotifications(40),
      ]);
      setShipments(shpRes.shipments);
      setStats(statsRes);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unreadCount);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Sync Error', message: err.message });
    } finally {
      setDataLoading(false);
    }
  }, [user, dateFilter, pushToast]);

  useEffect(() => {
    if (user) {
      loadAll();
    }
  }, [user, loadAll]);

  const upsertShipmentInState = useCallback((updated: Shipment) => {
    setShipments((prev) => {
      const idx = prev.findIndex(
        (s) => s._id === updated._id || s.shipmentId === updated.shipmentId
      );
      if (idx === -1) {
        return [updated, ...prev];
      }
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  // Real-time Socket.IO event listeners (no manual refresh needed)
  useEffect(() => {
    if (!user) return;

    const unsubs = [
      subscribe('shipment:created', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
          refreshStats();
        }
      }),
      subscribe('shipment:statusUpdated', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
          refreshStats();
        }
      }),
      subscribe('shipment:locationUpdated', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
        }
      }),
      subscribe('shipment:etaUpdated', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
          refreshStats();
        }
      }),
      subscribe('shipment:delayed', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
          refreshStats();
          pushToast({
            type: 'warning',
            title: `Delay Alert: ${payload.shipment.shipmentId}`,
            message: `Delayed by +${payload.delayMinutes || payload.shipment.delayMinutes}m`,
          });
        }
      }),
      subscribe('shipment:delivered', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
          refreshStats();
          pushToast({
            type: 'success',
            title: `Delivered: ${payload.shipment.shipmentId}`,
            message: `Arrived at ${payload.shipment.destination?.name}`,
          });
        }
      }),
      subscribe('simulation:stateChanged', (payload) => {
        if (payload?.shipment) {
          upsertShipmentInState(payload.shipment);
        }
      }),
      subscribe('notification:new', (payload) => {
        if (payload?.notification) {
          setNotifications((prev) => [payload.notification, ...prev].slice(0, 40));
          setUnreadCount((c) => c + 1);
        }
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, subscribe, upsertShipmentInState, refreshStats, pushToast]);

  const handleMarkRead = async (id: string) => {
    try {
      const res = await api.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id || n.notificationId === id ? { ...n, read: true } : n))
      );
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-navy-950 flex items-center justify-center text-white text-sm font-semibold">
        Loading PaperFlow AI Control Tower...
      </div>
    );
  }

  if (!user) {
    return <HomePage />;
  }

  return (
    <AppShell
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkRead={handleMarkRead}
      onMarkAllRead={handleMarkAllRead}
      onOpenDemoPanel={() => setDemoPanelOpen(true)}
      onOpenCreateModal={() => setCreateOpen(true)}
    >
      <Routes>
        <Route
          path="/"
          element={
            user.role === 'warehouse_operator' ? (
              <Navigate to="/inventory" replace />
            ) : (
              <DashboardPage
                shipments={shipments}
                stats={stats}
                notifications={notifications}
                loading={dataLoading}
                dateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                onOpenCreate={() => setCreateOpen(true)}
                onOpenUpdateStatus={(s) => setStatusModalShipment(s)}
                selectedMapShipmentId={selectedMapShipmentId}
                onSelectMapShipment={(id) => setSelectedMapShipmentId(id)}
              />
            )
          }
        />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route
          path="/shipments"
          element={
            <ShipmentsPage
              shipments={shipments}
              loading={dataLoading}
              onOpenCreate={() => setCreateOpen(true)}
              onOpenUpdateStatus={(s) => setStatusModalShipment(s)}
            />
          }
        />
        <Route
          path="/shipments/:id"
          element={
            <ShipmentDetailsPage onOpenUpdateStatus={(s) => setStatusModalShipment(s)} />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <CreateShipmentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(s) => {
          upsertShipmentInState(s);
          setSelectedMapShipmentId(s.shipmentId);
          refreshStats();
        }}
      />

      <UpdateStatusModal
        shipment={statusModalShipment}
        onClose={() => setStatusModalShipment(null)}
        onUpdated={(s) => {
          upsertShipmentInState(s);
          refreshStats();
        }}
      />

      <DemoControlPanel
        open={demoPanelOpen}
        onClose={() => setDemoPanelOpen(false)}
        shipments={shipments}
        selectedShipmentId={selectedMapShipmentId}
        onSelectShipment={(id) => setSelectedMapShipmentId(id)}
        onShipmentUpdated={(s) => {
          upsertShipmentInState(s);
          refreshStats();
        }}
        onRefreshAll={loadAll}
      />
    </AppShell>
  );
};

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <SocketProvider>
            <Routes>
              <Route path="/home" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/*" element={<ControlTowerWorkspace />} />
            </Routes>
          </SocketProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
