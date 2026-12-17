import React, { useEffect, useState } from 'react';
import { X, PackagePlus, Loader2 } from 'lucide-react';
import { api } from '../../lib/api';
import { DeliveryPriority, MetaResources, Shipment } from '../../types/shipment';
import { useToast } from '../../context/ToastContext';

interface CreateShipmentModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (shipment: Shipment) => void;
}

export const CreateShipmentModal: React.FC<CreateShipmentModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const { pushToast } = useToast();
  const [resources, setResources] = useState<MetaResources | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Form State
  const [productName, setProductName] = useState('A4 Copy Paper');
  const [productCategory, setProductCategory] = useState('Office Copy');
  const [paperType, setPaperType] = useState('80gsm Bright White');
  const [quantity, setQuantity] = useState(500);
  const [unit, setUnit] = useState('boxes');
  const [orderReference, setOrderReference] = useState(
    `PO-DM-${Math.floor(1000 + Math.random() * 9000)}`
  );

  const [supplierId, setSupplierId] = useState('SUP-A');
  const [supplierContact, setSupplierContact] = useState('David Wallace (+91-80-4110-1400)');

  const [originWarehouseId, setOriginWarehouseId] = useState('WH-BLR-01');
  const [destinationMode, setDestinationMode] = useState<'warehouse' | 'custom'>('warehouse');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState('WH-MYS-01');
  const [customDestName, setCustomDestName] = useState('');
  const [customDestCity, setCustomDestCity] = useState('');
  const [customDestState, setCustomDestState] = useState('');
  const [customDestAddress, setCustomDestAddress] = useState('');
  const [customDestLat, setCustomDestLat] = useState(13.9299);
  const [customDestLng, setCustomDestLng] = useState(75.5681);

  const [vehicleRegistration, setVehicleRegistration] = useState('Truck DM-TRK-01');
  const [driverName, setDriverName] = useState('Darryl Philbin');
  const [driverPhone, setDriverPhone] = useState('+91-98450-10101');

  const nowLocal = new Date(Date.now() + 15 * 60000);
  const defaultExpected = new Date(Date.now() + 5 * 3600000);
  const toDateInput = (d: Date) => d.toISOString().slice(0, 10);
  const toTimeInput = (d: Date) => d.toTimeString().slice(0, 5);

  const [dispatchDate, setDispatchDate] = useState(toDateInput(nowLocal));
  const [expectedDate, setExpectedDate] = useState(toDateInput(defaultExpected));
  const [expectedTime, setExpectedTime] = useState(toTimeInput(defaultExpected));
  const [priority, setPriority] = useState<DeliveryPriority>('express');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    api
      .getMetaResources()
      .then((res) => {
        setResources(res);
        if (res.suppliers[0]) {
          setSupplierId(res.suppliers[0].supplierId);
          setSupplierContact(`${res.suppliers[0].contactName} (${res.suppliers[0].phone})`);
        }
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleSupplierChange = (id: string) => {
    setSupplierId(id);
    const found = resources?.suppliers.find((s) => s.supplierId === id);
    if (found) {
      setSupplierContact(`${found.contactName} (${found.phone})`);
    }
  };

  const handleDriverChange = (name: string) => {
    setDriverName(name);
    const found = resources?.drivers.find((d) => d.name === name);
    if (found) {
      setDriverPhone(found.phone);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const dispatchIso = new Date(`${dispatchDate}T09:00:00`).toISOString();
      const expectedIso = new Date(`${expectedDate}T${expectedTime}:00`).toISOString();

      if (new Date(expectedIso).getTime() <= new Date(dispatchIso).getTime() - 3600000) {
        throw new Error('Expected delivery must be after the dispatch date.');
      }

      const payload: Record<string, any> = {
        orderReference: orderReference.trim(),
        product: {
          name: productName.trim(),
          category: productCategory.trim(),
          paperType: paperType.trim(),
        },
        quantity: Number(quantity),
        unit: unit.trim(),
        priority,
        supplierId,
        supplierContact: supplierContact.trim(),
        originWarehouseId,
        vehicleRegistration: vehicleRegistration.trim(),
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        dispatchDate: dispatchIso,
        expectedDelivery: expectedIso,
        internalNotes: notes.trim() || undefined,
      };

      if (destinationMode === 'warehouse') {
        payload.destinationWarehouseId = destinationWarehouseId;
      } else {
        if (!customDestName.trim() || !customDestCity.trim()) {
          throw new Error('Custom customer destination name and city are required.');
        }
        payload.destinationName = customDestName.trim();
        payload.destinationType = 'customer';
        payload.destinationCity = customDestCity.trim();
        payload.destinationState = customDestState.trim() || 'NY';
        payload.destinationAddress = customDestAddress.trim() || customDestCity.trim();
        payload.destinationLat = Number(customDestLat);
        payload.destinationLng = Number(customDestLng);
      }

      const res = await api.createShipment(payload);
      pushToast({
        type: 'success',
        title: `Created ${res.shipment.shipmentId}`,
        message: `Tracking # ${res.shipment.trackingNumber} saved to MongoDB & broadcasted.`,
      });
      onCreated(res.shipment);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create shipment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PackagePlus className="w-5 h-5 text-sky-300" />
            <div>
              <h2 className="text-base font-bold">Create Paper Shipment</h2>
              <p className="text-xs text-navy-200">
                Shipment ID & Tracking Number are auto-generated on save
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-navy-200 hover:text-white transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Section 1: Shipment Information */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700 mb-3">
              1. Paper Product & Order Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Product Name *
                </label>
                <input
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  placeholder="e.g. A4 Copy Paper"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Product Category *
                </label>
                <select
                  value={productCategory}
                  onChange={(e) => setProductCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  <option>Office Copy</option>
                  <option>Commercial Print</option>
                  <option>Specialty Stock</option>
                  <option>Eco Office</option>
                  <option>Legal Supply</option>
                  <option>Packaging</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paper Type *
                </label>
                <input
                  required
                  value={paperType}
                  onChange={(e) => setPaperType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  placeholder="e.g. 80gsm Bright White"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit *</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  <option value="boxes">boxes</option>
                  <option value="pallets">pallets</option>
                  <option value="reams">reams</option>
                  <option value="rolls">rolls</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Order Reference *
                </label>
                <input
                  required
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Supplier */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700 mb-3">
              2. Supplier Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Supplier Selection *
                </label>
                <select
                  value={supplierId}
                  onChange={(e) => handleSupplierChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  {(resources?.suppliers || []).map((s) => (
                    <option key={s.supplierId} value={s.supplierId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Supplier Contact *
                </label>
                <input
                  required
                  value={supplierContact}
                  onChange={(e) => setSupplierContact(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Logistics */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700 mb-3">
              3. Logistics, Origin, Destination & Fleet
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Origin Warehouse *
                </label>
                <select
                  value={originWarehouseId}
                  onChange={(e) => setOriginWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  {(resources?.warehouses || []).map((w) => (
                    <option key={w.warehouseId} value={w.warehouseId}>
                      {w.name} ({w.city}, {w.state})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Destination *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDestinationMode((m) => (m === 'warehouse' ? 'custom' : 'warehouse'))
                    }
                    className="text-[11px] font-semibold text-navy-700 hover:underline"
                  >
                    {destinationMode === 'warehouse'
                      ? 'Switch to Custom Customer'
                      : 'Select Warehouse Hub'}
                  </button>
                </div>
                {destinationMode === 'warehouse' ? (
                  <select
                    value={destinationWarehouseId}
                    onChange={(e) => setDestinationWarehouseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  >
                    {(resources?.warehouses || [])
                      .filter((w) => w.warehouseId !== originWarehouseId)
                      .map((w) => (
                        <option key={w.warehouseId} value={w.warehouseId}>
                          {w.name} ({w.city}, {w.state})
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    required
                    value={customDestName}
                    onChange={(e) => setCustomDestName(e.target.value)}
                    placeholder="Customer / Receiving Site Name"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  />
                )}
              </div>

              {destinationMode === 'custom' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={customDestCity}
                      onChange={(e) => setCustomDestCity(e.target.value)}
                      placeholder="City (e.g. Shivamogga)"
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <input
                      value={customDestState}
                      onChange={(e) => setCustomDestState(e.target.value)}
                      placeholder="State (e.g. KA)"
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.0001"
                      value={customDestLat}
                      onChange={(e) => setCustomDestLat(Number(e.target.value))}
                      placeholder="Lat"
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      step="0.0001"
                      value={customDestLng}
                      onChange={(e) => setCustomDestLng(Number(e.target.value))}
                      placeholder="Lng"
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <input
                    value={customDestAddress}
                    onChange={(e) => setCustomDestAddress(e.target.value)}
                    placeholder="Full Street Address"
                    className="sm:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vehicle Registration *
                </label>
                <select
                  value={vehicleRegistration}
                  onChange={(e) => setVehicleRegistration(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  {(resources?.vehicles || []).map((v) => (
                    <option key={v.vehicleId} value={v.registration}>
                      {v.registration} — {v.vehicleType}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Driver Name *
                  </label>
                  <select
                    value={driverName}
                    onChange={(e) => handleDriverChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  >
                    {(resources?.drivers || []).map((d) => (
                      <option key={d.driverId} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Driver Contact *
                  </label>
                  <input
                    required
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Delivery Schedule */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-700 mb-3">
              4. Delivery Schedule & Priority
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dispatch Date *
                </label>
                <input
                  type="date"
                  required
                  value={dispatchDate}
                  onChange={(e) => setDispatchDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expected Date *
                </label>
                <input
                  type="date"
                  required
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expected Time *
                </label>
                <input
                  type="time"
                  required
                  value={expectedTime}
                  onChange={(e) => setExpectedTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Priority *
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as DeliveryPriority)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
                >
                  <option value="standard">Standard</option>
                  <option value="express">Express</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Operational Notes (Internal Only)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Handling instructions, dock gate code, etc."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-navy-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60 shadow-sm"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create & Broadcast Shipment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
