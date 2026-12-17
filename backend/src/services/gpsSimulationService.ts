import { env } from '../config/env';
import { Shipment, IShipment } from '../models/Shipment';
import { calculateHeading, haversineKm, buildRouteGeometry } from '../utils/routeGeometry';
import { emitShipmentEvent } from './socketService';
import { evaluateAndHandleDelay } from './delayDetectionService';
import { createAndEmitNotification } from './notificationService';

interface ActiveSimulation {
  timer: NodeJS.Timeout;
  shipmentObjectId: string;
}

class GpsSimulationService {
  private timers = new Map<string, ActiveSimulation>();

  public isRunning(shipmentObjectId: string): boolean {
    return this.timers.has(shipmentObjectId);
  }

  public async startSimulation(
    idOrShipmentId: string,
    options: { intervalMs?: number; speedMultiplier?: number } = {}
  ): Promise<IShipment> {
    const shipment = await this.findShipment(idOrShipmentId);
    if (!shipment) {
      throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
    }
    if (shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled') {
      throw Object.assign(
        new Error(`Cannot start GPS simulation on a ${shipment.currentStatus} shipment.`),
        { statusCode: 400 }
      );
    }

    // Ensure route geometry exists
    if (!shipment.route?.geometry || shipment.route.geometry.length < 2) {
      const built = await buildRouteGeometry(
        { ...shipment.origin.coordinates, city: shipment.origin.city },
        { ...shipment.destination.coordinates, city: shipment.destination.city }
      );
      shipment.route = built;
    }

    // If not yet dispatched, automatically advance through dispatch into In Transit
    if (
      ['Order Created', 'Confirmed', 'Packed', 'Ready for Dispatch'].includes(
        shipment.currentStatus
      )
    ) {
      shipment.currentStatus = 'In Transit';
      shipment.statusHistory.push({
        status: 'In Transit',
        timestamp: new Date(),
        location: `${shipment.origin.city}, ${shipment.origin.state}`,
        coordinates: shipment.origin.coordinates,
        updatedBy: 'GPS Simulation Service (DEMO)',
        updatedByRole: 'system',
        notes: 'DEMO / SIMULATED GPS tracking activated',
      });
    } else if (shipment.currentStatus === 'Dispatched') {
      shipment.currentStatus = 'In Transit';
      shipment.statusHistory.push({
        status: 'In Transit',
        timestamp: new Date(),
        location: `${shipment.origin.city}, ${shipment.origin.state}`,
        coordinates: shipment.currentLocation
          ? { lat: shipment.currentLocation.lat, lng: shipment.currentLocation.lng }
          : shipment.origin.coordinates,
        updatedBy: 'GPS Simulation Service (DEMO)',
        updatedByRole: 'system',
        notes: 'Entered transit via simulated route engine',
      });
    }

    const intervalMs = Math.max(
      800,
      Math.min(10000, options.intervalMs || shipment.simulationState?.intervalMs || env.simulationDefaultIntervalMs)
    );
    const speedMultiplier = Math.max(1, Math.min(10, options.speedMultiplier || 1));

    const currentIdx =
      shipment.simulationState?.waypointIndex &&
      shipment.simulationState.waypointIndex < shipment.route.geometry.length - 1
        ? shipment.simulationState.waypointIndex
        : 0;

    shipment.trackingMode = 'simulated';
    shipment.simulationState = {
      active: true,
      paused: false,
      waypointIndex: currentIdx,
      intervalMs,
      speedMultiplier,
      progressPercent: Math.round(
        (currentIdx / Math.max(1, shipment.route.geometry.length - 1)) * 100
      ),
    };

    await shipment.save();
    this.scheduleTimer(shipment._id.toString(), intervalMs);

    emitShipmentEvent('simulation:stateChanged', shipment, {
      simulationState: shipment.simulationState,
      trackingMode: shipment.trackingMode,
    });
    emitShipmentEvent('shipment:statusUpdated', shipment);

    return shipment;
  }

  public async pauseSimulation(idOrShipmentId: string): Promise<IShipment> {
    const shipment = await this.findShipment(idOrShipmentId);
    if (!shipment) {
      throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
    }

    this.clearTimer(shipment._id.toString());
    shipment.simulationState.paused = true;
    await shipment.save();

    emitShipmentEvent('simulation:stateChanged', shipment, {
      simulationState: shipment.simulationState,
    });
    return shipment;
  }

