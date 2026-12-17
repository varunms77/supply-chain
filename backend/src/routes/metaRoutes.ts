import { Router } from 'express';
import { z } from 'zod';
import { Supplier } from '../models/Supplier';
import { Warehouse } from '../models/Warehouse';
import { Vehicle } from '../models/Vehicle';
import { Driver } from '../models/Driver';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { getDelayConfig, updateDelayConfig } from '../services/delayDetectionService';
import { seedDatabase } from '../scripts/seedData';
import { getDatabaseMode } from '../config/database';

const router = Router();

router.get(
  '/resources',
  requireAuth,
  requireRole('admin', 'dispatcher', 'warehouse_operator'),
  asyncHandler(async (req, res) => {
    const [suppliers, warehouses, vehicles, drivers] = await Promise.all([
      Supplier.findAll(),
      Warehouse.findAll(),
      Vehicle.findAll(),
      Driver.findAll(),
    ]);

    const safeWarehouses =
      req.user?.role === 'warehouse_operator'
        ? warehouses.filter((w) => (req.user!.warehouseIds || []).includes(w.warehouseId))
        : warehouses;
    const safeSuppliers =
      req.user?.role === 'admin'
        ? suppliers
        : suppliers.map(({ email: _e, ...rest }) => rest);
    const safeDrivers =
      req.user?.role === 'admin'
        ? drivers
        : drivers.map(({ licenseNumber: _l, ...rest }) => rest);

    res.json({
      success: true,
      data: {
        suppliers: safeSuppliers,
        warehouses: safeWarehouses,
        vehicles,
        drivers: safeDrivers,
      },
    });
  })
);

router.get(
  '/delay-config',
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: {
        ...getDelayConfig(),
        dbMode: getDatabaseMode(),
      },
    });
  })
);

const delayConfigSchema = z.object({
  atRiskThresholdMinutes: z.number().min(0).max(480).optional(),
  delayThresholdMinutes: z.number().min(0).max(480).optional(),
});

router.patch(
  '/delay-config',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const parsed = delayConfigSchema.parse(req.body);
    const updated = updateDelayConfig(parsed);
    res.json({ success: true, data: updated });
  })
);

router.post(
  '/demo/reset',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const summary = await seedDatabase({ forceReset: true });
    res.json({
      success: true,
      data: {
        message: 'Dunder Mifflin demo dataset reset successfully.',
        ...summary,
      },
    });
  })
);

export default router;
