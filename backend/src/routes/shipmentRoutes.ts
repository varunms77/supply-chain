import { Router } from 'express';
import { z } from 'zod';
import { Shipment } from '../models/Shipment';
import { ALL_SHIPMENT_STATUSES, ShipmentStatus } from '../types/shipment';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { publicTrackingRateLimiter } from '../middleware/rateLimiter';
import { toPublicShipment, toShipmentForRole } from '../utils/sanitizers';
import {
  createShipment,
  findShipmentByIdentifier,
  getDashboardStats,
  updateShipmentEta,
  updateShipmentLocation,
  updateShipmentStatus,
} from '../services/shipmentService';
import { gpsSimulationService } from '../services/gpsSimulationService';

const router = Router();

/**
 * PUBLIC CUSTOMER TRACKING ENDPOINT
 * Strictly rate-limited and returns sanitized shipment information only.
 */
router.get(
  '/tracking/:trackingNumber',
  publicTrackingRateLimiter,
  asyncHandler(async (req, res) => {
    const trackingNumber = String(req.params.trackingNumber || '').trim().toUpperCase();
    if (!trackingNumber || trackingNumber.length < 4) {
      res.status(400).json({ success: false, error: 'Valid tracking number is required.' });
      return;
    }

    const shipment = await Shipment.findOne({ trackingNumber }).lean();
    if (!shipment) {
      res.status(404).json({
        success: false,
        error: `No shipment found with tracking number "${trackingNumber}".`,
      });
      return;
    }

    res.json({
      success: true,
      data: { shipment: toPublicShipment(shipment) },
    });
  })
);

/**
 * DASHBOARD LIVE STATISTICS
 */
router.get(
  '/stats',
  requireAuth,
  asyncHandler(async (req, res) => {
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
    const driverId =
      req.user!.role === 'driver' ? req.user!.driverId || '__NONE__' : undefined;
    const stats = await getDashboardStats({ dateFrom, dateTo, driverId });
    res.json({ success: true, data: stats });
  })
);

/**
 * LIST SHIPMENTS WITH FILTERS, SEARCH, SORTING, PAGINATION
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
    const status = req.query.status ? String(req.query.status) : '';
    const supplier = req.query.supplier ? String(req.query.supplier) : '';
    const destination = req.query.destination ? String(req.query.destination) : '';
    const delayStatus = req.query.delayStatus ? String(req.query.delayStatus) : '';
    const search = req.query.search ? String(req.query.search).trim() : '';
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : '';
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : '';
    const sortBy = String(req.query.sortBy || 'updatedAt');
    const sortOrder = String(req.query.sortOrder || 'desc') === 'asc' ? 1 : -1;

    const filter: Record<string, any> = {};

    // Drivers only see shipments assigned to them
    if (req.user!.role === 'driver') {
      filter['driver.driverId'] = req.user!.driverId || '__NONE__';
    }

    if (status && status !== 'ALL') {
      filter.currentStatus = status;
    }
    if (delayStatus && delayStatus !== 'ALL') {
      filter.delayStatus = delayStatus;
    }
    if (supplier && supplier !== 'ALL') {
      filter['supplier.name'] = supplier;
    }
    if (destination && destination !== 'ALL') {
      filter['destination.city'] = destination;
    }
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) filter.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { shipmentId: regex },
        { trackingNumber: regex },
        { orderReference: regex },
        { 'product.name': regex },
        { 'destination.city': regex },
        { 'destination.name': regex },
        { 'vehicle.registration': regex },
      ];
    }

    const allowedSortFields: Record<string, string> = {
      eta: 'estimatedDelivery',
      estimatedDelivery: 'estimatedDelivery',
      expectedDelivery: 'expectedDelivery',
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
      shipmentId: 'shipmentId',
    };
    const sortField = allowedSortFields[sortBy] || 'updatedAt';

    const [shipments, total] = await Promise.all([
      Shipment.find(filter)
        .sort({ [sortField]: sortOrder })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Shipment.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        shipments: shipments.map((s) => toShipmentForRole(s, req.user!.role)),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  })
);

/**
 * CREATE SHIPMENT
 */