  public async resumeSimulation(idOrShipmentId: string): Promise<IShipment> {
    const shipment = await this.findShipment(idOrShipmentId);
    if (!shipment) {
      throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
    }
    if (shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled') {
      throw Object.assign(new Error('Cannot resume simulation on terminal shipment'), { statusCode: 400 });
    }

    shipment.trackingMode = 'simulated';
    shipment.simulationState.active = true;
    shipment.simulationState.paused = false;
    await shipment.save();

    this.scheduleTimer(shipment._id.toString(), shipment.simulationState.intervalMs || 2500);
    emitShipmentEvent('simulation:stateChanged', shipment, {
      simulationState: shipment.simulationState,
    });
    return shipment;
  }

  public async stopSimulation(idOrShipmentId: string): Promise<IShipment> {
    const shipment = await this.findShipment(idOrShipmentId);
    if (!shipment) {
      throw Object.assign(new Error('Shipment not found'), { statusCode: 404 });
    }

    this.clearTimer(shipment._id.toString());
    shipment.simulationState.active = false;
    shipment.simulationState.paused = false;
    if (shipment.trackingMode === 'simulated') {
      shipment.trackingMode = 'none';
    }
    await shipment.save();

    emitShipmentEvent('simulation:stateChanged', shipment, {
      simulationState: shipment.simulationState,
      trackingMode: shipment.trackingMode,
    });
    return shipment;
  }

  public stopAll(): void {
    for (const [id, entry] of this.timers.entries()) {
      clearInterval(entry.timer);
      this.timers.delete(id);
    }
  }

  private scheduleTimer(shipmentObjectId: string, intervalMs: number): void {
    this.clearTimer(shipmentObjectId);
    const timer = setInterval(() => {
      void this.tick(shipmentObjectId);
    }, intervalMs);
    this.timers.set(shipmentObjectId, { timer, shipmentObjectId });
  }

  private clearTimer(shipmentObjectId: string): void {
    const existing = this.timers.get(shipmentObjectId);
    if (existing) {
      clearInterval(existing.timer);
      this.timers.delete(shipmentObjectId);
    }
  }

