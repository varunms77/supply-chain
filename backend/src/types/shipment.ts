export const STANDARD_STATUSES = [
  'Order Created',
  'Confirmed',
  'Packed',
  'Ready for Dispatch',
  'Dispatched',
  'In Transit',
  'Arrived at Checkpoint',
  'Out for Delivery',
  'Delivered',
] as const;

export const EXCEPTION_STATUSES = [
  'Delayed',
  'On Hold',
  'Failed Delivery',
  'Cancelled',
] as const;

export const ALL_SHIPMENT_STATUSES = [
  ...STANDARD_STATUSES,
  ...EXCEPTION_STATUSES,
] as const;

export type StandardStatus = (typeof STANDARD_STATUSES)[number];
export type ExceptionStatus = (typeof EXCEPTION_STATUSES)[number];
export type ShipmentStatus = (typeof ALL_SHIPMENT_STATUSES)[number];

export type DelayStatus = 'On Time' | 'At Risk' | 'Delayed' | 'Delivered';
export type TrackingMode = 'none' | 'real_gps' | 'simulated';
export type LocationSource = 'real_gps' | 'simulated' | 'checkpoint' | 'origin';
export type DeliveryPriority = 'standard' | 'express' | 'critical';
export type UserRole = 'admin' | 'dispatcher' | 'warehouse_operator' | 'driver';

export const TERMINAL_STATUSES: ShipmentStatus[] = ['Delivered', 'Cancelled'];

/**
 * Allowed forward and exception transitions per current status.
 * Terminal states ('Delivered', 'Cancelled') cannot transition back unless an
 * authorized admin performs an explicit correction workflow (`isCorrection: true`).
 */
export const VALID_STATUS_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  'Order Created': ['Confirmed', 'On Hold', 'Cancelled'],
  Confirmed: ['Packed', 'On Hold', 'Cancelled'],
  Packed: ['Ready for Dispatch', 'On Hold', 'Cancelled'],
  'Ready for Dispatch': ['Dispatched', 'On Hold', 'Cancelled'],
  Dispatched: ['In Transit', 'Delayed', 'On Hold', 'Cancelled'],
  'In Transit': ['Arrived at Checkpoint', 'Out for Delivery', 'Delayed', 'On Hold', 'Delivered'],
  'Arrived at Checkpoint': ['In Transit', 'Out for Delivery', 'Delayed', 'On Hold'],
  'Out for Delivery': ['Delivered', 'Failed Delivery', 'Delayed', 'On Hold'],
  Delivered: [],
  Delayed: ['In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'On Hold', 'Failed Delivery'],
  'On Hold': [
    'Confirmed',
    'Packed',
    'Ready for Dispatch',
    'Dispatched',
    'In Transit',
    'Arrived at Checkpoint',
    'Out for Delivery',
    'Cancelled',
  ],
  'Failed Delivery': ['Out for Delivery', 'In Transit', 'On Hold', 'Cancelled', 'Delivered'],
  Cancelled: [],
};

export function validateStatusTransition(
  currentStatus: ShipmentStatus,
  nextStatus: ShipmentStatus,
  options: { isCorrection?: boolean; userRole?: UserRole; correctionReason?: string } = {}
): { valid: boolean; reason?: string } {
  if (currentStatus === nextStatus) {
    return { valid: false, reason: `Shipment is already in status "${currentStatus}".` };
  }

  if (TERMINAL_STATUSES.includes(currentStatus)) {
    if (!options.isCorrection) {
      return {
        valid: false,
        reason: `Cannot transition from terminal status "${currentStatus}" to "${nextStatus}" without an authorized Admin Correction workflow.`,
      };
    }
    if (options.userRole !== 'admin') {
      return {
        valid: false,
        reason: 'Only an Administrator can authorize a status correction from a terminal state.',
      };
    }
    if (!options.correctionReason || options.correctionReason.trim().length < 5) {
      return {
        valid: false,
        reason: 'A correction reason (at least 5 characters) is required to override a terminal status.',
      };
    }
    return { valid: true };
  }

  const allowed = VALID_STATUS_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Invalid transition from "${currentStatus}" to "${nextStatus}". Allowed next states: ${allowed.join(', ') || 'None'}.`,
    };
  }

  return { valid: true };
}
