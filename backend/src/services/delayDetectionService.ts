import { env } from '../config/env';
import { IShipment } from '../models/Shipment';
import { DelayStatus } from '../types/shipment';
import { createAndEmitNotification } from './notificationService';
import { emitShipmentEvent } from './socketService';

export interface DelayConfig {
  atRiskThresholdMinutes: number;
  delayThresholdMinutes: number;
}

const delayConfig: DelayConfig = {
  atRiskThresholdMinutes: env.atRiskThresholdMinutes,
  delayThresholdMinutes: env.delayThresholdMinutes,
};

export function getDelayConfig(): DelayConfig {
  return { ...delayConfig };
}

export function updateDelayConfig(next: Partial<DelayConfig>): DelayConfig {
  if (typeof next.atRiskThresholdMinutes === 'number' && next.atRiskThresholdMinutes >= 0) {
    delayConfig.atRiskThresholdMinutes = next.atRiskThresholdMinutes;
  }
  if (typeof next.delayThresholdMinutes === 'number' && next.delayThresholdMinutes >= 0) {
    delayConfig.delayThresholdMinutes = next.delayThresholdMinutes;
  }
  return getDelayConfig();
}

export function computeDelayEvaluation(shipment: IShipment): {
  delayStatus: DelayStatus;
  delayMinutes: number;
} {
  if (shipment.currentStatus === 'Delivered') {
    const actual = shipment.actualDelivery || new Date();
    const diffMin = Math.round(
      (actual.getTime() - shipment.expectedDelivery.getTime()) / 60000
    );
    return {
      delayStatus: 'Delivered',
      delayMinutes: Math.max(0, diffMin),
    };
  }

  if (shipment.currentStatus === 'Cancelled') {
    return { delayStatus: 'On Time', delayMinutes: 0 };
  }

  const now = new Date();
  const effectiveArrival =
    shipment.estimatedDelivery.getTime() > now.getTime()
      ? shipment.estimatedDelivery
      : now;

  const etaDiffMin = Math.round(
    (effectiveArrival.getTime() - shipment.expectedDelivery.getTime()) / 60000
  );

  // Explicit Delayed status or ETA exceeds expected delivery + configured tolerance
  if (
    shipment.currentStatus === 'Delayed' ||
    shipment.currentStatus === 'Failed Delivery' ||
    etaDiffMin > delayConfig.delayThresholdMinutes
  ) {
    return {
      delayStatus: 'Delayed',
      delayMinutes: Math.max(1, etaDiffMin),
    };
  }

  // At Risk: ETA is within the configured risk buffer right before expectedDelivery
  // and the shipment is not yet nearly complete (< 90% progress), OR On Hold while en route.
  const progress = shipment.simulationState?.progressPercent ?? 0;
  if (
    shipment.currentStatus === 'On Hold' ||
    (etaDiffMin >= -delayConfig.atRiskThresholdMinutes && progress < 90)
  ) {
    return {
      delayStatus: 'At Risk',
      delayMinutes: 0,
    };
  }

  return {
    delayStatus: 'On Time',
    delayMinutes: 0,
  };
}

/**
 * Evaluates delay status, persists changes on the shipment document (caller saves or we save),
 * and emits `shipment:delayed` + persistent notification when newly delayed or worsened.
 */
export async function evaluateAndHandleDelay(
  shipment: IShipment,
  options: { save?: boolean; reason?: string } = {}
): Promise<{ changed: boolean; delayStatus: DelayStatus; delayMinutes: number }> {
  const prevStatus = shipment.delayStatus;
  const prevMinutes = shipment.delayMinutes;
  const next = computeDelayEvaluation(shipment);

  shipment.delayStatus = next.delayStatus;
  shipment.delayMinutes = next.delayMinutes;
  if (options.reason) {
    shipment.delayReason = options.reason;
  }

  if (options.save) {
    await shipment.save();
  }

  const newlyDelayed = next.delayStatus === 'Delayed' && prevStatus !== 'Delayed';
  const significantlyWorsened =
    next.delayStatus === 'Delayed' && next.delayMinutes - prevMinutes >= 15;
  const newlyAtRisk = next.delayStatus === 'At Risk' && prevStatus === 'On Time';

  if (newlyDelayed || significantlyWorsened) {
    emitShipmentEvent('shipment:delayed', shipment, {
      delayMinutes: next.delayMinutes,
      delayStatus: next.delayStatus,
      reason: shipment.delayReason || 'Estimated arrival exceeds scheduled delivery window',
    });

    await createAndEmitNotification({
      title: `Shipment Delayed (+${next.delayMinutes}m)`,
      shipment,
      description: `${shipment.shipmentId} (${shipment.trackingNumber}) to ${shipment.destination.city} is delayed by ${next.delayMinutes} minutes.${shipment.delayReason ? ` Reason: ${shipment.delayReason}` : ''}`,
      eventType: 'shipment:delayed',
      severity: 'critical',
      alsoEmitAlert: true,
    });
  } else if (newlyAtRisk) {
    await createAndEmitNotification({
      title: 'Shipment At Risk of Delay',
      shipment,
      description: `${shipment.shipmentId} ETA is within ${delayConfig.atRiskThresholdMinutes} minutes of its delivery deadline.`,
      eventType: 'shipment:at_risk',
      severity: 'warning',
      alsoEmitAlert: true,
    });
  }

  return {
    changed: prevStatus !== next.delayStatus || prevMinutes !== next.delayMinutes,
    delayStatus: next.delayStatus,
    delayMinutes: next.delayMinutes,
  };
}
