import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { execSql } from '../config/database';
import { User } from '../models/User';
import { Supplier } from '../models/Supplier';
import { Warehouse } from '../models/Warehouse';
import { Vehicle } from '../models/Vehicle';
import { Driver } from '../models/Driver';
import { Shipment } from '../models/Shipment';
import { Notification } from '../models/Notification';
import { InventoryItem } from '../models/InventoryItem';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { DemandHistory } from '../models/DemandHistory';
import { buildRouteGeometry } from '../utils/routeGeometry';
import { gpsSimulationService } from '../services/gpsSimulationService';
import { computeDelayEvaluation } from '../services/delayDetectionService';
import { runForecastForItem } from '../services/forecastService';
import { evaluateInventoryItemRisk } from '../services/stockoutService';
import { DelayStatus, DeliveryPriority, ShipmentStatus } from '../types/shipment';

export async function ensureDefaultUsers() {
  const dmHash = await bcrypt.hash('dundermifflin123', 10);
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const dispatchHash = await bcrypt.hash('Dispatch@123', 10);
  const driverHash = await bcrypt.hash('Driver@123', 10);
  const warehouseHash = await bcrypt.hash('Warehouse@123', 10);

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
      email: 'operator@paperflow.ai',
      passwordHash: warehouseHash,
      name: 'Bengaluru Warehouse Operator',
      role: 'warehouse_operator',
      warehouseIds: ['WH-BLR-01'],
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
      email: 'erin.hannon@dundermifflin.com',
      passwordHash: dmHash,
      name: 'Erin Hannon (Bengaluru Warehouse Ops)',
      role: 'warehouse_operator',
      warehouseIds: ['WH-BLR-01'],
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

export async function seedInventoryData(options: { force?: boolean } = {}) {
  const existingInv = await InventoryItem.countDocuments();
  if (existingInv > 0 && !options.force) {
    return { seededInventory: false, items: existingInv };
  }

  const inventorySpecs = [
    {
      productId: 'PRD-A4-COPY',
      productName: 'A4 Copy Paper',
      paperType: '80gsm Bright White',
      paperSize: 'A4',
      productCategory: 'Office Copy',
      sku: 'DM-A4-500',
      unit: 'boxes',
      warehouseId: 'WH-BLR-01',
      currentStock: 100,
      reservedStock: 10,
      reorderLevel: 120,
      safetyStock: 40,
      leadTimeDays: 5,
      averageDailyDemand: 40,
      supplierIds: ['SUP-A', 'SUP-D'],
      incomingQuantity: 50,
    },
    {
      productId: 'PRD-LTR-BOND',
      productName: 'Letter 20lb Bond Reams',
      paperType: '75gsm Acid-Free',
      paperSize: '8.5x11',
      productCategory: 'Commercial Print',
      sku: 'DM-LTR-20',
      unit: 'boxes',
      warehouseId: 'WH-BLR-01',
      currentStock: 620,
      reservedStock: 80,
      reorderLevel: 250,
      safetyStock: 100,
      leadTimeDays: 4,
      averageDailyDemand: 48,
      supplierIds: ['SUP-A', 'SUP-B'],
      incomingQuantity: 0,
    },
    {
      productId: 'PRD-ECO-100',
      productName: '100% Recycled Copy Paper',
      paperType: '80gsm Recycled',
      paperSize: 'A4',
      productCategory: 'Eco Office',
      sku: 'DM-ECO-100',
      unit: 'boxes',
      warehouseId: 'WH-BLR-01',
      currentStock: 110,
      reservedStock: 25,
      reorderLevel: 140,
      safetyStock: 50,
      leadTimeDays: 6,
      averageDailyDemand: 24,
      supplierIds: ['SUP-B', 'SUP-D'],
      incomingQuantity: 0,
    },
    {
      productId: 'PRD-CRD-250',
      productName: 'Heavyweight Presentation Cardstock',
      paperType: '250gsm Matte Cover',
      paperSize: 'A3',
      productCategory: 'Specialty Stock',
      sku: 'DM-CRD-250',
      unit: 'boxes',
      warehouseId: 'WH-KLB-01',
      currentStock: 55,
      reservedStock: 15,
      reorderLevel: 120,
      safetyStock: 45,
      leadTimeDays: 5,
      averageDailyDemand: 28,
      supplierIds: ['SUP-C', 'SUP-A'],
      incomingQuantity: 420,
    },
    {
      productId: 'PRD-A4-COPY',
      productName: 'A4 Copy Paper',
      paperType: '80gsm Bright White',
      paperSize: 'A4',
      productCategory: 'Office Copy',
      sku: 'DM-A4-500',
      unit: 'boxes',
      warehouseId: 'WH-MYS-01',
      currentStock: 340,
      reservedStock: 60,
      reorderLevel: 300,
      safetyStock: 120,
      leadTimeDays: 4,
      averageDailyDemand: 65,
      supplierIds: ['SUP-A', 'SUP-D'],
      incomingQuantity: 500,
    },
    {
      productId: 'PRD-LTR-BOND',
      productName: 'Letter 20lb Bond Reams',
      paperType: '75gsm Acid-Free',
      paperSize: '8.5x11',
      productCategory: 'Commercial Print',
      sku: 'DM-LTR-20',
      unit: 'boxes',
      warehouseId: 'WH-UBL-01',
      currentStock: 180,
      reservedStock: 40,
      reorderLevel: 260,
      safetyStock: 90,
      leadTimeDays: 5,
      averageDailyDemand: 55,
      supplierIds: ['SUP-A', 'SUP-B'],
      incomingQuantity: 850,
    },
    {
      productId: 'PRD-THM-46',
      productName: 'Thermal Shipping Labels (Bulk)',
      paperType: 'Direct Thermal 4x6',
      paperSize: '4x6',
      productCategory: 'Packaging',
      sku: 'DM-THM-46',
      unit: 'rolls',
      warehouseId: 'WH-BLR-01',
      currentStock: 950,
      reservedStock: 120,
      reorderLevel: 400,
      safetyStock: 150,
      leadTimeDays: 3,
      averageDailyDemand: 75,
      supplierIds: ['SUP-C'],
      incomingQuantity: 0,
    },
    {
      productId: 'PRD-SIG-100',
      productName: 'Dunder Mifflin Signature Watermark',
      paperType: '100gsm Watermark',
      paperSize: 'Letter',
      productCategory: 'Executive Line',
      sku: 'DM-SIG-100',
      unit: 'boxes',
      warehouseId: 'WH-BLR-01',
      currentStock: 20,
      reservedStock: 20,
      reorderLevel: 90,
      safetyStock: 35,
      leadTimeDays: 5,
      averageDailyDemand: 18,
      supplierIds: ['SUP-A', 'SUP-D'],
      incomingQuantity: 0,
    },
  ];

  const today = new Date();
  const createdItems = [];

  for (const spec of inventorySpecs) {
    const item = await InventoryItem.create({
      ...spec,
      lastRestockedAt: new Date(today.getTime() - 4 * 86400000),
    });
    createdItems.push(item);

    await InventoryTransaction.create({
      productId: item.productId,
      sku: item.sku,
      warehouseId: item.warehouseId,
      type: 'adjustment',
      quantityDelta: item.currentStock,
      previousStock: 0,
      newStock: item.currentStock,
      reason: 'Initial warehouse inventory baseline seed',
      performedBy: 'PaperFlow Seed Service',
      performedByRole: 'system',
    });

    // Seed 35 days of realistic historical demand so RandomForestRegressor trains with >= 28 days
    for (let d = 35; d >= 1; d--) {
      const dt = new Date(today.getTime() - d * 86400000);
      const dow = dt.getDay(); // 0=Sun, 6=Sat
      const weekendFactor = dow === 0 || dow === 6 ? 0.85 : 1.06;
      const wave = 1 + 0.08 * Math.sin(d * 0.45);
      const qty = Math.max(
        1,
        Math.round(spec.averageDailyDemand * weekendFactor * wave)
      );
      await DemandHistory.upsertDaily({
        productId: item.productId,
        warehouseId: item.warehouseId,
        date: dt.toISOString().slice(0, 10),
        quantityConsumed: qty,
        ordersCount: Math.max(1, Math.round(qty / 15)),
        source: 'demo_seed',
      });
    }

    await runForecastForItem(item, 7);
    await runForecastForItem(item, 14);
    await runForecastForItem(item, 30);
    await evaluateInventoryItemRisk(item, {
      generateAlertsAndRecs: true,
      triggerReason: 'Initial inventory risk & replenishment evaluation',
    });
  }

  return { seededInventory: true, items: createdItems.length };
}

export async function seedDatabase(options: { forceReset?: boolean } = {}) {
  const existingShipments = await Shipment.countDocuments();
  if (existingShipments > 0 && !options.forceReset) {
    await ensureDefaultUsers();
    await seedInventoryData();
    return {
      seeded: false,
      shipments: existingShipments,
      message: 'Database already contains shipment records.',
    };
  }

  if (options.forceReset) {
    gpsSimulationService.stopAll();
    // Truncate tables cleanly to reclaim pg_toast and heap pages
    await execSql(
      'TRUNCATE TABLE replenishment_requests, stock_alerts, reorder_recommendations, stock_forecasts, demand_history, inventory_transactions, inventory_items, notifications, shipments, drivers, vehicles, warehouses, suppliers, users CASCADE;'
    );
  }

  // 1. Seed Users (Admin, Dispatcher, Warehouse Operator, Driver)
  await ensureDefaultUsers();

  // 2. Seed Suppliers (Karnataka Paper Mills & Distribution Partners)
  const suppliers = await Supplier.insertMany([
    {
      supplierId: 'SUP-A',
      name: 'Supplier A — West Coast Paper Mills (Dandeli)',
      contactName: 'David Wallace',
      phone: '+91-80-4110-1400',
      email: 'orders@westcoastpaper-demo.in',
      address: 'Bangur Nagar, Dandeli, Uttara Kannada, Karnataka 581325',
      paperSpecialties: ['A4 Copy Paper', 'Letter 20lb Bond', 'Laser Gloss'],
      reliabilityScore: 98,
    },
    {
      supplierId: 'SUP-B',
      name: 'Mysore Paper Mills Reserve (Bhadravati)',
      contactName: 'Karen Filippelli',
      phone: '+91-8282-270-172',
      email: 'supply@mpmpaper-demo.in',
      address: 'Paper Town, Bhadravati, Shivamogga, Karnataka 577302',
      paperSpecialties: ['Recycled 100% Post-Consumer', 'Legal Bond', 'Cardstock'],
      reliabilityScore: 94,
    },
    {
      supplierId: 'SUP-C',
      name: 'Nanjangud Kraft & Specialty Mill',
      contactName: 'Charles Miner',
      phone: '+91-8221-225-118',
      email: 'logistics@nanjangudpaper-demo.in',
      address: 'Thandavapura Industrial Area, Nanjangud, Mysuru, Karnataka 571301',
      paperSpecialties: ['Heavyweight Cardstock', 'Thermal Receipt Rolls', 'Thermal Label Stock'],
      reliabilityScore: 92,
    },
    {
      supplierId: 'SUP-D',
      name: 'Malnad Agro-Pulp & Paper Reserve',
      contactName: 'Roger Prince',
      phone: '+91-80-4220-1630',
      email: 'dispatch@malnadpaper-demo.in',
      address: 'Plot 18, Whitefield Export Promotion Park, Bengaluru, Karnataka 560066',
      paperSpecialties: ['Eco Kraft', 'Presentation Glossy', 'Bulk Reams'],
      reliabilityScore: 95,
    },
  ]);

  // 3. Seed Warehouses & Distribution Centers (India — Karnataka)
  const warehouses = await Warehouse.insertMany([
    {
      warehouseId: 'WH-BLR-01',
      code: 'BLR-01',
      name: 'Bengaluru Central Warehouse',
      type: 'origin',
      city: 'Bengaluru',
      state: 'KA',
      address: 'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
      coordinates: { lat: 13.0285, lng: 77.5197 },
      capacityBoxes: 50000,
    },
    {
      warehouseId: 'WH-MYS-01',
      code: 'MYS-DC',
      name: 'Mysuru Distribution Center',
      type: 'destination',
      city: 'Mysuru',
      state: 'KA',
      address: 'Hebbal Industrial Estate, Ring Road, Mysuru, Karnataka 570016',
      coordinates: { lat: 12.3526, lng: 76.6122 },
      capacityBoxes: 35000,
    },
    {
      warehouseId: 'WH-UBL-01',
      code: 'UBL-HUB',
      name: 'Hubballi North Hub',
      type: 'destination',
      city: 'Hubballi',
      state: 'KA',
      address: 'Tarihal Industrial Area, Gokul Road, Hubballi, Karnataka 580030',
      coordinates: { lat: 15.3647, lng: 75.124 },
      capacityBoxes: 28000,
    },
    {
      warehouseId: 'WH-MNG-01',
      code: 'MNG-02',
      name: 'Mangaluru Coastal Depot',
      type: 'destination',
      city: 'Mangaluru',
      state: 'KA',
      address: 'Baikampady Industrial Area, New Mangalore Port Rd, Mangaluru, Karnataka 575011',
      coordinates: { lat: 12.9592, lng: 74.8124 },
      capacityBoxes: 20000,
    },
    {
      warehouseId: 'WH-BGM-01',
      code: 'BGM-01',
      name: 'Belagavi Border Fulfillment',
      type: 'destination',
      city: 'Belagavi',
      state: 'KA',
      address: 'Udyambag Industrial Estate, Khanapur Rd, Belagavi, Karnataka 590008',
      coordinates: { lat: 15.8297, lng: 74.4977 },
      capacityBoxes: 18000,
    },
    {
      warehouseId: 'WH-KLB-01',
      code: 'KLB-DC',
      name: 'Kalaburagi Deccan Hub',
      type: 'destination',
      city: 'Kalaburagi',
      state: 'KA',
      address: 'Nandur Kesaratgi Industrial Area, Shahabad Rd, Kalaburagi, Karnataka 585102',
      coordinates: { lat: 17.3297, lng: 76.8343 },
      capacityBoxes: 32000,
    },
    {
      warehouseId: 'WH-TMK-01',
      code: 'TMK-01',
      name: 'Tumakuru NH-48 Cross-Dock',
      type: 'hub',
      city: 'Tumakuru',
      state: 'KA',
      address: 'Vasanthanarasapura Industrial Area, NH-48, Tumakuru, Karnataka 572138',
      coordinates: { lat: 13.4126, lng: 77.0439 },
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
      phone: '+91-98450-10101',
      licenseNumber: 'KA-01-DL-88412',
      status: 'on_route',
    },
    {
      driverId: 'DRV-002',
      name: 'Roy Anderson',
      phone: '+91-98450-10102',
      licenseNumber: 'KA-09-DL-77109',
      status: 'on_route',
    },
    {
      driverId: 'DRV-003',
      name: 'Madge Madsen',
      phone: '+91-98450-10103',
      licenseNumber: 'KA-25-DL-65920',
      status: 'on_route',
    },
    {
      driverId: 'DRV-004',
      name: 'Lonny Collins',
      phone: '+91-98450-10104',
      licenseNumber: 'KA-19-DL-49201',
      status: 'available',
    },
    {
      driverId: 'DRV-005',
      name: 'Nate Nickerson',
      phone: '+91-98450-10105',
      licenseNumber: 'KA-22-DL-31845',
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
      orderReference: 'PO-MYS-8841',
      product: { name: 'A4 Copy Paper', category: 'Office Copy', paperType: '80gsm Bright White', sku: 'DM-A4-500' },
      quantity: 500,
      unit: 'boxes',
      priority: 'express',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 1, // Bengaluru -> Mysuru
      vehicleIdx: 0, // Truck DM-TRK-01
      driverIdx: 0,
      status: 'In Transit',
      progressFraction: 0.48,
      dispatchOffsetHours: -2,
      expectedOffsetHours: 3,
      etaOffsetHours: 2.2,
      notes: 'Primary Mysuru corporate fulfillment load via NH-275 — live visibility priority',
    },
    {
      shipmentId: 'DM-SHP-1002',
      trackingNumber: 'DM-2026-0002',
      orderReference: 'PO-UBL-4410',
      product: { name: 'Letter 20lb Bond Reams', category: 'Commercial Print', paperType: '75gsm Acid-Free', sku: 'DM-LTR-20' },
      quantity: 850,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 2, // Bengaluru -> Hubballi
      vehicleIdx: 1,
      driverIdx: 1,
      status: 'Delayed',
      progressFraction: 0.56,
      dispatchOffsetHours: -5,
      expectedOffsetHours: -0.5,
      etaOffsetHours: 1.4,
      delayReason: 'NH-48 lane restriction near Chitradurga toll plaza',
      notes: 'Customer notified of revised arrival window',
    },
    {
      shipmentId: 'DM-SHP-1003',
      trackingNumber: 'DM-2026-0003',
      orderReference: 'PO-MNG-3320',
      product: { name: '100% Recycled Copy Paper', category: 'Eco Office', paperType: '80gsm Recycled', sku: 'DM-ECO-100' },
      quantity: 320,
      unit: 'boxes',
      priority: 'express',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 3, // Bengaluru -> Mangaluru
      vehicleIdx: 2,
      driverIdx: 2,
      status: 'In Transit',
      progressFraction: 0.72,
      dispatchOffsetHours: -3,
      expectedOffsetHours: 0.4, // Within 30m at-risk buffer!
      etaOffsetHours: 0.3,
      notes: 'Tight window across Shiradi Ghat / Sakleshpur NH-75 corridor (At Risk)',
    },
    {
      shipmentId: 'DM-SHP-1004',
      trackingNumber: 'DM-2026-0004',
      orderReference: 'PO-KLB-7712',
      product: { name: 'Heavyweight Presentation Cardstock', category: 'Specialty Stock', paperType: '250gsm Matte Cover', sku: 'DM-CRD-250' },
      quantity: 420,
      unit: 'boxes',
      priority: 'critical',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 5, // Bengaluru -> Kalaburagi
      vehicleIdx: 5,
      driverIdx: 4,
      status: 'Delayed',
      progressFraction: 0.38,
      dispatchOffsetHours: -6,
      expectedOffsetHours: -1.2,
      etaOffsetHours: 2.5,
      delayReason: 'Weighbridge inspection + NH-150A freight backlog near Raichur',
    },
    {
      shipmentId: 'DM-SHP-1005',
      trackingNumber: 'DM-2026-0005',
      orderReference: 'PO-MYS-8855',
      product: { name: 'Laser Glossy Brochure Paper', category: 'Marketing Print', paperType: '120gsm Coated', sku: 'DM-GLS-120' },
      quantity: 280,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 0,
      originIdx: 0,
      destIdx: 1, // Bengaluru -> Mysuru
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
      orderReference: 'PO-BGM-1190',
      product: { name: 'Legal Size 8.5x14 Bond', category: 'Legal Supply', paperType: '90gsm Cotton Blend', sku: 'DM-LGL-90' },
      quantity: 600,
      unit: 'boxes',
      priority: 'standard',
      supplierIdx: 1,
      originIdx: 0,
      destIdx: 4, // Bengaluru -> Belagavi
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
      orderReference: 'PO-TMK-5501',
      product: { name: 'Thermal Shipping Labels (Bulk)', category: 'Packaging', paperType: 'Direct Thermal 4x6', sku: 'DM-THM-46' },
      quantity: 1100,
      unit: 'rolls',
      priority: 'express',
      supplierIdx: 2,
      originIdx: 0,
      destIdx: 6, // Bengaluru -> Tumakuru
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
      orderReference: 'PO-MYS-8700',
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
      orderReference: 'PO-UBL-4312',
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
      orderReference: 'PO-MNG-3199',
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
      orderReference: 'PO-KLB-7580',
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
      orderReference: 'PO-MYS-8902',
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
      orderReference: 'PO-BGM-1204',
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
      orderReference: 'PO-UBL-4488',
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
      orderReference: 'PO-TMK-5530',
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
      delayReason: 'Awaiting e-way bill & dock clearance confirmation at Tumakuru Cross-Dock',
    },
    {
      shipmentId: 'DM-SHP-1016',
      trackingNumber: 'DM-2026-0016',
      orderReference: 'PO-MYS-8950',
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
    {
      shipmentId: 'DM-SHP-1017',
      trackingNumber: 'DM-2026-0017',
      orderReference: 'PO-BLR-9100',
      product: { name: 'A4 Copy Paper', category: 'Office Copy', paperType: '80gsm Bright White', sku: 'DM-A4-500' },
      quantity: 50,
      unit: 'boxes',
      priority: 'critical',
      supplierIdx: 0,
      originIdx: 6, // Tumakuru NH-48 Cross-Dock -> Bengaluru Central Warehouse (Incoming Replenishment Demo)
      destIdx: 0,
      vehicleIdx: 3,
      driverIdx: 0,
      status: 'In Transit',
      progressFraction: 0.35,
      dispatchOffsetHours: -4,
      expectedOffsetHours: 48,
      etaOffsetHours: 48,
      notes: 'Checkpoint 2 Demo: 50 boxes A4 Copy Paper inbound to Bengaluru Central Warehouse (expected in 2 days)',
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
        notes: `Departed ${orig.city} hub`,
      });
    }
    if (['In Transit', 'Arrived at Checkpoint', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'].includes(spec.status)) {
      statusHistory.push({
        status: 'In Transit',
        timestamp: new Date(dispatchDate.getTime() + 25 * 60000),
        location: `Karnataka Highway Corridor (${orig.city} → ${dest.city})`,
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
      description: `${shp2.shipmentId} to Hubballi delayed due to NH-48 lane restriction near Chitradurga.`,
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
      description: `${shp4.shipmentId} to Kalaburagi delayed near Raichur weighbridge.`,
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
      description: `${shp3.shipmentId} to Mangaluru has narrow arrival margin across Shiradi Ghat.`,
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
      description: `${shp1.shipmentId} (${shp1.trackingNumber}) carrying 500 boxes of A4 Copy Paper is in transit to Mysuru.`,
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
      description: `${shp8.shipmentId} delivered ahead of schedule at Mysuru Distribution Center.`,
      eventType: 'shipment:delivered',
      severity: 'success',
      read: true,
      timestamp: hours(-19),
    },
  ]);

  const invSummary = await seedInventoryData({ force: Boolean(options.forceReset) });

  return {
    seeded: true,
    shipments: createdShipments.length,
    suppliers: suppliers.length,
    warehouses: warehouses.length,
    vehicles: vehicles.length,
    drivers: drivers.length,
    inventoryItems: invSummary.items,
  };
}
