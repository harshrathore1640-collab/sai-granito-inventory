import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  HEATMAP_AISLES,
  HEATMAP_BAYS,
  LOT_PROCESSES,
  LOT_THICKNESSES_MM,
  MATERIAL_CATEGORIES,
  STONE_COLORS,
  type MaterialCategory,
} from '../src/shared/constants';
import { computeLotStatus, roundQty } from '../src/shared/quantity';

function hashPasswordNode(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, 100_000, 32, 'sha256');
  return `pbkdf2_sha256$100000$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function sqlStr(v: string | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261225);

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

const BASE_STONES: Record<MaterialCategory, Array<{ name: string; color: string; origin: string }>> = {
  Marble: [
    { name: 'Statuario Venato', color: 'White', origin: 'Carrara, Italy' },
    { name: 'Calacatta Gold', color: 'White', origin: 'Italy' },
    { name: 'Carrara Bianco', color: 'White', origin: 'Italy' },
    { name: 'Michael Angelo', color: 'White', origin: 'Italy' },
    { name: 'Botticino Classico', color: 'Beige / Cream', origin: 'Brescia, Italy' },
    { name: 'Crema Marfil', color: 'Beige / Cream', origin: 'Alicante, Spain' },
    { name: 'Bruno Perla', color: 'Brown', origin: 'Turkey' },
    { name: 'Dark Emperador', color: 'Brown', origin: 'Spain' },
    { name: 'Light Emperador', color: 'Beige / Cream', origin: 'Turkey' },
    { name: 'Nero Marquina', color: 'Black', origin: 'Spain' },
    { name: 'Burberry Beige', color: 'Beige / Cream', origin: 'Turkey' },
    { name: 'Pietra Grey', color: 'Grey', origin: 'Iran' },
    { name: 'William Grey', color: 'Grey', origin: 'Turkey' },
    { name: 'Makrana Albeta', color: 'White', origin: 'Rajasthan, India' },
    { name: 'Banswara Purple', color: 'Multi', origin: 'Rajasthan, India' },
    { name: 'Morwad White', color: 'White', origin: 'Rajasthan, India' },
    { name: 'Forest Green Marble', color: 'Green', origin: 'Udaipur, India' },
    { name: 'Rosso Levanto', color: 'Red', origin: 'Italy' },
    { name: 'Lilac Milas', color: 'White', origin: 'Turkey' },
    { name: 'Golden Portoro', color: 'Black', origin: 'Italy' },
  ],
  Granite: [
    { name: 'Black Galaxy', color: 'Black', origin: 'Andhra Pradesh, India' },
    { name: 'Absolute Black', color: 'Black', origin: 'Telangana, India' },
    { name: 'Kashmir White', color: 'White', origin: 'Tamil Nadu, India' },
    { name: 'Tan Brown', color: 'Brown', origin: 'Telangana, India' },
    { name: 'Alaska White', color: 'White', origin: 'Rajasthan, India' },
    { name: 'Steel Grey', color: 'Grey', origin: 'Andhra Pradesh, India' },
    { name: 'Imperial Red', color: 'Red', origin: 'Karnataka, India' },
    { name: 'Vishcount White', color: 'White', origin: 'Tamil Nadu, India' },
    { name: 'Colonial Gold', color: 'Gold', origin: 'South India' },
    { name: 'Blue Pearl', color: 'Blue', origin: 'Norway' },
    { name: 'Emerald Pearl', color: 'Green', origin: 'Norway' },
    { name: 'Chima Pink', color: 'Pink', origin: 'Rajasthan, India' },
    { name: 'Lakha Red', color: 'Red', origin: 'Rajasthan, India' },
    { name: 'Titanium Gold', color: 'Black', origin: 'Brazil' },
    { name: 'River White', color: 'White', origin: 'Andhra Pradesh, India' },
  ],
  Quartzite: [
    { name: 'Taj Mahal Quartzite', color: 'Beige / Cream', origin: 'Ceará, Brazil' },
    { name: 'Sea Pearl Quartzite', color: 'Green', origin: 'Brazil' },
    { name: 'Cristallo Tiffany', color: 'White', origin: 'Brazil' },
    { name: 'Patagonia Quartzite', color: 'Multi', origin: 'Brazil' },
    { name: 'Blue Roma', color: 'Blue', origin: 'Brazil' },
    { name: 'Mont Blanc', color: 'White', origin: 'Brazil' },
    { name: 'Super White Quartzite', color: 'Grey', origin: 'Brazil' },
    { name: 'Fusion Wow', color: 'Multi', origin: 'Brazil' },
    { name: 'Azul Macaubas', color: 'Blue', origin: 'Bahia, Brazil' },
    { name: 'Perla Venata', color: 'Beige / Cream', origin: 'Brazil' },
  ],
  Travertine: [
    { name: 'Roman Silver Travertine', color: 'Grey', origin: 'Tivoli, Italy' },
    { name: 'Classic Beige Travertine', color: 'Beige / Cream', origin: 'Denizli, Turkey' },
    { name: 'Noce Dark Travertine', color: 'Brown', origin: 'Turkey' },
    { name: 'Red Persian Travertine', color: 'Red', origin: 'Iran' },
    { name: 'Titanium Travertine', color: 'Grey', origin: 'Iran' },
    { name: 'Navona Ivory Travertine', color: 'Beige / Cream', origin: 'Italy' },
  ],
  Onyx: [
    { name: 'Honey Onyx', color: 'Gold', origin: 'Pakistan' },
    { name: 'Green Jade Onyx', color: 'Green', origin: 'Iran' },
    { name: 'White Cloud Onyx', color: 'White', origin: 'Turkey' },
    { name: 'Pink Lady Onyx', color: 'Pink', origin: 'Iran' },
    { name: 'Tiger Gold Onyx', color: 'Brown', origin: 'Mexico' },
    { name: 'Blue Sky Onyx', color: 'Blue', origin: 'Argentina' },
  ],
  Sandstone: [
    { name: 'Teakwood Sandstone', color: 'Brown', origin: 'Kota, India' },
    { name: 'Mint Fossil Sandstone', color: 'Beige / Cream', origin: 'Dholpur, India' },
    { name: 'Agra Red Sandstone', color: 'Red', origin: 'Agra, India' },
    { name: 'Kandla Grey Sandstone', color: 'Grey', origin: 'Bhilwara, India' },
    { name: 'Rainbow Sandstone', color: 'Multi', origin: 'Jodhpur, India' },
    { name: 'Autumn Brown Sandstone', color: 'Brown', origin: 'Bundi, India' },
  ],
  Limestone: [
    { name: 'Kota Blue Limestone', color: 'Blue', origin: 'Kota, India' },
    { name: 'Tandur Yellow Limestone', color: 'Gold', origin: 'Telangana, India' },
    { name: 'Jura Beige Limestone', color: 'Beige / Cream', origin: 'Germany' },
    { name: 'Kadappa Black Limestone', color: 'Black', origin: 'Andhra Pradesh, India' },
    { name: 'Moca Cream Limestone', color: 'Beige / Cream', origin: 'Portugal' },
    { name: 'Pietra Serena', color: 'Grey', origin: 'Italy' },
  ],
  'Other Natural Stones': [
    { name: 'Jak Black Slate', color: 'Black', origin: 'Himachal, India' },
    { name: 'Copper Quartz Slate', color: 'Multi', origin: 'Rajasthan, India' },
    { name: 'Basaltina Lava Stone', color: 'Grey', origin: 'Italy' },
    { name: 'Silver Quartzite Ledger', color: 'Grey', origin: 'Haryana, India' },
    { name: 'Porphyry Cobble Stone', color: 'Brown', origin: 'Italy' },
    { name: 'Venetian Terrazzo Slab', color: 'Multi', origin: 'Gujarat, India' },
  ],
};

const SERIES_VARIANTS = [
  'Prime',
  'Royal',
  'Select',
  'Signature',
  'Extra',
  'Classic',
  'Reserve',
  'Elite',
  'Imperial',
  'Vein-Cut',
  'Cross-Cut',
  'Bookmatch',
  'Diamond',
  'Heritage',
  'Monarch',
  'Opus',
  'Grand',
  'Luxe',
  'Master',
  'Studio',
];

const CUSTOMERS = [
  'Oberoi Hospitality Group',
  'DLF Crest Residences',
  'Prestige Estates Bangalore',
  'Lodha Luxury Interiors',
  'Taj Palace Renovation Desk',
  'Studio Lotus Architects',
  'Marriott International India',
  'Aurobindo Realty Hyderabad',
  'Hiranandani Commercial',
  'K Raheja Corp Projects',
  'Emirates Stone Imports LLC',
  'Al Habtoor Interiors Dubai',
];

const SUPPLIERS = [
  'Anatolia Quarry Exports',
  'Carrara Block Consortium',
  'Rajasthan Stone Mines Ltd',
  'Vitoria Granite Brazil',
  'Kishangarh GangSaw Mill',
  'Deccan Natural Stones',
];

const nowMs = Date.now();
const isoDaysAgo = (days: number, hour = 10) => {
  const d = new Date(nowMs - days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hour, Math.floor(rng() * 55), 0, 0);
  return d.toISOString();
};

const lines: string[] = [];
lines.push('-- Sai Granito Enterprise Inventory Seed (450 Materials, 900+ Lots)');
lines.push('PRAGMA foreign_keys = ON;');
lines.push('DELETE FROM stock_transactions;');
lines.push('DELETE FROM lot_holds;');
lines.push('DELETE FROM lots;');
lines.push('DELETE FROM media_assets;');
lines.push('DELETE FROM materials;');
lines.push('DELETE FROM notifications;');
lines.push('DELETE FROM sessions;');
lines.push('DELETE FROM warehouses;');
lines.push('DELETE FROM users;');
lines.push('DELETE FROM app_settings;');
lines.push('DELETE FROM sync_state;');
lines.push('');

// 1. Users
const adminHash = hashPasswordNode('Admin@1234');
const salesHash = hashPasswordNode('Sales@1234');
const createdBase = isoDaysAgo(180, 8);

const seedUsers = [
  { id: 'usr_admin_01', name: 'Vikram Rathore', email: 'admin@saigranito.com', phone: '+91 98290 11001', hash: adminHash, role: 'admin' },
  { id: 'usr_sales_01', name: 'Aarav Mehta', email: 'sales1@saigranito.com', phone: '+91 98290 22001', hash: salesHash, role: 'salesman' },
  { id: 'usr_sales_02', name: 'Priya Sharma', email: 'sales2@saigranito.com', phone: '+91 98290 22002', hash: salesHash, role: 'salesman' },
  { id: 'usr_sales_03', name: 'Rohan Kapoor', email: 'sales3@saigranito.com', phone: '+91 98290 22003', hash: salesHash, role: 'salesman' },
];

for (const u of seedUsers) {
  lines.push(
    `INSERT INTO users (id, name, email, phone, password_hash, role, status, avatar_url, last_login_at, created_at, updated_at) VALUES (${sqlStr(u.id)}, ${sqlStr(u.name)}, ${sqlStr(u.email)}, ${sqlStr(u.phone)}, ${sqlStr(u.hash)}, ${sqlStr(u.role)}, 'active', NULL, ${sqlStr(isoDaysAgo(1, 9))}, ${sqlStr(createdBase)}, ${sqlStr(createdBase)});`,
  );
}
lines.push('');

// 2. Warehouses
const seedWarehouses = [
  {
    id: 'wh_kishangarh',
    code: 'WH-KISHANGARH',
    name: 'Kishangarh Main Yard',
    city: 'Kishangarh, Rajasthan',
    address: 'RIICO Marble Industrial Area Phase-II, Makrana Road',
    manager: 'Rajesh Sharma',
    phone: '+91 1463 245100',
    cap: 280000,
  },
  {
    id: 'wh_jaipur',
    code: 'WH-JAIPUR',
    name: 'Jaipur Export Depot',
    city: 'Jaipur, Rajasthan',
    address: 'Sitapura Industrial Area, Tonk Road',
    manager: 'Mahesh Verma',
    phone: '+91 141 2770412',
    cap: 190000,
  },
  {
    id: 'wh_mumbai',
    code: 'WH-MUMBAI',
    name: 'Mumbai Port Hub',
    city: 'Navi Mumbai, Maharashtra',
    address: 'Taloja MIDC Stone Logistics Park, Near JNPT',
    manager: 'Sandeep Kulkarni',
    phone: '+91 22 2741 8890',
    cap: 160000,
  },
  {
    id: 'wh_morbi',
    code: 'WH-MORBI',
    name: 'Morbi Processing Unit',
    city: 'Morbi, Gujarat',
    address: 'Jetpar Road Industrial Corridor',
    manager: 'Kiran Patel',
    phone: '+91 2822 241920',
    cap: 140000,
  },
];

for (const w of seedWarehouses) {
  lines.push(
    `INSERT INTO warehouses (id, code, name, city, address, manager_name, phone, aisle_count, rack_count, capacity_sq_ft, status, created_at, updated_at) VALUES (${sqlStr(w.id)}, ${sqlStr(w.code)}, ${sqlStr(w.name)}, ${sqlStr(w.city)}, ${sqlStr(w.address)}, ${sqlStr(w.manager)}, ${sqlStr(w.phone)}, 5, 8, ${w.cap}, 'active', ${sqlStr(createdBase)}, ${sqlStr(createdBase)});`,
  );
}
lines.push('');

// 3. Generate 450 Materials
const materialsData: Array<{
  id: string;
  sku: string;
  name: string;
  category: MaterialCategory;
  color: string;
  origin: string;
  createdAt: string;
}> = [];

// Material #1: Ottoman Marble (canonical requirement example)
materialsData.push({
  id: 'mat_001',
  sku: 'SG-MAR-001',
  name: 'Ottoman Marble',
  category: 'Marble',
  color: 'Beige / Cream',
  origin: 'Turkey',
  createdAt: isoDaysAgo(140, 9),
});

const usedNames = new Set<string>(['Ottoman Marble']);
const catPrefixes: Record<MaterialCategory, string> = {
  Marble: 'MAR',
  Granite: 'GRN',
  Quartzite: 'QTZ',
  Travertine: 'TRV',
  Onyx: 'ONX',
  Sandstone: 'SND',
  Limestone: 'LMS',
  'Other Natural Stones': 'OTH',
};

let idx = 2;
let variantPass = 0;
while (materialsData.length < 450) {
  for (const cat of MATERIAL_CATEGORIES) {
    if (materialsData.length >= 450) break;
    const baseList = BASE_STONES[cat];
    for (const base of baseList) {
      if (materialsData.length >= 450) break;
      const variant = SERIES_VARIANTS[(variantPass + idx) % SERIES_VARIANTS.length];
      const batchSuffix = variantPass >= SERIES_VARIANTS.length ? ` S${Math.floor(variantPass / SERIES_VARIANTS.length) + 1}` : '';
      const candidateName = variantPass === 0 ? base.name : `${base.name} ${variant}${batchSuffix}`;
      if (usedNames.has(candidateName)) {
        idx++;
        continue;
      }
      usedNames.add(candidateName);
      const num = String(materialsData.length + 1).padStart(3, '0');
      const id = `mat_${num}`;
      const sku = `SG-${catPrefixes[cat]}-${num}`;
      const daysOld = materialsData.length > 442 ? materialsData.length - 442 : Math.floor(rng() * 150) + 5;
      materialsData.push({
        id,
        sku,
        name: candidateName,
        category: cat,
        color: base.color || pick(STONE_COLORS),
        origin: base.origin,
        createdAt: isoDaysAgo(daysOld, 11),
      });
      idx++;
    }
  }
  variantPass++;
}

for (const m of materialsData) {
  const imgUrl = `/api/media/swatches/${m.id}.svg?color=${encodeURIComponent(m.color)}&category=${encodeURIComponent(m.category)}`;
  const desc = `Export-grade ${m.name} (${m.category}) sourced from ${m.origin}. Carefully gang-saw cut, resin-treated, and calibrated for architectural flooring, cladding, and bespoke interiors.`;
  lines.push(
    `INSERT INTO materials (id, sku, name, category, color, origin, description, primary_image_url, additional_images, videos, reorder_level, default_unit, status, archived_at, created_by, created_at, updated_at) VALUES (${sqlStr(m.id)}, ${sqlStr(m.sku)}, ${sqlStr(m.name)}, ${sqlStr(m.category)}, ${sqlStr(m.color)}, ${sqlStr(m.origin)}, ${sqlStr(desc)}, ${sqlStr(imgUrl)}, '[]', '[]', 250, 'sq_ft', 'active', NULL, 'usr_admin_01', ${sqlStr(m.createdAt)}, ${sqlStr(m.createdAt)});`,
  );
}
lines.push('');

// 4. Generate 903 Lots (Ottoman gets 3 explicit lots; remaining 449 materials get 2 lots each = 901 lots)
interface SeedLot {
  id: string;
  lotNumber: string;
  materialId: string;
  materialName: string;
  thicknessMm: number;
  process: string;
  lengthIn: number;
  widthIn: number;
  slabCount: number;
  unit: 'sq_ft' | 'sq_m' | 'slabs';
  initialQty: number;
  availableQty: number;
  heldQty: number;
  soldQty: number;
  lowThreshold: number;
  warehouseId: string;
  aisle: number;
  bay: string;
  rackLocation: string;
  arrivalDate: string;
  supplier: string;
  status: string;
}

const lotsData: SeedLot[] = [
  {
    id: 'lot_ott_001',
    lotNumber: 'OTT-001',
    materialId: 'mat_001',
    materialName: 'Ottoman Marble',
    thicknessMm: 18,
    process: 'Polished',
    lengthIn: 118,
    widthIn: 72,
    slabCount: 34,
    unit: 'sq_ft',
    initialQty: 1350,
    availableQty: 1200,
    heldQty: 0,
    soldQty: 150,
    lowThreshold: 200,
    warehouseId: 'wh_kishangarh',
    aisle: 1,
    bay: 'C',
    rackLocation: 'Aisle 1 - Rack C',
    arrivalDate: isoDaysAgo(45).slice(0, 10),
    supplier: 'Anatolia Quarry Exports',
    status: 'available',
  },
  {
    id: 'lot_ott_002',
    lotNumber: 'OTT-002',
    materialId: 'mat_001',
    materialName: 'Ottoman Marble',
    thicknessMm: 20,
    process: 'Honed',
    lengthIn: 114,
    widthIn: 70,
    slabCount: 26,
    unit: 'sq_ft',
    initialQty: 1100,
    availableQty: 850,
    heldQty: 150,
    soldQty: 100,
    lowThreshold: 200,
    warehouseId: 'wh_kishangarh',
    aisle: 2,
    bay: 'C',
    rackLocation: 'Aisle 2 - Rack C',
    arrivalDate: isoDaysAgo(32).slice(0, 10),
    supplier: 'Anatolia Quarry Exports',
    status: 'available',
  },
  {
    id: 'lot_ott_003',
    lotNumber: 'OTT-003',
    materialId: 'mat_001',
    materialName: 'Ottoman Marble',
    thicknessMm: 30,
    process: 'Polished',
    lengthIn: 120,
    widthIn: 74,
    slabCount: 18,
    unit: 'sq_ft',
    initialQty: 730,
    availableQty: 650,
    heldQty: 0,
    soldQty: 80,
    lowThreshold: 200,
    warehouseId: 'wh_jaipur',
    aisle: 1,
    bay: 'G',
    rackLocation: 'Aisle 1 - Rack G',
    arrivalDate: isoDaysAgo(18).slice(0, 10),
    supplier: 'Anatolia Quarry Exports',
    status: 'available',
  },
];

let lotCounter = 10;
for (let mIdx = 1; mIdx < materialsData.length; mIdx++) {
  const m = materialsData[mIdx];
  for (let sub = 1; sub <= 2; sub++) {
    lotCounter++;
    const numStr = String(lotCounter).padStart(4, '0');
    const lotNumber = `SG-${numStr}`;
    const id = `lot_${numStr}`;
    const thicknessMm = pick(LOT_THICKNESSES_MM);
    const process = pick(LOT_PROCESSES);
    const wh = pick(seedWarehouses);
    const aisle = pick(HEATMAP_AISLES);
    const bay = pick(HEATMAP_BAYS);
    const rackLocation = `Aisle ${aisle} - Rack ${bay}`;
    const lengthIn = 108 + Math.floor(rng() * 18);
    const widthIn = 64 + Math.floor(rng() * 14);
    const slabCount = 12 + Math.floor(rng() * 32);

    // Every ~45th lot uses sq_m or slabs to demonstrate unit-safe aggregation
    const unit: 'sq_ft' | 'sq_m' | 'slabs' =
      lotCounter % 90 === 0 ? 'slabs' : lotCounter % 65 === 0 ? 'sq_m' : 'sq_ft';

    const roll = rng();
    let availableQty: number;
    let heldQty = 0;
    let soldQty: number;
    const lowThreshold = unit === 'slabs' ? 10 : unit === 'sq_m' ? 35 : 200;

    if (roll < 0.04) {
      // Out of stock (~4% -> ~36 lots)
      availableQty = 0;
      soldQty = unit === 'slabs' ? 24 : 750;
    } else if (roll < 0.12) {
      // Low stock (~8% -> ~72 lots)
      availableQty = unit === 'slabs' ? 6 : unit === 'sq_m' ? 22.5 : roundQty(45 + rng() * 135);
      soldQty = unit === 'slabs' ? 18 : roundQty(300 + rng() * 500);
    } else {
      availableQty =
        unit === 'slabs'
          ? 20 + Math.floor(rng() * 30)
          : unit === 'sq_m'
            ? roundQty(60 + rng() * 140)
            : roundQty(380 + rng() * 1450);
      soldQty = unit === 'slabs' ? 5 : roundQty(50 + rng() * 380);
    }

    if (roll >= 0.15 && roll < 0.22 && availableQty > 250) {
      heldQty = roundQty(80 + rng() * 120);
      availableQty = roundQty(availableQty - heldQty);
    }

    const initialQty = roundQty(availableQty + heldQty + soldQty);
    const status = computeLotStatus({
      availableQty,
      heldQty,
      lowStockThreshold: lowThreshold,
    });

    lotsData.push({
      id,
      lotNumber,
      materialId: m.id,
      materialName: m.name,
      thicknessMm,
      process,
      lengthIn,
      widthIn,
      slabCount,
      unit,
      initialQty,
      availableQty,
      heldQty,
      soldQty,
      lowThreshold,
      warehouseId: wh.id,
      aisle,
      bay,
      rackLocation,
      arrivalDate: isoDaysAgo(5 + Math.floor(rng() * 90)).slice(0, 10),
      supplier: pick(SUPPLIERS),
      status,
    });
  }
}

for (const l of lotsData) {
  const created = `${l.arrivalDate}T09:00:00.000Z`;
  lines.push(
    `INSERT INTO lots (id, lot_number, material_id, thickness_mm, process, length_inches, width_inches, slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty, low_stock_threshold, warehouse_id, rack_location, aisle, bay, photographs, videos, arrival_date, supplier_name, notes, status, archived_at, created_at, updated_at) VALUES (${sqlStr(l.id)}, ${sqlStr(l.lotNumber)}, ${sqlStr(l.materialId)}, ${l.thicknessMm}, ${sqlStr(l.process)}, ${l.lengthIn}, ${l.widthIn}, ${l.slabCount}, ${sqlStr(l.unit)}, ${l.initialQty}, ${l.availableQty}, ${l.heldQty}, ${l.soldQty}, ${l.lowThreshold}, ${sqlStr(l.warehouseId)}, ${sqlStr(l.rackLocation)}, ${l.aisle}, ${sqlStr(l.bay)}, '[]', '[]', ${sqlStr(l.arrivalDate)}, ${sqlStr(l.supplier)}, '', ${sqlStr(l.status)}, NULL, ${sqlStr(created)}, ${sqlStr(created)});`,
  );
}
lines.push('');

// 5. Active Holds matching lots with heldQty > 0
const salesmen = seedUsers.filter((u) => u.role === 'salesman');
const heldLots = lotsData.filter((l) => l.heldQty > 0);
heldLots.forEach((l, i) => {
  const holdId = i === 0 ? 'hld_ott_001' : `hld_seed_${String(i + 1).padStart(3, '0')}`;
  const salesman = i === 0 ? salesmen[0] : salesmen[i % salesmen.length];
  const customer = i === 0 ? 'Oberoi Hospitality Group' : pick(CUSTOMERS);
  const createdAt = isoDaysAgo(Math.min(14, i % 10 + 1), 14);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  lines.push(
    `INSERT INTO lot_holds (id, lot_id, material_id, salesman_id, customer_name, customer_phone, project_ref, initial_held_qty, remaining_held_qty, converted_sold_qty, released_qty, quantity_unit, status, expires_at, notes, created_at, updated_at) VALUES (${sqlStr(holdId)}, ${sqlStr(l.id)}, ${sqlStr(l.materialId)}, ${sqlStr(salesman.id)}, ${sqlStr(customer)}, '+91 98200 12345', ${sqlStr(`PRJ-${2026}-${100 + i}`)}, ${l.heldQty}, ${l.heldQty}, 0, 0, ${sqlStr(l.unit)}, 'active', ${sqlStr(expiresAt)}, 'Client slab inspection pending', ${sqlStr(createdAt)}, ${sqlStr(createdAt)});`,
  );

  const txId = `tx_hold_${String(i + 1).padStart(4, '0')}`;
  lines.push(
    `INSERT INTO stock_transactions (id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit, available_before, available_after, held_before, held_after, sold_before, sold_after, source_or_customer, reason, reference_no, remarks, created_at) VALUES (${sqlStr(txId)}, ${sqlStr(l.id)}, ${sqlStr(l.materialId)}, ${sqlStr(l.warehouseId)}, ${sqlStr(holdId)}, ${sqlStr(salesman.id)}, 'HOLD', ${l.heldQty}, ${sqlStr(l.unit)}, ${roundQty(l.availableQty + l.heldQty)}, ${l.availableQty}, 0, ${l.heldQty}, ${l.soldQty}, ${l.soldQty}, ${sqlStr(customer)}, 'Stock reserved for customer', ${sqlStr(`PRJ-${2026}-${100 + i}`)}, 'Reserved during showroom visit', ${sqlStr(createdAt)});`,
  );
});
lines.push('');

// 6. Recent 30-day realistic movement transactions (STOCK_IN, SOLD, SELL_RESERVED) for Analytics & Activity History
let txSeq = 1;
for (let day = 0; day < 30; day++) {
  const dailyTxCount = day < 7 ? 5 : 3;
  for (let k = 0; k < dailyTxCount; k++) {
    txSeq++;
    const l = lotsData[(day * 7 + k * 13) % Math.min(80, lotsData.length)];
    const isStockIn = k % 2 === 0;
    const action = isStockIn ? 'STOCK_IN' : k === 1 ? 'SOLD' : 'SELL_RESERVED';
    const qty = isStockIn
      ? roundQty(180 + rng() * 360)
      : roundQty(90 + rng() * 240);
    const actor = isStockIn ? seedUsers[0] : salesmen[(day + k) % salesmen.length];
    const ts = isoDaysAgo(day, 9 + k * 2);
    const party = isStockIn ? l.supplier : pick(CUSTOMERS);
    const ref = isStockIn ? `PO-2026-${400 + txSeq}` : `INV-2026-${700 + txSeq}`;
    const txId = `tx_hist_${String(txSeq).padStart(4, '0')}`;

    lines.push(
      `INSERT INTO stock_transactions (id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit, available_before, available_after, held_before, held_after, sold_before, sold_after, source_or_customer, reason, reference_no, remarks, created_at) VALUES (${sqlStr(txId)}, ${sqlStr(l.id)}, ${sqlStr(l.materialId)}, ${sqlStr(l.warehouseId)}, NULL, ${sqlStr(actor.id)}, ${sqlStr(action)}, ${qty}, 'sq_ft', ${l.availableQty}, ${l.availableQty}, ${l.heldQty}, ${l.heldQty}, ${l.soldQty}, ${l.soldQty}, ${sqlStr(party)}, ${sqlStr(isStockIn ? 'Container arrival & inspection' : 'Project dispatch')}, ${sqlStr(ref)}, '', ${sqlStr(ts)});`,
    );
  }
}
lines.push('');

// 7. Notifications from low-stock / out-of-stock lots
const alertLots = lotsData.filter((l) => l.status === 'out_of_stock' || l.status === 'low_stock').slice(0, 8);
alertLots.forEach((l, i) => {
  const isOut = l.status === 'out_of_stock';
  lines.push(
    `INSERT INTO notifications (id, target_role, target_user_id, type, title, message, entity_type, entity_id, is_read, created_at) VALUES (${sqlStr(`ntf_seed_${i + 1}`)}, 'all', NULL, ${sqlStr(isOut ? 'out_of_stock' : 'low_stock')}, ${sqlStr(`${isOut ? 'Out of Stock' : 'Low Stock'}: ${l.lotNumber}`)}, ${sqlStr(`${l.materialName} (${l.lotNumber}) has ${l.availableQty} ${l.unit.replace('_', ' ')} available.`)}, 'lot', ${sqlStr(l.id)}, 0, ${sqlStr(isoDaysAgo(i % 4, 15))});`,
  );
});
lines.push('');

// 8. Default App Settings & Sync State
const settingsEntries: Array<[string, string]> = [
  ['companyName', 'Sai Granito Natural Stone Exports'],
  ['defaultUnit', 'sq_ft'],
  ['defaultLowStockThreshold', '200'],
  ['defaultHoldExpiryDays', '7'],
  ['whatsappHeader', 'Sai Granito Natural Stone Exports — Live Stock Availability'],
  ['whatsappFooter', 'Reply to confirm slab inspection, hold reservation, or container dispatch.'],
];
for (const [k, v] of settingsEntries) {
  lines.push(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES (${sqlStr(k)}, ${sqlStr(v)}, 'usr_admin_01', ${sqlStr(createdBase)});`,
  );
}
lines.push(
  `INSERT INTO sync_state (id, version, last_action, updated_at) VALUES (1, 1, 'seed_initialized', ${sqlStr(new Date().toISOString())});`,
);

const outPath = path.resolve(process.cwd(), 'drizzle', 'seed.sql');
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(
  `Generated ${outPath}: ${materialsData.length} materials, ${lotsData.length} lots, ${heldLots.length} holds, ${txSeq + heldLots.length} transactions`,
);
