import React from 'react';
import { Shipment } from '../types/shipment';
import { ShipmentTable } from '../components/shipments/ShipmentTable';
import { useAuth } from '../context/AuthContext';

interface ShipmentsPageProps {
  shipments: Shipment[];
  loading: boolean;
  onOpenCreate: () => void;
  onOpenUpdateStatus: (shipment: Shipment) => void;
}

export const ShipmentsPage: React.FC<ShipmentsPageProps> = ({
  shipments,
  loading,
  onOpenCreate,
  onOpenUpdateStatus,
}) => {
  const { user } = useAuth();
  const isDriver = user?.role === 'driver';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-navy-900 tracking-tight">
          {isDriver ? 'My Assigned Deliveries' : 'Fleet & Shipment Registry'}
        </h2>
        <p className="text-xs text-slate-500">
          {isDriver
            ? `Showing deliveries assigned to ${user?.name} (${user?.driverId}).`
            : 'Search, filter, sort by ETA, inspect timelines, and manage paper shipments in real time.'}
        </p>
      </div>

      <ShipmentTable
        shipments={shipments}
        loading={loading}
        onOpenCreate={onOpenCreate}
        onOpenUpdateStatus={onOpenUpdateStatus}
      />
    </div>
  );
};
