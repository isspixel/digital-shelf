import { buildDisplayConfig } from './config';
import type { DemoState } from './domain';
import { parsePriceToCents } from './money';
import type { Product, Position, Display, Member } from './types';

/**
 * Illustrative demo tenants. These are fictional retailers, not real customers, and they have no
 * integration with any real retailer system.
 */
export const DEMO_COMPANIES = [
  { id: 'co_atlas', name: 'Atlas Market (demo)', slug: 'atlas-market' },
  { id: 'co_rif', name: 'Rif Superettes (demo)', slug: 'rif-superettes' },
  { id: 'co_bab', name: 'Bab Grocery (demo)', slug: 'bab-grocery' },
] as const;

export const DEMO_USERS = {
  platform: { id: 'usr_platform', name: 'Platform Operator', role: 'super_admin' as const, companyId: 'co_atlas' },
  atlasOwner: { id: 'usr_atlas_owner', name: 'Samira Benali', role: 'retailer_owner' as const, companyId: 'co_atlas' },
  atlasManager: { id: 'usr_atlas_mgr', name: 'Youssef Alaoui', role: 'retailer_manager' as const, companyId: 'co_atlas' },
  rifOwner: { id: 'usr_rif_owner', name: 'Karim Tazi', role: 'retailer_owner' as const, companyId: 'co_rif' },
};

const CATEGORY_COLORS: Record<string, [string, string]> = {
  'Fresh Produce': ['#4f8a3c', '#b8e0a0'],
  Dairy: ['#e8e4d8', '#7aa7d9'],
  Bakery: ['#c98a3c', '#f2d19a'],
  'Meat & Fish': ['#a33a3a', '#f0a4a4'],
  Pantry: ['#8a5a2b', '#e6c48f'],
  Beverages: ['#2f6fb0', '#9cc7f0'],
  Household: ['#4b7f86', '#b4dde2'],
  'Personal Care': ['#8a4f9a', '#d9b6e4'],
};

/** Simple vector thumbnail as a data URI. Placeholder art only; replace with real product photos. */
export function placeholderImage(category: string, label: string): string {
  const [c1, c2] = CATEGORY_COLORS[category] ?? ['#666', '#ccc'];
  const initials = label.split(' ').slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs>
<rect x="8" y="8" width="144" height="144" rx="22" fill="url(#g)"/>
<circle cx="80" cy="72" r="34" fill="#ffffff" fill-opacity="0.85"/>
<text x="80" y="82" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" font-weight="700" fill="${c1}">${initials}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const RAW_PRODUCTS: Array<[string, string, string, string, string]> = [
  // [sku, barcode, name, category, price in MAD]
  ['FRS-APL-01', '6111234500014', 'Gala Apples 1kg', 'Fresh Produce', '14.90'],
  ['FRS-BNA-02', '', 'Bananas 1kg', 'Fresh Produce', '9.50'],
  ['DRY-MLK-01', '6111234500021', 'Full Cream Milk 1L', 'Dairy', '8.20'],
  ['DRY-YOG-02', '6111234500038', 'Natural Yogurt 4-pack', 'Dairy', '12.75'],
  ['BKR-BRD-01', '', 'Country Bread 800g', 'Bakery', '6.00'],
  ['BKR-CRS-02', '', 'Butter Croissants x4', 'Bakery', '15.40'],
  ['MEA-CHK-01', '', 'Whole Chicken 1.4kg', 'Meat & Fish', '44.90'],
  ['MEA-SRD-02', '6111234500045', 'Sardines in Oil 125g', 'Meat & Fish', '7.30'],
  ['PAN-OIL-01', '6111234500052', 'Sunflower Oil 1L', 'Pantry', '19.90'],
  ['PAN-RIC-02', '6111234500069', 'Long Grain Rice 1kg', 'Pantry', '11.50'],
  ['BEV-WAT-01', '6111234500076', 'Still Water 1.5L', 'Beverages', '4.50'],
  ['BEV-JUI-02', '6111234500083', 'Orange Juice 1L', 'Beverages', '16.00'],
  ['HHD-DET-01', '', 'Dish Detergent 750ml', 'Household', '23.90'],
  ['PCR-SHM-01', '', 'Daily Shampoo 400ml', 'Personal Care', '35.00'],
];

