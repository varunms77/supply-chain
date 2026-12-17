import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline';

interface SocketContextValue {
  socket: Socket | null;
  connectionStatus: ConnectionStatus;
  lastEventAt: string | null;
  joinShipmentRoom: (shipmentId: string) => void;
  leaveShipmentRoom: (shipmentId: string) => void;
  subscribe: (event: string, handler: (payload: any) => void) => () => void;
}

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('offline');
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!token) {
      setSocket(null);
      setConnectionStatus('offline');
      return;
    }

    setConnectionStatus('reconnecting');

    const instance = io(SOCKET_URL || window.location.origin, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    instance.on('connect', () => {
      setConnectionStatus('connected');
      instance.emit('join:dashboard');
    });

    instance.on('disconnect', () => {
      setConnectionStatus('offline');
    });

    instance.io.on('reconnect_attempt', () => {
      setConnectionStatus('reconnecting');
    });

    instance.io.on('reconnect', () => {
      setConnectionStatus('connected');
    });

    instance.on('connect_error', () => {
      setConnectionStatus('reconnecting');
    });

    setSocket(instance);

    return () => {
      instance.disconnect();
      setSocket(null);
      setConnectionStatus('offline');
    };
  }, [token]);

  const joinShipmentRoom = useCallback(
    (shipmentId: string) => {
      socket?.emit('join:shipment', shipmentId);
    },
    [socket]
  );

  const leaveShipmentRoom = useCallback(
    (shipmentId: string) => {
      socket?.emit('leave:shipment', shipmentId);
    },
    [socket]
  );

  const subscribe = useCallback(
    (event: string, handler: (payload: any) => void) => {
      if (!socket) return () => {};

      const wrapped = (payload: any) => {
        const eventId = payload?.eventId;
        if (eventId) {
          if (seenEventIdsRef.current.has(`${event}:${eventId}`)) {
            return;
          }
          seenEventIdsRef.current.add(`${event}:${eventId}`);
          if (seenEventIdsRef.current.size > 500) {
            const first = seenEventIdsRef.current.values().next().value;
            if (first) seenEventIdsRef.current.delete(first);
          }
        }
        setLastEventAt(payload?.timestamp || new Date().toISOString());
        handler(payload);
      };

      socket.on(event, wrapped);
      return () => {
        socket.off(event, wrapped);
      };
    },
    [socket]
  );

  return (
    <SocketContext.Provider
      value={{
        socket,
        connectionStatus,
        lastEventAt,
        joinShipmentRoom,
        leaveShipmentRoom,
        subscribe,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
