import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();
const pad = (n) => String(n).padStart(4, '0');
const date = (s) => new Date(s + 'T00:00:00.000Z');

async function main() {
  console.log('Clearing existing data…');
  await db.disposal.deleteMany();
  await db.movement.deleteMany();
  await db.activity.deleteMany();
  await db.asset.deleteMany();
  await db.codeSequence.deleteMany();
  await db.station.deleteMany();
  await db.authority.deleteMany();
  await db.vendor.deleteMany();
  // Users hold a foreign key to Employee, so they have to go first.
  await db.user.deleteMany();
  await db.employee.deleteMany();
  await db.assetType.deleteMany();
  await db.business.deleteMany();

  /* ----------------------------------------------------------- businesses -- */
  // The group has exactly two businesses. The demo rows further down were written
  // against three older placeholder companies, so those keys are pointed at these two.
  const XG = await db.business.create({ data: { code: 'XG', short: 'XG', name: 'XPERTS GLOBAL' } });
  const HOO = await db.business.create({ data: { code: 'HOO', short: 'HOO', name: 'HOOPOE STUDIO' } });
  const businesses = { 'AWM-IT': XG, 'AWM-LOG': HOO, 'AWM-TRD': HOO };

  /* ---------------------------------------------------------- asset types -- */
  // One type per category per business: LAP-XG, LAP-HOO and so on.
  const types = {};
  for (const t of [
    { code: 'LAP', name: 'Laptop & Notebook' },
    { code: 'DSK', name: 'Desktop & Workstation' },
    { code: 'FUR', name: 'Office Furniture' },
    { code: 'VEH', name: 'Vehicle' },
    { code: 'NET', name: 'Network Equipment' },
    { code: 'GEN', name: 'Generator & Power' },
    { code: 'HVC', name: 'HVAC & Cooling' },
  ]) {
    for (const b of [XG, HOO]) {
      const code = `${t.code}-${b.short}`;
      types[code] = await db.assetType.create({ data: { code, name: t.name, depRate: 0 } });
    }
  }

  /* ----------------------------------------------------------- employees --- */
  const employees = {};
  for (const [key, name, designation, dept, email] of [
    ['E1', 'Bilal Ahmed', 'Sales Executive', 'Sales', 'bilal.ahmed@example.com'],
    ['E2', 'Ayesha Siddiqui', 'Finance Manager', 'Finance', 'ayesha.siddiqui@example.com'],
    ['E3', 'Usman Tariq', 'IT Administrator', 'IT', 'usman.tariq@example.com'],
    ['E4', 'Fatima Noor', 'HR Officer', 'Human Resources', 'fatima.noor@example.com'],
    ['E5', 'Hamza Sheikh', 'Operations Supervisor', 'Operations', 'hamza.sheikh@example.com'],
    ['E6', 'Zainab Ali', 'Sales Executive', 'Sales', 'zainab.ali@example.com'],
    ['E7', 'Kashif Mahmood', 'Warehouse Incharge', 'Logistics', 'kashif.mahmood@example.com'],
    ['E8', 'Unassigned / Pool', 'Store Holding', 'Store', null],
  ]) employees[key] = await db.employee.create({ data: { name, designation, dept, email } });

  /* ---------------------------------------------------------------- users -- */
  // Portal accounts are managed on their own screen. Two of these are linked to
  // people in the employee directory, which is the usual arrangement.
  await db.user.create({
    data: { email: 'admin@example.com', name: 'M. Abdullah', role: 'ADMIN', password: await bcrypt.hash('admin1234', 10) },
  });
  await db.user.create({
    data: {
      email: 'controller@example.com', name: 'Usman Tariq', role: 'CONTROLLER',
      password: await bcrypt.hash('control1234', 10), employeeId: employees.E3.id,
    },
  });
  await db.user.create({
    data: {
      email: 'viewer@example.com', name: 'Ayesha Siddiqui', role: 'VIEWER',
      password: await bcrypt.hash('viewer1234', 10), employeeId: employees.E2.id,
    },
  });

  /* --------------------------------------------------------- authorities --- */
  const authorities = {};
  for (const [key, name, title, biz] of [
    ['A1', 'Abdul Aziz Hassan', 'Chief Executive Officer', 'AWM-IT'],
    ['A2', 'Muhammad Abdullah', 'Director of Operations', 'AWM-IT'],
    ['A3', 'Ash Yacoub', 'President', 'AWM-LOG'],
    ['A4', 'Hassan Kazmi', 'Operations Partner', 'AWM-TRD'],
    ['A5', 'Sana Rehman', 'Finance Controller', 'AWM-IT'],
  ]) authorities[key] = await db.authority.create({ data: { name, title, businessId: businesses[biz].id } });

  /* -------------------------------------------------------------- vendors -- */
  const vendors = {};
  for (const [key, name, description, contact, ntn, address] of [
    ['V1', 'Techno Systems Pvt Ltd', 'IT hardware supplier, corporate accounts', '+92 21 3455 8890', '3827461-5', 'Shahrah-e-Faisal, Karachi'],
    ['V2', 'Interwood Mobel', 'Office furniture and fit-out', '+92 21 3494 1122', '1194823-2', 'Korangi Industrial Area, Karachi'],
    ['V3', 'Toyota Southern Motors', 'Fleet vehicles and servicing', '+92 21 3277 4400', '0938471-8', 'M.T. Khan Road, Karachi'],
    ['V4', 'NetLink Distributors', 'Switches, routers, structured cabling', '+92 21 3466 7712', '5540192-3', 'Gulshan-e-Iqbal, Karachi'],
    ['V5', 'PowerGen Solutions', 'Generators, UPS and power maintenance', '+92 21 3588 9033', '2298471-9', 'SITE Area, Karachi'],
    ['V6', 'CoolAir Engineering', 'HVAC installation and annual maintenance', '+92 21 3421 6655', '7712043-1', 'Nazimabad, Karachi'],
    ['V7', 'Dayton Office Supply Co.', 'US office consumables and equipment', '+1 937 555 0142', null, 'Dayton, Ohio, USA'],
  ]) vendors[key] = await db.vendor.create({ data: { name, description, contact, ntn, address } });

  /* ------------------------------------------------------------- stations -- */
  const stations = {};
  for (const [key, name, biz, city, address, type] of [
    ['S1', 'Karachi Head Office', 'AWM-IT', 'Karachi', 'Metro Trade Center, Gulistan-e-Johar', 'OFFICE'],
    ['S2', 'Karachi Sales Floor', 'AWM-IT', 'Karachi', 'Metro Trade Center, 4th Floor', 'OPERATIONS'],
    ['S3', 'Dayton Office', 'AWM-TRD', 'Dayton', 'Dayton, Ohio', 'OFFICE'],
    ['S4', 'Port Qasim Warehouse', 'AWM-LOG', 'Karachi', 'Port Qasim Authority Zone', 'WAREHOUSE'],
    ['S5', 'Lahore Liaison', 'AWM-TRD', 'Lahore', 'Gulberg III, Lahore', 'OFFICE'],
    ['S6', 'Store & Spares', 'AWM-IT', 'Karachi', 'Metro Trade Center, Basement', 'STORE'],
  ]) stations[key] = await db.station.create({ data: { name, businessId: businesses[biz].id, city, address, type } });

  /* --------------------------------------------------------------- assets -- */
  const ROWS = [
    ['LAP', 'AWM-IT', 'S2', 'E1', '2023-02-14', 'V1', 'PO-2023-0114', 285000, 33.3, 'ACTIVE', 'Dell Latitude 5440, i7 13th gen, 16GB / 512GB NVMe'],
    ['LAP', 'AWM-IT', 'S2', 'E6', '2023-02-14', 'V1', 'PO-2023-0114', 285000, 33.3, 'ACTIVE', 'Dell Latitude 5440, i7 13th gen, 16GB / 512GB NVMe'],
    ['LAP', 'AWM-IT', 'S1', 'E2', '2024-06-03', 'V1', 'PO-2024-0331', 412000, 33.3, 'ACTIVE', 'MacBook Air M3, 16GB / 512GB, finance workstation'],
    ['LAP', 'AWM-IT', 'S1', 'E3', '2024-09-19', 'V1', 'PO-2024-0512', 318000, 33.3, 'REPAIR', 'Lenovo ThinkPad T14s, keyboard replacement pending'],
    ['LAP', 'AWM-TRD', 'S3', 'E5', '2022-11-02', 'V7', 'PO-2022-0908', 240000, 33.3, 'ACTIVE', 'HP EliteBook 840 G9, Dayton office'],
    ['DSK', 'AWM-IT', 'S2', 'E8', '2022-08-11', 'V1', 'PO-2022-0655', 165000, 25, 'ACTIVE', 'HP ProDesk 400 G9 + 24in monitor, floor station 04'],
    ['DSK', 'AWM-IT', 'S2', 'E8', '2022-08-11', 'V1', 'PO-2022-0655', 165000, 25, 'ACTIVE', 'HP ProDesk 400 G9 + 24in monitor, floor station 05'],
    ['DSK', 'AWM-IT', 'S6', 'E8', '2022-08-11', 'V1', 'PO-2022-0655', 165000, 25, 'IDLE', 'HP ProDesk 400 G9, held in store as spare'],
    ['DSK', 'AWM-IT', 'S2', 'E8', '2021-04-22', 'V1', 'PO-2021-0203', 128000, 25, 'SCRAPPED', 'Dell OptiPlex 3080, motherboard failure'],
    ['FUR', 'AWM-IT', 'S1', 'E8', '2021-01-18', 'V2', 'PO-2021-0044', 890000, 10, 'ACTIVE', 'Executive suite: 3 desks, 12 chairs, 2 storage units'],
    ['FUR', 'AWM-IT', 'S2', 'E8', '2023-05-30', 'V2', 'PO-2023-0288', 1240000, 10, 'ACTIVE', 'Sales floor workstations, 20 seats with partitions'],
    ['FUR', 'AWM-LOG', 'S4', 'E8', '2020-07-09', 'V2', 'PO-2020-0511', 320000, 10, 'ACTIVE', 'Warehouse racking and packing benches'],
    ['VEH', 'AWM-LOG', 'S4', 'E7', '2021-03-25', 'V3', 'PO-2021-0126', 4850000, 20, 'ACTIVE', 'Toyota Hilux Revo, fleet unit 01, reg BLA-2244'],
    ['VEH', 'AWM-TRD', 'S1', 'E5', '2022-06-14', 'V3', 'PO-2022-0402', 5320000, 20, 'ACTIVE', 'Toyota Corolla Altis Grande, reg BKX-8891'],
    ['VEH', 'AWM-LOG', 'S4', 'E7', '2019-09-30', 'V3', 'PO-2019-0741', 3960000, 20, 'SOLD', 'Suzuki Bolan cargo van, disposed at book value'],
    ['NET', 'AWM-IT', 'S1', 'E3', '2023-08-07', 'V4', 'PO-2023-0455', 640000, 20, 'ACTIVE', 'Cisco Catalyst 9200 24-port + SFP modules'],
    ['NET', 'AWM-IT', 'S2', 'E3', '2023-08-07', 'V4', 'PO-2023-0455', 195000, 20, 'ACTIVE', 'Ubiquiti UniFi access points, 6 units, floor coverage'],
    ['NET', 'AWM-LOG', 'S4', 'E3', '2024-02-19', 'V4', 'PO-2024-0087', 285000, 20, 'ACTIVE', 'Warehouse mesh network and CCTV switch'],
    ['GEN', 'AWM-IT', 'S1', 'E5', '2022-04-04', 'V5', 'PO-2022-0219', 2450000, 15, 'ACTIVE', 'Perkins 60 kVA diesel generator with ATS'],
    ['GEN', 'AWM-LOG', 'S4', 'E5', '2020-12-15', 'V5', 'PO-2020-0888', 1780000, 15, 'REPAIR', 'Cummins 45 kVA, alternator rewinding in progress'],
    ['HVC', 'AWM-IT', 'S2', 'E5', '2023-03-21', 'V6', 'PO-2023-0177', 980000, 12.5, 'ACTIVE', 'Ductable AC, 12 ton, sales floor'],
    ['HVC', 'AWM-IT', 'S1', 'E5', '2023-03-21', 'V6', 'PO-2023-0177', 445000, 12.5, 'ACTIVE', 'Split units, 6 x 1.5 ton, head office rooms'],
    ['HVC', 'AWM-TRD', 'S5', 'E5', '2021-06-11', 'V6', 'PO-2021-0334', 265000, 12.5, 'IDLE', 'Split units, 3 x 1.5 ton, Lahore liaison office'],
    ['LAP', 'AWM-LOG', 'S4', 'E7', '2024-11-28', 'V1', 'PO-2024-0693', 268000, 33.3, 'ACTIVE', 'Acer TravelMate, warehouse dispatch terminal'],
    ['FUR', 'AWM-TRD', 'S3', 'E8', '2024-01-16', 'V7', 'PO-2024-0021', 410000, 10, 'ACTIVE', 'Dayton office furniture package'],
    ['VEH', 'AWM-IT', 'S1', 'E1', '2025-01-20', 'V3', 'PO-2025-0009', 6100000, 20, 'ACTIVE', 'Toyota Fortuner, executive vehicle, reg BQR-1177'],
  ];

  const approvers = ['A1', 'A2', 'A2', 'A3', 'A5', 'A2'];
  const spots = ['Room 201', 'Floor 4 · Bay A', 'Bay 3', 'Reception', 'Server room', 'Store rack B2'];
  const counters = {};    // per new type prefix, e.g. LAP-XG
  const oldCounters = {}; // the demo transactions below still refer to the old codes
  const assetsByCode = {};

  for (let i = 0; i < ROWS.length; i++) {
    const [base, biz, stn, emp, when, vend, po, cost, rate, status, detail] = ROWS[i];
    const type = `${base}-${businesses[biz].short}`;
    counters[type] = (counters[type] || 0) + 1;
    const code = `${type}-${pad(counters[type])}`;
    const oldKey = `${base}-${biz}`;
    oldCounters[oldKey] = (oldCounters[oldKey] || 0) + 1;
    const oldCode = `${base}-${{ 'AWM-IT': 'AWMIT', 'AWM-LOG': 'AWMLG', 'AWM-TRD': 'AWMTR' }[biz]}-${pad(oldCounters[oldKey])}`;
    const retired = ['SOLD', 'SCRAPPED', 'DISPOSED'].includes(status);

    const asset = await db.asset.create({
      data: {
        code,
        assetTypeId: types[type].id,
        businessId: businesses[biz].id,
        currentStationId: stations[stn].id,
        employeeId: employees[emp].id,
        officeLocation: `${stations[stn].name} · ${spots[i % spots.length]}`,
        detail,
        procurementDate: date(when),
        procureCompanyId: businesses[biz].id,
        procureVoucherNo: po,
        vendorId: vendors[vend].id,
        approvedById: authorities[approvers[i % approvers.length]].id,
        cost,
        depRate: rate,
        status,
        active: !retired,
        createdDate: date(when),
      },
    });
    assetsByCode[oldCode] = asset;
  }

  // Sequences must continue from where the seed left off.
  for (const type of Object.keys(counters)) {
    const short = type.slice(type.lastIndexOf('-') + 1);
    await db.codeSequence.create({
      data: {
        assetTypeId: types[type].id,
        businessId: (short === 'XG' ? XG : HOO).id,
        next: counters[type] + 1,
      },
    });
  }

  /* ----------------------------------------------------------- activities -- */
  for (const [code, when, auth, description, vend, emp, ref, cost, type] of [
    ['LAP-AWMIT-0004', '2026-07-14', 'A2', 'Keyboard module and battery replacement under paid service', 'V1', 'E3', 'SV-2026-0412', 34500, 'REPAIR'],
    ['GEN-AWMLG-0002', '2026-06-28', 'A3', 'Alternator rewinding, 45 kVA unit, includes site labour', 'V5', 'E5', 'SV-2026-0388', 162000, 'REPAIR'],
    ['DSK-AWMIT-0004', '2026-05-09', 'A5', 'Motherboard failure confirmed, unit written off to scrap', null, 'E3', null, 0, 'SCRAP'],
    ['VEH-AWMLG-0003', '2026-04-17', 'A3', 'Cargo van sold to third party buyer, JV posted by finance', null, 'E7', 'SL-2026-0031', 1420000, 'SELL'],
    ['HVC-AWMIT-0001', '2026-03-02', 'A2', 'Annual maintenance contract, gas charging and coil cleaning', 'V6', 'E5', 'SV-2026-0155', 48000, 'REPAIR'],
    ['VEH-AWMIT-0001', '2026-02-11', 'A1', 'Scheduled 40,000 km service and tyre replacement', 'V3', 'E5', 'SV-2026-0090', 96500, 'REPAIR'],
    ['NET-AWMIT-0001', '2026-01-23', 'A2', 'SFP module replacement, two ports down', 'V4', 'E3', 'SV-2026-0021', 28000, 'REPAIR'],
  ]) {
    const asset = assetsByCode[code];
    if (!asset) { console.warn('skipping activity, no asset', code); continue; }
    await db.activity.create({
      data: {
        assetId: asset.id, type, date: date(when), description,
        approvedById: authorities[auth].id,
        vendorId: vend ? vendors[vend].id : null,
        procureById: emp ? employees[emp].id : null,
        voucherRef: ref, cost,
      },
    });
  }

  /* ------------------------------------------------------------ movements -- */
  for (const [code, when, auth, description, from, to, cost, fromCo, toCo, jv] of [
    ['LAP-AWMIT-0003', '2026-08-04', 'A5', 'Reassigned to finance controller after role change', 'S2', 'S1', 0, 'AWM-IT', 'AWM-IT', 'JV-2026-0771'],
    ['NET-AWMLG-0001', '2026-06-19', 'A3', 'Warehouse switch relocated to new dispatch bay', 'S4', 'S4', 12000, 'AWM-LOG', 'AWM-LOG', 'JV-2026-0640'],
    ['HVC-AWMTR-0001', '2026-05-22', 'A4', 'Units removed from Lahore office and placed in store pending reuse', 'S5', 'S6', 35000, 'AWM-TRD', 'AWM-IT', 'JV-2026-0512'],
    ['DSK-AWMIT-0003', '2026-04-30', 'A2', 'Spare workstation moved to store', 'S2', 'S6', 0, 'AWM-IT', 'AWM-IT', 'JV-2026-0455'],
    ['VEH-AWMTR-0001', '2026-03-15', 'A4', 'Vehicle transferred between group companies at net book value', 'S1', 'S1', 0, 'AWM-TRD', 'AWM-TRD', 'JV-2026-0301'],
  ]) {
    const asset = assetsByCode[code];
    if (!asset) { console.warn('skipping movement, no asset', code); continue; }
    await db.movement.create({
      data: {
        assetId: asset.id, date: date(when), description,
        approvedById: authorities[auth].id,
        fromStationId: stations[from].id, toStationId: stations[to].id,
        fromCompanyId: businesses[fromCo].id, toCompanyId: businesses[toCo].id,
        cost, jvRef: jv,
      },
    });
  }

  /* ------------------------------------------------------------ disposals -- */
  for (const [code, when, auth, description, cost, writtenOut] of [
    ['DSK-AWMIT-0004', '2026-05-14', 'A5', 'Scrapped unit collected by e-waste contractor, no salvage value recovered', 3500, 0],
    ['VEH-AWMLG-0003', '2026-04-20', 'A3', 'Sale proceeds received, asset removed from register, gain posted to other income', 0, 0],
  ]) {
    const asset = assetsByCode[code];
    if (!asset) { console.warn('skipping disposal, no asset', code); continue; }
    await db.disposal.create({
      data: {
        assetId: asset.id, date: date(when), description,
        approvedById: authorities[auth].id, cost, writtenOut,
      },
    });
    await db.asset.update({ where: { id: asset.id }, data: { status: 'DISPOSED', active: false } });
  }

  const total = await db.asset.count();
  console.log(`Seeded ${total} assets, ${Object.keys(vendors).length} vendors, ${Object.keys(stations).length} stations.`);
  console.log('Sign in with admin@example.com / admin1234');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());