  private async tick(shipmentObjectId: string): Promise<void> {
    try {
      const shipment = await Shipment.findById(shipmentObjectId);
      if (
        !shipment ||
        !shipment.simulationState.active ||
        shipment.simulationState.paused ||
        shipment.trackingMode !== 'simulated' ||
        shipment.currentStatus === 'Delivered' ||
        shipment.currentStatus === 'Cancelled'
      ) {
        this.clearTimer(shipmentObjectId);
        return;
      }

      const geometry = shipment.route.geometry;
      if (!geometry || geometry.length < 2) {
        this.clearTimer(shipmentObjectId);
        return;
      }

      const step = Math.max(1, shipment.simulationState.speedMultiplier || 1);
      const prevIdx = shipment.simulationState.waypointIndex || 0;
      const nextIdx = Math.min(geometry.length - 1, prevIdx + step);

      const prevCoord = { lat: geometry[prevIdx][0], lng: geometry[prevIdx][1] };
      const nextCoord = { lat: geometry[nextIdx][0], lng: geometry[nextIdx][1] };
      const heading =
        prevIdx === nextIdx
          ? shipment.currentLocation?.heading ?? 90
          : calculateHeading(prevCoord, nextCoord);

      const simulatedSpeedKmh = Number((64 + Math.random() * 14).toFixed(1));
      const now = new Date();
      const progressPercent = Math.round((nextIdx / (geometry.length - 1)) * 100);

      shipment.currentLocation = {
        lat: nextCoord.lat,
        lng: nextCoord.lng,
        accuracy: 12,
        speed: simulatedSpeedKmh,
        heading,
        source: 'simulated',
        label:
          progressPercent >= 95
            ? `Approaching ${shipment.destination.city}, ${shipment.destination.state} (DEMO)`
            : `En route to ${shipment.destination.city} • ${progressPercent}% (DEMO)`,
        lastUpdated: now,
      };

      shipment.locationHistory.push({
        lat: nextCoord.lat,
        lng: nextCoord.lng,
        accuracy: 12,
        speed: simulatedSpeedKmh,
        heading,
        source: 'simulated',
        timestamp: now,
      });

      // Keep locationHistory bounded reasonably for document size while preserving full trail
      if (shipment.locationHistory.length > 250) {
        shipment.locationHistory = shipment.locationHistory.slice(-250);
      }

      shipment.simulationState.waypointIndex = nextIdx;
      shipment.simulationState.progressPercent = progressPercent;

      // Update checkpoints when vehicle passes within 8km
      for (const cp of shipment.route.checkpoints || []) {
        if (!cp.reached && haversineKm(nextCoord, { lat: cp.lat, lng: cp.lng }) <= 8) {
          cp.reached = true;
          cp.reachedAt = now;
        }
      }

      // Dynamically recalculate ETA based on remaining route distance (unless explicitly Delayed)
      let remainingKm = 0;
      for (let i = nextIdx; i < geometry.length - 1; i++) {
        remainingKm += haversineKm(
          { lat: geometry[i][0], lng: geometry[i][1] },
          { lat: geometry[i + 1][0], lng: geometry[i + 1][1] }
        );
      }
      const remainingMinutes = Math.max(2, Math.round((remainingKm / 68) * 60));
      if (shipment.delayStatus !== 'Delayed') {
        shipment.estimatedDelivery = new Date(now.getTime() + remainingMinutes * 60000);
      }

      // Automatic checkpoint / out-for-delivery progression during simulation
      let statusChanged = false;
      if (progressPercent >= 85 && progressPercent < 100 && shipment.currentStatus === 'In Transit') {
        shipment.currentStatus = 'Out for Delivery';
        shipment.statusHistory.push({
          status: 'Out for Delivery',
          timestamp: now,
          location: `${shipment.destination.city} Local Corridor (DEMO)`,
          coordinates: nextCoord,
          updatedBy: 'GPS Simulation Service (DEMO)',
          updatedByRole: 'system',
          notes: 'Vehicle entered final delivery corridor',
        });
        statusChanged = true;
      }

      // Reached final destination waypoint
      if (nextIdx >= geometry.length - 1) {
        shipment.currentStatus = 'Delivered';
        shipment.actualDelivery = now;
        shipment.estimatedDelivery = now;
        shipment.simulationState.active = false;
        shipment.simulationState.paused = false;
        shipment.trackingMode = 'none';
        shipment.currentLocation.label = `Delivered at ${shipment.destination.name} (DEMO)`;
        shipment.statusHistory.push({
          status: 'Delivered',
          timestamp: now,
          location: `${shipment.destination.name}, ${shipment.destination.city}`,
          coordinates: nextCoord,
          updatedBy: 'GPS Simulation Service (DEMO)',
          updatedByRole: 'system',
          notes: 'Simulated route completed — shipment delivered',
        });

        await evaluateAndHandleDelay(shipment, { save: false });
        await shipment.save();
        this.clearTimer(shipmentObjectId);

        emitShipmentEvent('shipment:locationUpdated', shipment);
        emitShipmentEvent('shipment:delivered', shipment);
        emitShipmentEvent('simulation:stateChanged', shipment, {
          simulationState: shipment.simulationState,
        });

        await createAndEmitNotification({
          title: 'Shipment Delivered',
          shipment,
          description: `${shipment.shipmentId} (${shipment.trackingNumber}) delivered to ${shipment.destination.name}.`,
          eventType: 'shipment:delivered',
          severity: 'success',
        });
        return;
      }

      await evaluateAndHandleDelay(shipment, { save: false });
      await shipment.save();

      emitShipmentEvent('shipment:locationUpdated', shipment, {
        isSimulated: true,
        progressPercent,
        remainingKm: Number(remainingKm.toFixed(1)),
      });
      emitShipmentEvent('shipment:etaUpdated', shipment, {
        estimatedDelivery: shipment.estimatedDelivery,
        delayStatus: shipment.delayStatus,
      });
      if (statusChanged) {
        emitShipmentEvent('shipment:statusUpdated', shipment);
        await createAndEmitNotification({
          title: `Status: ${shipment.currentStatus}`,
          shipment,
          description: `${shipment.shipmentId} is now ${shipment.currentStatus} approaching ${shipment.destination.city}.`,
          eventType: 'shipment:statusUpdated',
          severity: 'info',
        });
      }
    } catch (err) {
      console.error(`[Simulation] Error ticking shipment ${shipmentObjectId}:`, err);
    }
  }

  private async findShipment(idOrShipmentId: string): Promise<IShipment | null> {
    if (/^[0-9a-fA-F]{24}$/.test(idOrShipmentId)) {
      const byId = await Shipment.findById(idOrShipmentId);
      if (byId) return byId;
    }
    return Shipment.findOne({ shipmentId: idOrShipmentId });
  }
}

export const gpsSimulationService = new GpsSimulationService();
