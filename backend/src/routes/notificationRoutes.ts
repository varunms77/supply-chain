import { Router } from 'express';
import { Notification } from '../models/Notification';
import { Shipment } from '../models/Shipment';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '40'), 10)));
    const unreadOnly = req.query.unreadOnly === 'true';

    const shipmentIds =
      req.user?.role === 'driver'
        ? await Shipment.getAssignedShipmentIds(req.user.driverId)
        : undefined;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ shipmentIds, read: unreadOnly ? false : undefined }, limit),
      Notification.countUnread(shipmentIds),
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
    const shipmentIds =
      req.user?.role === 'driver'
        ? await Shipment.getAssignedShipmentIds(req.user.driverId)
        : undefined;

    await Notification.markAllRead(shipmentIds);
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
    const shipmentIds =
      req.user?.role === 'driver'
        ? await Shipment.getAssignedShipmentIds(req.user.driverId)
        : undefined;

    const notification = await Notification.markOneRead(id, shipmentIds);
    if (!notification) {
      res.status(404).json({ success: false, error: 'Notification not found' });
      return;
    }

    const unreadCount = await Notification.countUnread(shipmentIds);
    res.json({
      success: true,
      data: { notification, unreadCount },
    });
  })
);

export default router;
