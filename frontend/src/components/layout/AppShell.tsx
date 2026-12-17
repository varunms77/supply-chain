import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Truck,
  Bell,
  Sliders,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCheck,
  ShieldCheck,
  FileText,
  Boxes,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { NotificationItem } from '../../types/shipment';

interface AppShellProps {
  children: React.ReactNode;
  notifications: NotificationItem[];
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenDemoPanel?: () => void;
  onOpenCreateModal?: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onOpenDemoPanel,
  onOpenCreateModal,
}) => {
  const { user, logout } = useAuth();
  const { connectionStatus, lastEventAt } = useSocket();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const navItems =
    user?.role === 'driver'
      ? [
          { to: '/', label: 'My Route Console', icon: LayoutDashboard },
          { to: '/shipments', label: 'My Deliveries', icon: Truck },
        ]
      : user?.role === 'warehouse_operator'
      ? [
          { to: '/inventory', label: 'Inventory Predictor', icon: Boxes },
          { to: '/shipments', label: 'Inbound Shipments', icon: Truck },
        ]
      : [
          {
            to: '/',
            label: user?.role === 'dispatcher' ? 'Dispatch Console' : 'Control Tower',
            icon: LayoutDashboard,
          },
          { to: '/shipments', label: 'Shipments', icon: Truck },
          { to: '/inventory', label: 'Inventory Predictor', icon: Boxes },
        ];

  const connectionBadge = () => {
    if (connectionStatus === 'connected') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
          <Wifi className="w-3.5 h-3.5" />
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Connected
        </span>
      );
    }
    if (connectionStatus === 'reconnecting') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          Reconnecting
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
        <WifiOff className="w-3.5 h-3.5" />
        Offline
      </span>
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy-950/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-navy-900 text-white flex flex-col transform transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-navy-800 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white text-navy-900 flex items-center justify-center shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-base tracking-tight leading-none">
                PaperFlow AI
              </div>
              <div className="text-[11px] text-navy-300 mt-1">
                Dunder Mifflin Control Tower
              </div>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-navy-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to.split('/').slice(0, 2).join('/'));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-navy-700 text-white shadow-sm'
                    : 'text-navy-200 hover:bg-navy-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}

          {onOpenDemoPanel && (user?.role === 'admin' || user?.role === 'dispatcher') && (
            <button
              onClick={() => {
                setSidebarOpen(false);
                onOpenDemoPanel();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-amber-300 hover:bg-navy-800 transition-colors"
            >
              <Sliders className="w-4 h-4 shrink-0" />
              Demo Control Panel
            </button>
          )}
        </nav>

        <div className="p-4 border-t border-navy-800 space-y-3">
          <div className="bg-navy-800/80 rounded-xl p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="truncate">{user?.name}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-navy-300">
              <span className="uppercase tracking-wider font-semibold text-sky-300">
                {user?.role}
              </span>
              {user?.driverId && <span className="font-mono">{user.driverId}</span>}
            </div>
          </div>

          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-navy-700 text-xs font-semibold text-navy-200 hover:bg-navy-800 hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold text-navy-900">
                {user?.role === 'driver'
                  ? 'Driver Route & Live GPS Console'
                  : user?.role === 'warehouse_operator'
                  ? `Warehouse Operations (${(user.warehouseIds || []).join(', ')})`
                  : user?.role === 'dispatcher'
                  ? 'Dispatch Operations Console'
                  : 'Executive Supply Chain Control Tower'}
              </h1>
              <p className="text-[11px] text-slate-500">
                {lastEventAt
                  ? `Last live update: ${new Date(lastEventAt).toLocaleTimeString()}`
                  : 'Subscribed to role-scoped Socket.IO telemetry'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {connectionBadge()}

            {onOpenDemoPanel && (user?.role === 'admin' || user?.role === 'dispatcher') && (
              <button
                onClick={onOpenDemoPanel}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                Demo Controls
              </button>
            )}

            {onOpenCreateModal && (user?.role === 'admin' || user?.role === 'dispatcher') && (
              <button
                onClick={onOpenCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800 transition-colors shadow-sm"
              >
                + Create Shipment
              </button>
            )}

            {/* Notification Bell + Slide-Over */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 z-50 bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
                    <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold">Live Alerts & Notifications</h3>
                        <p className="text-[11px] text-navy-200">
                          {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      <button
                        onClick={onMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-white"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                      </button>
                    </div>

                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No notifications recorded yet.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n._id || n.notificationId}
                            onClick={() => {
                              if (!n.read) onMarkRead(n._id || n.notificationId);
                            }}
                            className={`p-3.5 cursor-pointer transition-colors hover:bg-slate-50 ${
                              n.read ? 'bg-white' : 'bg-sky-50/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    n.severity === 'critical'
                                      ? 'bg-rose-600'
                                      : n.severity === 'warning'
                                      ? 'bg-amber-500'
                                      : n.severity === 'success'
                                      ? 'bg-emerald-500'
                                      : 'bg-navy-600'
                                  }`}
                                />
                                <span className="text-xs font-bold text-slate-900">
                                  {n.title}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {new Date(n.timestamp).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-snug">
                              {n.description}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between text-[10px]">
                              <span className="font-mono font-semibold text-navy-700">
                                {n.shipmentId}
                              </span>
                              {!n.read && (
                                <span className="text-sky-700 font-semibold">Unread</span>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
