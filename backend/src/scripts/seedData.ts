import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { User } from '../models/User';
import { Supplier } from '../models/Supplier';
import { Warehouse } from '../models/Warehouse';
import { Vehicle } from '../models/Vehicle';
import { Driver } from '../models/Driver';
import { Shipment } from '../models/Shipment';
import { Notification } from '../models/Notification';
import { buildRouteGeometry } from '../utils/routeGeometry';
import { gpsSimulationService } from '../services/gpsSimulationService';
import { computeDelayEvaluation } from '../services/delayDetectionService';
import { DelayStatus, DeliveryPriority, ShipmentStatus } from '../types/shipment';

export async function ensureDefaultUsers() {
  const dmHash = await bcrypt.hash('dundermifflin123', 10);
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const dispatchHash = await bcrypt.hash('Dispatch@123', 10);
  const driverHash = await bcrypt.hash('Driver@123', 10);

  await User.ensureSeeded([
    {
      email: 'admin@paperflow.ai',
      passwordHash: adminHash,
      name: 'PaperFlow Admin',
      role: 'admin',
      active: true,
    },
    {
      email: 'dispatcher@paperflow.ai',
      passwordHash: dispatchHash,
      name: 'PaperFlow Dispatcher',
      role: 'dispatcher',
      active: true,
    },
    {
      email: 'driver@paperflow.ai',
      passwordHash: driverHash,
      name: 'PaperFlow Driver',
      role: 'driver',
      driverId: 'DRV-001',
      active: true,
    },
    {
      email: 'michael.scott@dundermifflin.com',
      passwordHash: dmHash,
      name: 'Michael Scott (Regional Manager)',
      role: 'admin',
      active: true,
    },
    {
      email: 'dwight.schrute@dundermifflin.com',
      passwordHash: dmHash,
      name: 'Dwight Schrute (Logistics Ops)',
      role: 'dispatcher',
      active: true,
    },
    {
      email: 'darryl.philbin@dundermifflin.com',
      passwordHash: dmHash,
      name: 'Darryl Philbin (Lead Driver)',
      role: 'driver',
      driverId: 'DRV-001',
      active: true,
    },
  ]);
}