const createShipmentSchema = z.object({
  orderReference: z.string().min(2),
  product: z.object({
    name: z.string().min(2),
    category: z.string().min(2),
    paperType: z.string().min(2),
    sku: z.string().optional(),
  }),
  quantity: z.number().int().positive(),
  unit: z.string().min(1).default('boxes'),
  priority: z.enum(['standard', 'express', 'critical']).default('standard'),
  supplierId: z.string().optional(),
  supplierName: z.string().optional(),
  supplierContact: z.string().optional(),
  supplierPhone: z.string().optional(),
  supplierEmail: z.string().optional(),
  originWarehouseId: z.string().optional(),
  originName: z.string().optional(),
  originCity: z.string().optional(),
  originState: z.string().optional(),
  originAddress: z.string().optional(),
  originLat: z.number().min(-90).max(90).optional(),
  originLng: z.number().min(-180).max(180).optional(),
  destinationWarehouseId: z.string().optional(),
  destinationName: z.string().optional(),
  destinationType: z.enum(['warehouse', 'customer']).optional(),
  destinationCity: z.string().optional(),
  destinationState: z.string().optional(),
  destinationAddress: z.string().optional(),
  destinationContact: z.string().optional(),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  vehicleRegistration: z.string().min(2),
  vehicleType: z.string().optional(),
  driverName: z.string().min(2),
  driverPhone: z.string().min(5),
  driverLicense: z.string().optional(),
  dispatchDate: z.string().min(4),
  expectedDelivery: z.string().min(4),
  internalNotes: z.string().optional(),
});

router.post(
  '/',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const parsed = createShipmentSchema.parse(req.body);
    const shipment = await createShipment(parsed, {
      name: req.user!.name,
      role: req.user!.role,
    });
    res.status(201).json({
      success: true,
      data: { shipment: toShipmentForRole(shipment, req.user!.role) },
    });
  })
);

/**
 * GET SHIPMENT DETAILS
 */
router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const shipment = await findShipmentByIdentifier(String(req.params.id));
    if (!shipment) {
      res.status(404).json({ success: false, error: 'Shipment not found.' });
      return;
    }
    if (
      req.user!.role === 'driver' &&
      shipment.driver?.driverId !== req.user!.driverId
    ) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: drivers can only view shipments assigned to them.',
      });
      return;
    }
    res.json({
      success: true,
      data: { shipment: toShipmentForRole(shipment, req.user!.role) },
    });
  })
);

/**
 * GET SHIPMENT EVENT HISTORY
 */
router.get(
  '/:id/history',
  requireAuth,
  asyncHandler(async (req, res) => {
    const shipment = await findShipmentByIdentifier(String(req.params.id));
    if (!shipment) {
      res.status(404).json({ success: false, error: 'Shipment not found.' });
      return;
    }
    if (
      req.user!.role === 'driver' &&
      shipment.driver?.driverId !== req.user!.driverId
    ) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: drivers can only view history for shipments assigned to them.',
      });
      return;
    }
    const projected = toShipmentForRole(shipment, req.user!.role);
    res.json({
      success: true,
      data: {
        shipmentId: projected.shipmentId,
        trackingNumber: projected.trackingNumber,
        statusHistory: projected.statusHistory,
        locationHistory: projected.locationHistory,
      },
    });
  })
);

/**
 * UPDATE SHIPMENT STATUS
 */
const statusUpdateSchema = z.object({
  status: z.enum(ALL_SHIPMENT_STATUSES),
  location: z.string().optional(),
  notes: z.string().optional(),
  isCorrection: z.boolean().optional(),
  correctionReason: z.string().optional(),
  delayReason: z.string().optional(),
});

router.patch(
  '/:id/status',
  requireAuth,
  requireRole('admin', 'dispatcher', 'driver'),
  asyncHandler(async (req, res) => {
    const parsed = statusUpdateSchema.parse(req.body);

    // Drivers can update active transit/delivery milestones ONLY on their assigned shipments
    if (req.user!.role === 'driver') {
      const target = await findShipmentByIdentifier(String(req.params.id));
      if (!target) {
        res.status(404).json({ success: false, error: 'Shipment not found.' });
        return;
      }
      if (target.driver?.driverId !== req.user!.driverId) {
        res.status(403).json({
          success: false,
          error: 'Drivers can only update status for shipments assigned to them.',
        });
        return;
      }
      const driverAllowed: ShipmentStatus[] = [
        'In Transit',
        'Arrived at Checkpoint',
        'Out for Delivery',
        'Delivered',
        'Failed Delivery',
        'Delayed',
      ];
      if (!driverAllowed.includes(parsed.status)) {
        res.status(403).json({
          success: false,
          error: `Drivers cannot transition shipment to "${parsed.status}".`,
        });
        return;
      }
    }

    const shipment = await updateShipmentStatus(String(req.params.id), parsed, {
      name: req.user!.name,
      role: req.user!.role,
    });
    res.json({
      success: true,
      data: { shipment: toShipmentForRole(shipment, req.user!.role) },
    });
  })
);

/**
 * UPDATE GPS COORDINATES (Mode A Real GPS or manual checkpoint)
 */
const locationUpdateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).optional(),
  speed: z.number().min(0).optional(),
  heading: z.number().min(0).max(360).optional(),
  source: z.enum(['real_gps', 'simulated', 'checkpoint', 'origin']).optional(),
  label: z.string().optional(),
});

router.patch(
  '/:id/location',
  requireAuth,
  requireRole('admin', 'dispatcher', 'driver'),
  asyncHandler(async (req, res) => {
    const parsed = locationUpdateSchema.parse(req.body);

    // Drivers may only push real GPS for their assigned shipments unless no driverId bound
    if (req.user!.role === 'driver' && req.user!.driverId) {
      const target = await findShipmentByIdentifier(String(req.params.id));
      if (!target) {
        res.status(404).json({ success: false, error: 'Shipment not found.' });
        return;
      }
      if (target.driver.driverId !== req.user!.driverId) {
        res.status(403).json({
          success: false,
          error: 'Drivers can only update GPS location for shipments assigned to them.',
        });
        return;
      }
    }

    const shipment = await updateShipmentLocation(String(req.params.id), parsed, {
      name: req.user!.name,
      role: req.user!.role,
    });
    res.json({
      success: true,
      data: { shipment: toShipmentForRole(shipment, req.user!.role) },
    });
  })
);

/**
 * UPDATE ESTIMATED ARRIVAL (ETA)
 */
const etaUpdateSchema = z.object({
  estimatedDelivery: z.string().min(4),
  reason: z.string().optional(),
});

router.patch(
  '/:id/eta',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const parsed = etaUpdateSchema.parse(req.body);
    const shipment = await updateShipmentEta(String(req.params.id), parsed, {
      name: req.user!.name,
      role: req.user!.role,
    });
    res.json({ success: true, data: { shipment: toShipmentForRole(shipment, req.user!.role) } });
  })
);

/**
 * SIMULATION CONTROLS (MODE B - CLEARLY LABELED DEMO / SIMULATED)
 */
router.post(
  '/:id/simulation/start',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const intervalMs = req.body?.intervalMs ? Number(req.body.intervalMs) : undefined;
    const speedMultiplier = req.body?.speedMultiplier ? Number(req.body.speedMultiplier) : undefined;
    const shipment = await gpsSimulationService.startSimulation(String(req.params.id), {
      intervalMs,
      speedMultiplier,
    });
    res.json({ success: true, data: { shipment: toShipmentForRole(shipment, req.user!.role) } });
  })
);

router.post(
  '/:id/simulation/pause',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const shipment = await gpsSimulationService.pauseSimulation(String(req.params.id));
    res.json({ success: true, data: { shipment: toShipmentForRole(shipment, req.user!.role) } });
  })
);

router.post(
  '/:id/simulation/resume',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const shipment = await gpsSimulationService.resumeSimulation(String(req.params.id));
    res.json({ success: true, data: { shipment: toShipmentForRole(shipment, req.user!.role) } });
  })
);

router.post(
  '/:id/simulation/stop',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const shipment = await gpsSimulationService.stopSimulation(String(req.params.id));
    res.json({ success: true, data: { shipment: toShipmentForRole(shipment, req.user!.role) } });
  })
);

/**
 * DEMO ACTION: TRIGGER DELAY ON A SHIPMENT
 */
router.post(
  '/:id/demo/trigger-delay',
  requireAuth,
  requireRole('admin', 'dispatcher'),
  asyncHandler(async (req, res) => {
    const shipment = await findShipmentByIdentifier(String(req.params.id));
    if (!shipment) {
      res.status(404).json({ success: false, error: 'Shipment not found.' });
      return;
    }
    if (shipment.currentStatus === 'Delivered' || shipment.currentStatus === 'Cancelled') {
      res.status(400).json({
        success: false,
        error: `Cannot trigger delay on a ${shipment.currentStatus} shipment.`,
      });
      return;
    }

    const delayMinutes = Math.max(15, Number(req.body?.delayMinutes || 75));
    const reason = String(
      req.body?.reason || 'I-80 Interstate Congestion & Weather Advisory (Demo Scenario)'
    );
    const baseTime = Math.max(
      shipment.expectedDelivery.getTime(),
      Date.now()
    );
    const newEta = new Date(baseTime + delayMinutes * 60000);

    const updated = await updateShipmentEta(
      shipment._id.toString(),
      {
        estimatedDelivery: newEta.toISOString(),
        reason,
      },
      { name: req.user!.name, role: req.user!.role }
    );

    res.json({ success: true, data: { shipment: toShipmentForRole(updated, req.user!.role) } });
  })
);

export default router;
