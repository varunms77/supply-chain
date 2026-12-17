import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';
import { IShipment, Shipment } from '../models/Shipment';
import { toPublicShipment, toShipmentForRole } from '../utils/sanitizers';

export interface SocketUser {
  userId: string;
  email: string;
  name: string;
  role: 'admin' | 'dispatcher' | 'driver';
  driverId?: string;
}

let ioInstance: SocketIOServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST', 'PATCH'],
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 10000,
  });

  // Authenticate socket connections while allowing public tracking subscribers in public-only rooms
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      socket.data.isPublic = true;
      socket.data.user = null;
      return next();
    }

    try {
      const decoded = jwt.verify(token, env.jwtSecret) as SocketUser;
      socket.data.isPublic = false;
      socket.data.user = decoded;
      return next();
    } catch {
      return next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as SocketUser | null;

    if (user) {
      socket.join(`role:${user.role}`);
      if (user.role === 'driver' && user.driverId) {
        socket.join(`driver:${user.driverId}`);
      } else {
        socket.join('dashboard');
      }
    }

    socket.on('join:dashboard', () => {
      const u = socket.data.user as SocketUser | null;
      if (!u) {
        socket.emit('socket:error', { message: 'Authentication required to join dashboard room' });
        return;
      }
      if (u.role === 'driver' && u.driverId) {
        socket.join(`driver:${u.driverId}`);
      } else {
        socket.join('dashboard');
      }
    });

    socket.on('join:shipment', async (shipmentId: string) => {
      const u = socket.data.user as SocketUser | null;
      if (!u) {
        socket.emit('socket:error', { message: 'Authentication required for internal shipment room' });
        return;
      }
      if (typeof shipmentId === 'string' && shipmentId.trim()) {
        const cleanId = shipmentId.trim();
        if (u.role === 'driver' && u.driverId) {
          const query = /^[0-9a-fA-F]{24}$/.test(cleanId)
            ? { _id: cleanId }
            : { shipmentId: cleanId.toUpperCase() };
          const doc = await Shipment.findOne(query).select('driver.driverId').lean();
          if (!doc || doc.driver?.driverId !== u.driverId) {
            socket.emit('socket:error', {
              message: 'Forbidden: drivers may only subscribe to assigned shipments',
            });
            return;
          }
        }
        socket.join(`shipment:${cleanId}:${u.role}`);
      }
    });

    socket.on('leave:shipment', (shipmentId: string) => {
      const u = socket.data.user as SocketUser | null;
      if (typeof shipmentId === 'string' && shipmentId.trim() && u) {
        socket.leave(`shipment:${shipmentId.trim()}:${u.role}`);
      }
    });

    socket.on('join:tracking', (trackingNumber: string) => {
      if (typeof trackingNumber === 'string' && trackingNumber.trim()) {
        socket.join(`tracking:${trackingNumber.trim().toUpperCase()}`);
      }
    });

    socket.on('leave:tracking', (trackingNumber: string) => {
      if (typeof trackingNumber === 'string' && trackingNumber.trim()) {
        socket.leave(`tracking:${trackingNumber.trim().toUpperCase()}`);
      }
    });
  });

  ioInstance = io;
  return io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export type ShipmentSocketEvent =
  | 'shipment:created'
  | 'shipment:statusUpdated'
  | 'shipment:locationUpdated'
  | 'shipment:etaUpdated'
  | 'shipment:delayed'
  | 'shipment:delivered'
  | 'shipment:alert'
  | 'simulation:stateChanged';

export function emitShipmentEvent(
  event: ShipmentSocketEvent,
  shipment: IShipment,
  extra: Record<string, any> = {}
): void {
  if (!ioInstance) return;

  const eventId = uuidv4();
  const timestamp = new Date().toISOString();

  const buildPayload = (role: 'admin' | 'dispatcher' | 'driver') => ({
    eventId,
    timestamp,
    shipmentId: shipment.shipmentId,
    trackingNumber: shipment.trackingNumber,
    shipment: toShipmentForRole(shipment, role),
    ...extra,
  });

  const adminPayload = buildPayload('admin');
  const dispatcherPayload = buildPayload('dispatcher');
  const driverPayload = buildPayload('driver');

  // Role-scoped fleet broadcasts
  ioInstance.to('role:admin').emit(event, adminPayload);
  ioInstance.to('role:dispatcher').emit(event, dispatcherPayload);
  if (shipment.driver?.driverId) {
    ioInstance.to(`driver:${shipment.driver.driverId}`).emit(event, driverPayload);
  }

  // Role-scoped shipment detail rooms
  for (const [role, payload] of [
    ['admin', adminPayload],
    ['dispatcher', dispatcherPayload],
    ['driver', driverPayload],
  ] as const) {
    ioInstance.to(`shipment:${shipment.shipmentId}:${role}`).emit(event, payload);
    ioInstance.to(`shipment:${shipment._id.toString()}:${role}`).emit(event, payload);
  }

  // Public room receives strictly sanitized shipment data only
  const publicPayload = {
    eventId,
    timestamp,
    shipmentId: shipment.shipmentId,
    trackingNumber: shipment.trackingNumber,
    shipment: toPublicShipment(shipment),
  };
  ioInstance.to(`tracking:${shipment.trackingNumber.toUpperCase()}`).emit(event, publicPayload);
}

export function emitNotificationEvent(
  notification: Record<string, any>,
  assignedDriverId?: string
): void {
  if (!ioInstance) return;
  const payload = {
    eventId: uuidv4(),
    timestamp: new Date().toISOString(),
    notification,
  };
  ioInstance.to('role:admin').emit('notification:new', payload);
  ioInstance.to('role:dispatcher').emit('notification:new', payload);
  if (assignedDriverId) {
    ioInstance.to(`driver:${assignedDriverId}`).emit('notification:new', payload);
  }
}