export async function seedDatabase(options: { forceReset?: boolean } = {}) {
  const existingShipments = await Shipment.countDocuments();
  if (existingShipments > 0 && !options.forceReset) {
    await ensureDefaultUsers();
    return {
      seeded: false,
      shipments: existingShipments,
      message: 'Database already contains shipment records.',
    };
  }

  if (options.forceReset) {
    gpsSimulationService.stopAll();
    // Delete child tables before parent tables to satisfy PostgreSQL foreign keys
    await Notification.deleteMany();
    await Shipment.deleteMany();
    await Driver.deleteMany();
    await Vehicle.deleteMany();
    await Warehouse.deleteMany();
    await Supplier.deleteMany();
    await User.deleteMany();
  }

  // 1. Seed Users (Admin, Dispatcher, Driver)
  await ensureDefaultUsers();

  // 2. Seed Suppliers
  const suppliers = await Supplier.insertMany([
    {
      supplierId: 'SUP-A',
      name: 'Supplier A — Hammermill Paper Co.',
      contactName: 'David Wallace',
      phone: '+1-814-555-0140',
      email: 'orders@hammermill-demo.com',
      address: '1540 East Lake Rd, Erie, PA',
      paperSpecialties: ['A4 Copy Paper', 'Letter 20lb Bond', 'Laser Gloss'],
      reliabilityScore: 98,
    },
    {
      supplierId: 'SUP-B',
      name: 'Boise Cascade Paper Supply',
      contactName: 'Karen Filippelli',
      phone: '+1-208-555-0172',
      email: 'supply@boisecascade-demo.com',
      address: '1111 W Jefferson St, Boise, ID',
      paperSpecialties: ['Recycled 100% Post-Consumer', 'Legal Bond', 'Cardstock'],
      reliabilityScore: 94,
    },
    {
      supplierId: 'SUP-C',
      name: 'International Paper Northeast Mill',
      contactName: 'Charles Miner',
      phone: '+1-901-555-0118',
      email: 'logistics@ipmill-demo.com',
      address: '6400 Poplar Ave, Ticonderoga, NY',
      paperSpecialties: ['Heavyweight Cardstock', 'Thermal Receipt Rolls', 'Thermal Label Stock'],
      reliabilityScore: 92,
    },
    {
      supplierId: 'SUP-D',
      name: 'Prince Family Paper Reserve',
      contactName: 'Roger Prince',
      phone: '+1-570-555-0163',
      email: 'dispatch@princepaper-demo.com',
      address: '812 Market St, Wilkes-Barre, PA',
      paperSpecialties: ['Eco Kraft', 'Presentation Glossy', 'Bulk Reams'],
      reliabilityScore: 95,
    },
  ]);

  // 3. Seed Warehouses & Distribution Centers
  const warehouses = await Warehouse.insertMany([
    {
      warehouseId: 'WH-SCR-01',
      code: 'SCR-01',
      name: 'Scranton Warehouse',
      type: 'origin',
      city: 'Scranton',
      state: 'PA',
      address: '1725 Slough Avenue, Scranton, PA 18505',
      coordinates: { lat: 41.4089, lng: -75.6624 },
      capacityBoxes: 50000,
    },
    {
      warehouseId: 'WH-NYC-01',
      code: 'NYC-DC',
      name: 'New York Distribution Center',
      type: 'destination',
      city: 'New York',
      state: 'NY',
      address: '450 Lexington Ave, New York, NY 10017',
      coordinates: { lat: 40.7128, lng: -74.006 },
      capacityBoxes: 35000,
    },
    {
      warehouseId: 'WH-PHL-01',
      code: 'PHL-HUB',
      name: 'Philadelphia Metro Hub',
      type: 'destination',
      city: 'Philadelphia',
      state: 'PA',
      address: '1800 Arch St, Philadelphia, PA 19103',
      coordinates: { lat: 39.9526, lng: -75.1652 },
      capacityBoxes: 28000,
    },
    {
      warehouseId: 'WH-STM-01',
      code: 'STM-02',
      name: 'Stamford Regional Depot',
      type: 'destination',
      city: 'Stamford',
      state: 'CT',
      address: '100 First Stamford Pl, Stamford, CT 06902',
      coordinates: { lat: 41.0534, lng: -73.5387 },
      capacityBoxes: 20000,
    },
    {
      warehouseId: 'WH-BUF-01',
      code: 'BUF-01',
      name: 'Buffalo North Fulfillment',
      type: 'destination',
      city: 'Buffalo',
      state: 'NY',
      address: '250 Main St, Buffalo, NY 14202',
      coordinates: { lat: 42.8864, lng: -78.8784 },
      capacityBoxes: 18000,
    },
    {
      warehouseId: 'WH-BOS-01',
      code: 'BOS-DC',
      name: 'Boston New England Hub',
      type: 'destination',
      city: 'Boston',
      state: 'MA',
      address: '200 Seaport Blvd, Boston, MA 02210',
      coordinates: { lat: 42.3601, lng: -71.0589 },
      capacityBoxes: 32000,
    },
    {
      warehouseId: 'WH-EWR-01',
      code: 'EWR-01',
      name: 'Newark Port Cross-Dock',
      type: 'hub',
      city: 'Newark',
      state: 'NJ',
      address: '300 Corbin St, Newark, NJ 07114',
      coordinates: { lat: 40.6895, lng: -74.1445 },
      capacityBoxes: 24000,
    },
  ]);

  // 4. Seed Vehicles
  const vehicles = await Vehicle.insertMany([
    {
      vehicleId: 'VEH-01',
      registration: 'Truck DM-TRK-01',
      vehicleType: '26ft Freightliner Box Truck',
      capacityBoxes: 1200,
      status: 'in_use',
    },
    {
      vehicleId: 'VEH-02',
      registration: 'Truck DM-TRK-02',
      vehicleType: '26ft Hino Box Truck',
      capacityBoxes: 1000,
      status: 'in_use',
    },
    {
      vehicleId: 'VEH-03',
      registration: 'Truck DM-TRK-03',
      vehicleType: '53ft Semi-Trailer',
      capacityBoxes: 2400,
      status: 'in_use',
    },
    {
      vehicleId: 'VEH-04',
      registration: 'Van DM-VAN-04',
      vehicleType: 'Sprinter Cargo Van',
      capacityBoxes: 450,
      status: 'in_use',
    },
    {
      vehicleId: 'VEH-05',
      registration: 'Truck DM-TRK-05',
      vehicleType: '26ft Isuzu Box Truck',
      capacityBoxes: 1100,
      status: 'available',
    },
    {
      vehicleId: 'VEH-06',
      registration: 'Truck DM-TRK-06',
      vehicleType: '53ft Refrigerated Dry Van',
      capacityBoxes: 2200,
      status: 'in_use',
    },
  ]);

  // 5. Seed Drivers
  const drivers = await Driver.insertMany([
    {
      driverId: 'DRV-001',
      name: 'Darryl Philbin',
      phone: '+1-570-555-0101',
      licenseNumber: 'PA-CDL-88412',
      status: 'on_route',
    },
    {
      driverId: 'DRV-002',
      name: 'Roy Anderson',
      phone: '+1-570-555-0102',
      licenseNumber: 'PA-CDL-77109',
      status: 'on_route',
    },
    {
      driverId: 'DRV-003',
      name: 'Madge Madsen',
      phone: '+1-570-555-0103',
      licenseNumber: 'PA-CDL-65920',
      status: 'on_route',
    },
    {
      driverId: 'DRV-004',
      name: 'Lonny Collins',
      phone: '+1-570-555-0104',
      licenseNumber: 'NY-CDL-49201',
      status: 'available',
    },
    {
      driverId: 'DRV-005',
      name: 'Nate Nickerson',
      phone: '+1-570-555-0105',
      licenseNumber: 'PA-CDL-31845',
      status: 'on_route',
    },
  ]);

  const now = Date.now();
  const hours = (h: number) => new Date(now + h * 3600000);
  const mins = (m: number) => new Date(now + m * 60000);

  interface SeedSpec {
    shipmentId: string;
    trackingNumber: string;
    orderReference: string;
    product: { name: string; category: string; paperType: string; sku: string };
    quantity: number;
    unit: string;
    priority: DeliveryPriority;
    supplierIdx: number;
    originIdx: number;
    destIdx: number;
    vehicleIdx: number;
    driverIdx: number;
    status: ShipmentStatus;
    progressFraction: number;
    dispatchOffsetHours: number;
    expectedOffsetHours: number;
    etaOffsetHours: number;
    actualOffsetHours?: number;
    delayReason?: string;
    notes?: string;
  }

  const specs: SeedSpec[] = [
    {
      shipmentId: 'DM-SHP-1001',
      trackingNumber: 'DM-2026-0001',
      orderReference: 'PO-NYC-8841',
      product: { name: 'A4 Copy Paper', category: 'Office Copy', paperType: '80gsm Bright White', sku: 'DM-A4-500' },
      quantity: 500,
      unit: 'boxes',
      priority: 'express',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 1, // Scranton -> New York
      vehicleIdx: 0, // Truck DM-TRK-01
      driverIdx: 0,
      status: 'In Transit',
      progressFraction: 0.48,
      dispatchOffsetHours: -2,
      expectedOffsetHours: 3,
      etaOffsetHours: 2.2,
      notes: 'Primary NYC corporate fulfillment load — live visibility priority',
    },
    {
      shipmentId: 'DM-SHP-1002',
      trackingNumber: 'DM-2026-0002',
      orderReference: 'PO-PHL-4410',
      product: { name: 'Letter 20lb Bond Reams', category: 'Commercial Print', paperType: '75gsm Acid-Free', sku: 'DM-LTR-20' },
      quantity: 850,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 2, // Scranton -> Philadelphia
      vehicleIdx: 1,
      driverIdx: 1,
      status: 'Delayed',
      progressFraction: 0.56,
      dispatchOffsetHours: -5,
      expectedOffsetHours: -0.5,
      etaOffsetHours: 1.4,
      delayReason: 'I-476 Turnpike lane closure near Allentown interchange',
      notes: 'Customer notified of revised arrival window',
    },
    {
      shipmentId: 'DM-SHP-1003',
      trackingNumber: 'DM-2026-0003',
      orderReference: 'PO-STM-3320',
      product: { name: '100% Recycled Copy Paper', category: 'Eco Office', paperType: '80gsm Recycled', sku: 'DM-ECO-100' },
      quantity: 320,
      unit: 'boxes',
      priority: 'express',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 3, // Scranton -> Stamford
      vehicleIdx: 2,
      driverIdx: 2,
      status: 'In Transit',
      progressFraction: 0.72,
      dispatchOffsetHours: -3,
      expectedOffsetHours: 0.4, // Within 30m at-risk buffer!
      etaOffsetHours: 0.3,
      notes: 'Tight window across George Washington Bridge corridor (At Risk)',
    },
    {
      shipmentId: 'DM-SHP-1004',
      trackingNumber: 'DM-2026-0004',
      orderReference: 'PO-BOS-7712',
      product: { name: 'Heavyweight Presentation Cardstock', category: 'Specialty Stock', paperType: '250gsm Matte Cover', sku: 'DM-CRD-250' },
      quantity: 420,
      unit: 'boxes',
      priority: 'critical',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 5, // Scranton -> Boston
      vehicleIdx: 5,
      driverIdx: 4,
      status: 'Delayed',
      progressFraction: 0.38,
      dispatchOffsetHours: -6,
      expectedOffsetHours: -1.2,
      etaOffsetHours: 2.5,
      delayReason: 'Weigh station inspection + I-84 freight backlog near Hartford',
    },
    {
      shipmentId: 'DM-SHP-1005',
      trackingNumber: 'DM-2026-0005',
      orderReference: 'PO-NYC-8855',
      product: { name: 'Laser Glossy Brochure Paper', category: 'Marketing Print', paperType: '120gsm Coated', sku: 'DM-GLS-120' },
      quantity: 280,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 1, // Scranton -> New York
      vehicleIdx: 3,
      driverIdx: 3,
      status: 'Out for Delivery',
      progressFraction: 0.9,
      dispatchOffsetHours: -4,
      expectedOffsetHours: 1.5,
      etaOffsetHours: 0.4,
    },
    {
      shipmentId: 'DM-SHP-1006',
      trackingNumber: 'DM-2026-0006',
      orderReference: 'PO-BUF-1190',
      product: { name: 'Legal Size 8.5x14 Bond', category: 'Legal Supply', paperType: '90gsm Cotton Blend', sku: 'DM-LGL-90' },
      quantity: 600,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 4, // Scranton -> Buffalo
      vehicleIdx: 4,
      driverIdx: 0,
      status: 'Arrived at Checkpoint',
      progressFraction: 0.42,
      dispatchOffsetHours: -2.5,
      expectedOffsetHours: 4.5,
      etaOffsetHours: 3.5,
    },
    {
      shipmentId: 'DM-SHP-1007',
      trackingNumber: 'DM-2026-0007',
      orderReference: 'PO-EWR-5501',
      product: { name: 'Thermal Shipping Labels (Bulk)', category: 'Packaging', paperType: 'Direct Thermal 4x6', sku: 'DM-THM-46' },
      quantity: 1100,
      unit: 'rolls',
      priority: 'express',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 6, // Scranton -> Newark
      vehicleIdx: 0,
      driverIdx: 1,
      status: 'Dispatched',
      progressFraction: 0.1,
      dispatchOffsetHours: -0.5,
      expectedOffsetHours: 3.5,
      etaOffsetHours: 2.8,
    },
    {
      shipmentId: 'DM-SHP-1008',
      trackingNumber: 'DM-2026-0008',
      orderReference: 'PO-NYC-8700',
      product: { name: 'A4 Premium Executive Bond', category: 'Office Copy', paperType: '100gsm Ultra White', sku: 'DM-EXE-100' },
      quantity: 740,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 1,
      vehicleIdx: 1,
      driverIdx: 2,
      status: 'Delivered',
      progressFraction: 1,
      dispatchOffsetHours: -26,
      expectedOffsetHours: -18,
      etaOffsetHours: -19,
      actualOffsetHours: -19.2,
    },
    {
      shipmentId: 'DM-SHP-1009',
      trackingNumber: 'DM-2026-0009',
      orderReference: 'PO-PHL-4312',
      product: { name: 'Multi-Purpose Copy Paper Pallet', category: 'Office Copy', paperType: '75gsm Standard', sku: 'DM-STD-75' },
      quantity: 960,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 3,
      originIdx: 0,
      destIdx: 2,
      vehicleIdx: 2,
      driverIdx: 3,
      status: 'Delivered',
      progressFraction: 1,
      dispatchOffsetHours: -30,
      expectedOffsetHours: -22,
      etaOffsetHours: -23,
      actualOffsetHours: -22.5,
    },
    {
      shipmentId: 'DM-SHP-1010',
      trackingNumber: 'DM-2026-0010',
      orderReference: 'PO-STM-3199',
      product: { name: 'Archival Acid-Free Ledger', category: 'Legal Supply', paperType: '110gsm Archival', sku: 'DM-ARC-110' },
      quantity: 390,
      unit: 'boxes',
      priority: 'express',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 3,
      vehicleIdx: 3,
      driverIdx: 4,
      status: 'Delivered',
      progressFraction: 1,
      dispatchOffsetHours: -48,
      expectedOffsetHours: -40,
      etaOffsetHours: -40.5,
      actualOffsetHours: -40.5,
    },
    {
      shipmentId: 'DM-SHP-1011',
      trackingNumber: 'DM-2026-0011',
      orderReference: 'PO-BOS-7580',
      product: { name: 'Recycled Kraft Wrapping Paper', category: 'Packaging', paperType: '125gsm Kraft', sku: 'DM-KRF-125' },
      quantity: 540,
      unit: 'rolls',
      priority: 'standard',
      supplierIdx: 3,
      originIdx: 0,
      destIdx: 5,
      vehicleIdx: 5,
      driverIdx: 0,
      status: 'Delivered',
      progressFraction: 1,
      dispatchOffsetHours: -52,
      expectedOffsetHours: -44,
      etaOffsetHours: -43.5,
      actualOffsetHours: -43.4, // Slightly late delivery for realistic KPI math (75% or 80%)
    },
    {
      shipmentId: 'DM-SHP-1012',
      trackingNumber: 'DM-2026-0012',
      orderReference: 'PO-NYC-8902',
      product: { name: 'Color Print Bright Pastel', category: 'Specialty Stock', paperType: '90gsm Pastel Assorted', sku: 'DM-PST-90' },
      quantity: 210,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 1,
      vehicleIdx: 4,
      driverIdx: 1,
      status: 'Ready for Dispatch',
      progressFraction: 0,
      dispatchOffsetHours: 1,
      expectedOffsetHours: 7,
      etaOffsetHours: 6.5,
    },
    {
      shipmentId: 'DM-SHP-1013',
      trackingNumber: 'DM-2026-0013',
      orderReference: 'PO-BUF-1204',
      product: { name: 'A3 Blueprint Engineering Paper', category: 'Technical Print', paperType: '85gsm Plotter Bond', sku: 'DM-A3-85' },
      quantity: 310,
      unit: 'rolls',
      priority: 'express',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 4,
      vehicleIdx: 0,
      driverIdx: 2,
      status: 'Packed',
      progressFraction: 0,
      dispatchOffsetHours: 2,
      expectedOffsetHours: 9,
      etaOffsetHours: 8.5,
    },
    {
      shipmentId: 'DM-SHP-1014',
      trackingNumber: 'DM-2026-0014',
      orderReference: 'PO-PHL-4488',
      product: { name: 'Carbonless 3-Part NCR Forms', category: 'Commercial Print', paperType: 'NCR Triplicate', sku: 'DM-NCR-3' },
      quantity: 475,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 3,
      originIdx: 0,
      destIdx: 2,
      vehicleIdx: 1,
      driverIdx: 3,
      status: 'Confirmed',
      progressFraction: 0,
      dispatchOffsetHours: 4,
      expectedOffsetHours: 12,
      etaOffsetHours: 11,
    },
    {
      shipmentId: 'DM-SHP-1015',
      trackingNumber: 'DM-2026-0015',
      orderReference: 'PO-EWR-5530',
      product: { name: 'Dunder Mifflin Signature Watermark', category: 'Executive Line', paperType: '100gsm Watermark', sku: 'DM-SIG-100' },
      quantity: 640,
      unit: 'boxes',
      priority: 'critical',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 6,
      vehicleIdx: 2,
      driverIdx: 4,
      status: 'On Hold',
      progressFraction: 0.25,
      dispatchOffsetHours: -3,
      expectedOffsetHours: 2,
      etaOffsetHours: 1.9,
      delayReason: 'Awaiting customs/dock clearance confirmation at Newark Terminal',
    },
    {
      shipmentId: 'DM-SHP-1016',
      trackingNumber: 'DM-2026-0016',
      orderReference: 'PO-NYC-8950',
      product: { name: 'High-Speed Inkjet Photo Matte', category: 'Marketing Print', paperType: '160gsm Photo Matte', sku: 'DM-PHT-160' },
      quantity: 180,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 1,
      vehicleIdx: 3,
      driverIdx: 0,
      status: 'Order Created',
      progressFraction: 0,
      dispatchOffsetHours: 8,
      expectedOffsetHours: 18,
      etaOffsetHours: 17,
    },
  ];

  const createdShipments = [];

  for (const spec of specs) {
    const sup = suppliers[spec.supplierIdx];
    const orig = warehouses[spec.originIdx];
    const dest = warehouses[spec.destIdx];
    const veh = vehicles[spec.vehicleIdx];
    const drv = drivers[spec.driverIdx];

    const route = await buildRouteGeometry(
      { ...orig.coordinates, city: orig.city },
      { ...dest.coordinates, city: dest.city }
    );

    const idx = Math.min(
      route.geometry.length - 1,
      Math.max(0, Math.round(spec.progressFraction * (route.geometry.length - 1)))
    );
    const coord = { lat: route.geometry[idx][0], lng: route.geometry[idx][1] };

    // Mark checkpoints reached proportionally
    for (let c = 0; c < route.checkpoints.length; c++) {
      const threshold = c / route.checkpoints.length;
      if (spec.progressFraction > threshold + 0.1 || spec.status === 'Delivered') {
        route.checkpoints[c].reached = true;
        (route.checkpoints[c] as any).reachedAt = mins(-45 + c * 15);
      }
    }

    const dispatchDate = hours(spec.dispatchOffsetHours);
    const expectedDelivery = hours(spec.expectedOffsetHours);
    const estimatedDelivery = hours(spec.etaOffsetHours);
    const actualDelivery =
      spec.actualOffsetHours !== undefined ? hours(spec.actualOffsetHours) : undefined;

    const statusHistory: any[] = [
      {
        status: 'Order Created',
        timestamp: new Date(dispatchDate.getTime() - 4 * 3600000),
        location: `${orig.name}, ${orig.city}`,
        coordinates: orig.coordinates,
        updatedBy: 'Michael Scott (Regional Manager)',
        updatedByRole: 'admin',
        notes: `Order ${spec.orderReference} logged in PaperFlow AI`,
      },
    ];

    if (spec.status !== 'Order Created') {
      statusHistory.push({
        status: 'Confirmed',
        timestamp: new Date(dispatchDate.getTime() - 3 * 3600000),
        location: `${orig.name}, ${orig.city}`,
        coordinates: orig.coordinates,
        updatedBy: 'Dwight Schrute (Logistics Ops)',
        updatedByRole: 'dispatcher',
        notes: 'Inventory allocated and palletized',
      });
    }
    if (['Packed', 'Ready for Dispatch', 'Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'].includes(spec.status)) {
      statusHistory.push({
        status: 'Packed',
        timestamp: new Date(dispatchDate.getTime() - 2 * 3600000),
        location: `${orig.name}, ${orig.city}`,
        coordinates: orig.coordinates,
        updatedBy: 'Warehouse Team',
        updatedByRole: 'dispatcher',
        notes: `${spec.quantity} ${spec.unit} shrink-wrapped on pallets`,
      });
    }
    if (['Ready for Dispatch', 'Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'].includes(spec.status)) {
      statusHistory.push({
        status: 'Ready for Dispatch',
        timestamp: new Date(dispatchDate.getTime() - 3600000),
        location: `${orig.name} Loading Bay 4`,
        coordinates: orig.coordinates,
        updatedBy: 'Dwight Schrute (Logistics Ops)',
        updatedByRole: 'dispatcher',
        notes: `Assigned to ${veh.registration}`,
      });
    }
    if (['Dispatched', 'In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'].includes(spec.status)) {
      statusHistory.push({
        status: 'Dispatched',
        timestamp: dispatchDate,
        location: `${orig.name} Gate`,
        coordinates: orig.coordinates,
        updatedBy: drv.name,
        updatedByRole: 'driver',
        notes: 'Departed Scranton hub',
      });
    }
    if (['In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'].includes(spec.status)) {
      statusHistory.push({
        status: 'In Transit',
        timestamp: new Date(dispatchDate.getTime() + 25 * 60000),
        location: `Interstate Corridor (${orig.city} → ${dest.city})`,
        coordinates: coord,
        updatedBy: drv.name,
        updatedByRole: 'driver',
        notes: 'Active highway transit',
      });
    }
    if (['Arrived at Checkpoint', 'Out for Delivery', 'Delivered'].includes(spec.status)) {
      statusHistory.push({
        status: 'Arrived at Checkpoint',
        timestamp: new Date(dispatchDate.getTime() + 90 * 60000),
        location: route.checkpoints[1]?.name || 'Regional Checkpoint',
        coordinates: coord,
        updatedBy: drv.name,
        updatedByRole: 'driver',
        notes: 'Passed regional relay inspection',
      });
    }
    if (['Out for Delivery', 'Delivered'].includes(spec.status)) {
      statusHistory.push({
        status: 'Out for Delivery',
        timestamp: new Date(dispatchDate.getTime() + 150 * 60000),
        location: `${dest.city}, ${dest.state}`,
        coordinates: coord,
        updatedBy: drv.name,
        updatedByRole: 'driver',
        notes: 'Final-mile delivery approach',
      });
    }
    if (spec.status === 'Delivered') {
      statusHistory.push({
        status: 'Delivered',
        timestamp: actualDelivery || now,
        location: `${dest.name}, ${dest.city}`,
        coordinates: dest.coordinates,
        updatedBy: drv.name,
        updatedByRole: 'driver',
        notes: 'Signed at receiving dock',
      });
    }
    if (spec.status === 'Delayed' || spec.status === 'On Hold') {
      statusHistory.push({
        status: spec.status,
        timestamp: mins(-20),
        location: `Corridor near ${dest.city}`,
        coordinates: coord,
        updatedBy: 'Delay Detection Service',
        updatedByRole: 'system',
        notes: spec.delayReason || 'Operational exception logged',
      });
    }

    const tempShipment: any = {
      shipmentId: spec.shipmentId,
      trackingNumber: spec.trackingNumber,
      orderReference: spec.orderReference,
      product: spec.product,
      quantity: spec.quantity,
      unit: spec.unit,
      priority: spec.priority,
      supplierRef: sup._id,
      supplier: {
        supplierId: sup.supplierId,
        name: sup.name,
        contactName: sup.contactName,
        phone: sup.phone,
        email: sup.email,
      },
      originRef: orig._id,
      origin: {
        warehouseId: orig.warehouseId,
        name: orig.name,
        code: orig.code,
        city: orig.city,
        state: orig.state,
        address: orig.address,
        coordinates: orig.coordinates,
      },
      destinationRef: dest._id,
      destination: {
        warehouseId: dest.warehouseId,
        name: dest.name,
        type: 'warehouse',
        city: dest.city,
        state: dest.state,
        address: dest.address,
        coordinates: dest.coordinates,
      },
      vehicleRef: veh._id,
      vehicle: {
        vehicleId: veh.vehicleId,
        registration: veh.registration,
        vehicleType: veh.vehicleType,
      },
      driverRef: drv._id,
      driver: {
        driverId: drv.driverId,
        name: drv.name,
        phone: drv.phone,
        licenseNumber: drv.licenseNumber,
      },
      currentStatus: spec.status,
      delayStatus: 'On Time' as DelayStatus,
      delayMinutes: 0,
      delayReason: spec.delayReason,
      currentLocation: {
        lat: coord.lat,
        lng: coord.lng,
        accuracy: 15,
        speed: ['In Transit', 'Out for Delivery', 'Delayed'].includes(spec.status) ? 68 : 0,
        heading: 112,
        source: spec.progressFraction > 0 && spec.status !== 'Delivered' ? 'checkpoint' : 'origin',
        label:
          spec.status === 'Delivered'
            ? `Delivered at ${dest.name}`
            : spec.progressFraction > 0
            ? `En route to ${dest.city}, ${dest.state}`
            : `${orig.name} (${orig.city}, ${orig.state})`,
        lastUpdated: new Date(),
      },
      dispatchDate,
      expectedDelivery,
      estimatedDelivery,
      actualDelivery,
      trackingMode: 'none',
      simulationState: {
        active: false,
        paused: false,
        waypointIndex: idx,
        intervalMs: 2500,
        speedMultiplier: 1,
        progressPercent: Math.round(spec.progressFraction * 100),
      },
      route,
      statusHistory,
      locationHistory: [
        {
          lat: orig.coordinates.lat,
          lng: orig.coordinates.lng,
          source: 'origin',
          timestamp: dispatchDate,
        },
        ...(spec.progressFraction > 0
          ? [
              {
                lat: coord.lat,
                lng: coord.lng,
                speed: 68,
                heading: 112,
                source: 'checkpoint',
                timestamp: new Date(),
              },
            ]
          : []),
      ],
      internalNotes: spec.notes,
    };

    const evalRes = computeDelayEvaluation(tempShipment);
    tempShipment.delayStatus = evalRes.delayStatus;
    tempShipment.delayMinutes = evalRes.delayMinutes;

    const saved = await Shipment.create(tempShipment);
    createdShipments.push(saved);
  }

  // 6. Seed realistic initial Notifications
  const shp1 = createdShipments[0];
  const shp2 = createdShipments[1];
  const shp3 = createdShipments[2];
  const shp4 = createdShipments[3];
  const shp8 = createdShipments[7];

  await Notification.insertMany([
    {
      notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
      title: `Shipment Delayed (+${shp2.delayMinutes}m)`,
      shipmentId: shp2.shipmentId,
      shipmentObjectId: shp2._id,
      trackingNumber: shp2.trackingNumber,
      description: `${shp2.shipmentId} to Philadelphia delayed due to I-476 Turnpike lane closure.`,
      eventType: 'shipment:delayed',
      severity: 'critical',
      read: false,
      timestamp: mins(-14),
    },
    {
      notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
      title: `Shipment Delayed (+${shp4.delayMinutes}m)`,
      shipmentId: shp4.shipmentId,
      shipmentObjectId: shp4._id,
      trackingNumber: shp4.trackingNumber,
      description: `${shp4.shipmentId} to Boston delayed near Hartford weigh station.`,
      eventType: 'shipment:delayed',
      severity: 'critical',
      read: false,
      timestamp: mins(-25),
    },
    {
      notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
      title: 'Shipment At Risk of Delay',
      shipmentId: shp3.shipmentId,
      shipmentObjectId: shp3._id,
      trackingNumber: shp3.trackingNumber,
      description: `${shp3.shipmentId} to Stamford has narrow arrival margin across GW Bridge.`,
      eventType: 'shipment:at_risk',
      severity: 'warning',
      read: false,
      timestamp: mins(-32),
    },
    {
      notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
      title: 'Active Transit: Priority Load',
      shipmentId: shp1.shipmentId,
      shipmentObjectId: shp1._id,
      trackingNumber: shp1.trackingNumber,
      description: `${shp1.shipmentId} (${shp1.trackingNumber}) carrying 500 boxes of A4 Copy Paper is in transit to NYC.`,
      eventType: 'shipment:statusUpdated',
      severity: 'info',
      read: false,
      timestamp: mins(-45),
    },
    {
      notificationId: `NTF-${uuidv4().slice(0, 8).toUpperCase()}`,
      title: 'Shipment Delivered On Time',
      shipmentId: shp8.shipmentId,
      shipmentObjectId: shp8._id,
      trackingNumber: shp8.trackingNumber,
      description: `${shp8.shipmentId} delivered ahead of schedule at New York Distribution Center.`,
      eventType: 'shipment:delivered',
      severity: 'success',
      read: true,
      timestamp: hours(-19),
    },
  ]);

  return {
    seeded: true,
    shipments: createdShipments.length,
    suppliers: suppliers.length,
    warehouses: warehouses.length,
    vehicles: vehicles.length,
    drivers: drivers.length,
  };
}
