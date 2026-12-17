import { Router } from 'express';
import { Notification } from '../models/Notification';
import { Shipment } from '../models/Shipment';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

async function getAssignedShipmentIds(driverId?: string): Promise<string[]> {
  if (!driverId) return [];
  const rows = await Shipment.find({ 'driver.driverId': driverId })
    .select('shipmentId')
    .lean();
  return rows.map((r) => r.shipmentId);
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '40'), 10)));
    const unreadOnly = req.query.unreadOnly === 'true';

    const baseScope: Record<string, any> = {};
    if (req.user?.role === 'driver') {
      const assignedIds = await getAssignedShipmentIds(req.user.driverId);
      baseScope.shipmentId = { $in: assignedIds };
    }

    const filter = unreadOnly ? { ...baseScope, read: false } : baseScope;
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ timestamp: -1 }).limit(limit).lean(),
      Notification.countDocuments({ ...baseScope, read: false }),
    ]);

    res.json({
      success: true,
      data: {
        notifications,
        unreadCount,
      },
    });
  })
);

router.patch(
  '/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const scope: Record<string, any> = { read: false };
    if (req.user?.role === 'driver') {
      const assignedIds = await getAssignedShipmentIds(req.user.driverId);
      scope.shipmentId = { $in: assignedIds };
    }
    await Notification.updateMany(scope, { $set: { read: true } });
    res.json({
      success: true,
      data: { message: 'Notifications marked as read', unreadCount: 0 },
    });
  })
);

router.patch(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const query: Record<string, any> = /^[0-9a-fA-F]{24}$/.test(id)
      ? { _id: id }
      : { notificationId: id };

    if (req.user?.role === 'driver') {
      const assignedIds = await getAssignedShipmentIds(req.user.driverId);
      query.shipmentId = { $in: assignedIds };
    }

    const notification = await Notification.findOneAndUpdate(
      query,
      { $set: { read: true } },
      { new: true }
    );

    if (!notification) {
      res.status(404).json({ success: false, error: 'Notification not found' });
      return;
    }

    const unreadScope: Record<string, any> = { read: false };
    if (req.user?.role === 'driver') {
      const assignedIds = await getAssignedShipmentIds(req.user.driverId);
      unreadScope.shipmentId = { $in: assignedIds };
    }
    const unreadCount = await Notification.countDocuments(unreadScope);
    res.json({
      success: true,
      data: { notification, unreadCount },
    });
  })
);

export default router;