function seedProducts(companyId: string, now: string, offset: number): Product[] {
  return RAW_PRODUCTS.map(([sku, barcode, name, category, price], i) => ({
    id: `prd_${companyId.slice(3)}_${i + 1 + offset}`,
    companyId,
    sku,
    barcode,
    name,
    category,
    priceCents: parsePriceToCents(price),
    imageDataUrl: placeholderImage(category, name),
    archived: false,
    updatedAt: now,
  }));
}

/** Builds the initial demo database. Deterministic apart from timestamps. */
export function createSeedState(now: Date): DemoState {
  const at = now.toISOString();
  const products = [...seedProducts('co_atlas', at, 0), ...seedProducts('co_rif', at, 100).slice(0, 6)];
  const atlasProducts = products.filter((p) => p.companyId === 'co_atlas');

  const members: Member[] = [
    { id: DEMO_USERS.platform.id, companyId: null, name: DEMO_USERS.platform.name, email: 'ops@digital-shelf.example', role: 'super_admin' },
    { id: DEMO_USERS.atlasOwner.id, companyId: 'co_atlas', name: DEMO_USERS.atlasOwner.name, email: 'owner@atlas.example', role: 'retailer_owner' },
    { id: DEMO_USERS.atlasManager.id, companyId: 'co_atlas', name: DEMO_USERS.atlasManager.name, email: 'manager@atlas.example', role: 'retailer_manager' },
    { id: DEMO_USERS.rifOwner.id, companyId: 'co_rif', name: DEMO_USERS.rifOwner.name, email: 'owner@rif.example', role: 'retailer_owner' },
  ];

  const stores = [
    { id: 'str_atlas_rabat', companyId: 'co_atlas', name: 'Atlas Rabat Agdal', city: 'Rabat' },
    { id: 'str_atlas_sale', companyId: 'co_atlas', name: 'Atlas Salé Bettana', city: 'Salé' },
    { id: 'str_rif_tanger', companyId: 'co_rif', name: 'Rif Tanger Centre', city: 'Tangier' },
  ];
  const aisles = [
    { id: 'ais_a1', storeId: 'str_atlas_rabat', code: 'A1', name: 'Fresh & Dairy' },
    { id: 'ais_a2', storeId: 'str_atlas_rabat', code: 'A2', name: 'Pantry & Drinks' },
    { id: 'ais_b1', storeId: 'str_atlas_sale', code: 'B1', name: 'Fresh & Dairy' },
  ];
  const shelves = [
    { id: 'shl_a1_1', aisleId: 'ais_a1', name: 'Dairy wall', level: 1 },
    { id: 'shl_a1_2', aisleId: 'ais_a1', name: 'Produce front', level: 2 },
    { id: 'shl_a2_1', aisleId: 'ais_a2', name: 'Pantry wall', level: 1 },
    { id: 'shl_b1_1', aisleId: 'ais_b1', name: 'Fresh wall', level: 1 },
  ];

  const baseDisplay = (over: Partial<Display>): Display => ({
    id: '', companyId: 'co_atlas', storeId: '', shelfId: null, name: '', deviceCode: '', widthPx: 3840, heightPx: 1080,
    units: 24, showNames: true, pairedAt: at, revokedAt: null, simulated: true, simulatedOnline: true,
    lastHeartbeatAt: at, lastAckVersion: null, lastAckAt: null, configVersion: 0, draftPositions: [],
    publishedPositions: [], layoutPublishedAt: null, ...over,
  });

  const pos = (productIds: string[], widths: number[], prefix: string): Position[] =>
    productIds.map((productId, i) => ({ id: `${prefix}_${i}`, productId, widthUnits: widths[i] ?? 2 }));

  const dairyIds = atlasProducts.filter((p) => ['Dairy', 'Bakery', 'Fresh Produce'].includes(p.category)).map((p) => p.id);
  const pantryIds = atlasProducts.filter((p) => ['Pantry', 'Beverages'].includes(p.category)).map((p) => p.id);
  const rifIds = products.filter((p) => p.companyId === 'co_rif').map((p) => p.id);

  const displays: Display[] = [
    baseDisplay({
      id: 'dsp_rabat_dairy', name: 'Rabat · Dairy wall', storeId: 'str_atlas_rabat', shelfId: 'shl_a1_1',
      widthPx: 3840, heightPx: 1080, units: 24, deviceCode: 'DS-DAIRY1',
      draftPositions: pos(dairyIds.slice(0, 6), [4, 4, 4, 4, 4, 4], 'pd'),
      publishedPositions: pos(dairyIds.slice(0, 6), [4, 4, 4, 4, 4, 4], 'pd'),
      layoutPublishedAt: at,
    }),
    baseDisplay({
      id: 'dsp_rabat_pantry', name: 'Rabat · Pantry strip', storeId: 'str_atlas_rabat', shelfId: 'shl_a2_1',
      widthPx: 2560, heightPx: 720, units: 16, deviceCode: 'DS-PANT02', simulatedOnline: false, lastHeartbeatAt: null,
      draftPositions: pos(pantryIds.slice(0, 4), [4, 4, 4, 4], 'pp'),
      publishedPositions: pos(pantryIds.slice(0, 4), [4, 4, 4, 4], 'pp'),
      layoutPublishedAt: at,
    }),
    baseDisplay({
      id: 'dsp_sale_fresh', name: 'Salé · Fresh wall', storeId: 'str_atlas_sale', shelfId: 'shl_b1_1',
      widthPx: 5120, heightPx: 1440, units: 32, deviceCode: 'DS-FRSH03',
      draftPositions: pos(dairyIds.slice(0, 5), [6, 6, 6, 6, 6], 'pf'),
      publishedPositions: pos(dairyIds.slice(0, 5), [6, 6, 6, 6, 6], 'pf'),
      layoutPublishedAt: at,
    }),
    baseDisplay({
      id: 'dsp_tanger_strip', name: 'Tangier · Entrance strip', companyId: 'co_rif', storeId: 'str_rif_tanger', shelfId: null,
      widthPx: 3840, heightPx: 1080, units: 24, deviceCode: 'DS-TNG004', simulatedOnline: false, lastHeartbeatAt: null,
      draftPositions: pos(rifIds.slice(0, 3), [6, 6, 6], 'pt'),
      publishedPositions: pos(rifIds.slice(0, 3), [6, 6, 6], 'pt'),
      layoutPublishedAt: at,
    }),
  ];

  const base: DemoState = {
    version: 1,
    companies: DEMO_COMPANIES.map((c) => ({ ...c, currency: 'MAD' as const, createdAt: at })),
    stores,
    aisles,
    shelves,
    displays,
    products,
    priceChanges: [],
    promotions: [],
    members,
    audit: [{ id: 'aud_seed', companyId: 'co_atlas', actor: 'system', action: 'demo.seeded', entityType: 'workspace', entityId: 'demo', summary: 'Demo workspace created', at }],
    configs: {},
  };

  // Publish initial configs so the display client has something to show right away.
  const configs: DemoState['configs'] = {};
  for (const d of displays) {
    const cfg = buildDisplayConfig(
      { display: d, positions: d.publishedPositions, products: products.filter((p) => p.companyId === d.companyId), promotions: [], now },
      1,
    );
    configs[d.id] = cfg;
  }
  return { ...base, configs, displays: displays.map((d) => ({ ...d, configVersion: 1 })) };
}
