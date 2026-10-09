// Shared domain types used by the Control Center, the Display Client and (later) Supabase functions.

export type Role = 'super_admin' | 'retailer_owner' | 'retailer_manager' | 'retailer_viewer';

export interface Company {
  id: string;
  name: string;
  slug: string;
  currency: 'MAD';
  createdAt: string;
}

export interface Store {
  id: string;
  companyId: string;
  name: string;
  city: string;
}

export interface Aisle {
  id: string;
  storeId: string;
  code: string;
  name: string;
}

export interface Shelf {
  id: string;
  aisleId: string;
  name: string;
  level: number;
}

/** A product position on a display. `widthUnits` is the share of the display strip. */
export interface Position {
  id: string;
  productId: string;
  widthUnits: number;
}

export interface Display {
  id: string;
  companyId: string;
  storeId: string;
  shelfId: string | null;
  name: string;
  deviceCode: string;
  /** Strip geometry: physical pixel dimensions and the number of layout units across the strip. */
  widthPx: number;
  heightPx: number;
  units: number;
  showNames: boolean;
  pairedAt: string;
  revokedAt: string | null;
  /** Demo only: marks a display whose heartbeat is simulated (not a real device). */
  simulated: boolean;
  simulatedOnline: boolean;
  lastHeartbeatAt: string | null;
  lastAckVersion: number | null;
  lastAckAt: string | null;
  configVersion: number;
  draftPositions: Position[];
  publishedPositions: Position[];
  layoutPublishedAt: string | null;
}

export interface Product {
  id: string;
  companyId: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  /** Source-of-truth standard price, in centimes (1 MAD = 100 centimes). */
  priceCents: number;
  imageDataUrl: string | null;
  archived: boolean;
  updatedAt: string;
}

export type PriceChangeStatus = 'draft' | 'published' | 'cancelled';

export interface PriceChange {
  id: string;
  companyId: string;
  productId: string;
  oldCents: number;
  newCents: number;
  status: PriceChangeStatus;
  requestedBy: string;
  requestedAt: string;
  publishedAt: string | null;
  cancelledAt: string | null;
}

export type PromotionStatus = 'draft' | 'published' | 'cancelled';

export interface Promotion {
  id: string;
  companyId: string;
  productId: string;
  promoCents: number;
  startsAt: string;
  endsAt: string;
  status: PromotionStatus;
  createdBy: string;
  createdAt: string;
  publishedAt: string | null;
}

export interface Member {
  id: string;
  companyId: string | null;
  name: string;
  email: string;
  role: Role;
}

export interface AuditEvent {
  id: string;
  companyId: string | null;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  at: string;
}

/** The published, display-facing configuration. Contains no unpublished data. */
export interface ConfigItem {
  productId: string;
  name: string;
  sku: string;
  imageUrl: string | null;
  standardCents: number;
  promo: { cents: number; startsAt: string; endsAt: string } | null;
  widthUnits: number;
}

export interface PublishedConfig {
  displayId: string;
  version: number;
  generatedAt: string;
  units: number;
  showNames: boolean;
  items: ConfigItem[];
  contentHash: string;
}

export interface DisplayAck {
  displayId: string;
  version: number;
  appliedAt: string;
}
