import {
  parsePriceToCents, type Aisle, type AuditEvent, type Company, type DemoState, type Display, type Member,
  type Position, type Product, type PriceChange, type Promotion, type Role, type Session, type Shelf, type Store,
  type ProductInput,
} from '@digital-shelf/shared';
import { supabase, publicImageUrl } from './supabase';
import { getSession, setSession } from './session';
import { replaceRemoteState, setBusy, type WriteOutcome } from './store';

/**
 * Supabase mode for the Control Center. Reads are plain table selects that RLS filters to the
 * signed-in user's companies. Writes call the SECURITY DEFINER functions from supabase/migrations
 * (never direct table writes). Realtime change events trigger a debounced reload.
 */

export type WriteResult = WriteOutcome;

const TABLES = [
  'companies', 'memberships', 'profiles', 'stores', 'aisles', 'shelves', 'products', 'product_price_changes',
  'promotions', 'displays', 'display_positions', 'audit_events',
];

function need() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function friendly(message: string): string {
  return message.replace(/^(invalid_input|forbidden|not_found|unauthorized):\s*/, '');
}

async function call(fn: string, args: Record<string, unknown>): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  setBusy(1);
  let result: { data: any; error: { message: string } | null };
  try {
    result = await need().rpc(fn, args);
  } finally {
    setBusy(-1);
  }
  const { data, error } = result;
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, data };
}

function ok(extra: Partial<Extract<WriteResult, { ok: true }>> = {}): WriteResult {
  return { ok: true, ...extra };
}

async function afterWrite(): Promise<void> {
  await loadSnapshot().catch(() => undefined);
}

// ---------- Sign-in ----------
export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  const { error } = await need().auth.signInWithPassword({ email: email.trim(), password });
  return error ? friendly(error.message) : null;
}

export async function signOutRemote(): Promise<void> {
  await supabase?.auth.signOut();
  setSession(null);
  replaceRemoteState(emptyState());
}

function emptyState(): DemoState {
  return {
    version: 1, companies: [], stores: [], aisles: [], shelves: [], displays: [], products: [],
    priceChanges: [], promotions: [], members: [], audit: [], configs: {},
  };
}

// ---------- Snapshot ----------
export async function loadSnapshot(): Promise<void> {
  setBusy(1);
  try {
    await loadSnapshotInner();
  } finally {
    setBusy(-1);
  }
}

async function loadSnapshotInner(): Promise<void> {
  const db = need();
  const { data: auth } = await db.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) {
    setSession(null);
    replaceRemoteState(emptyState());
    return;
  }
  const [companies, memberships, profiles, stores, aisles, shelves, products, prices, promos, displays, positions, audit] =
    await Promise.all([
      db.from('companies').select('id,name,slug,currency,created_at'),
      db.from('memberships').select('user_id,company_id,role'),
      db.from('profiles').select('user_id,display_name,email'),
      db.from('stores').select('id,company_id,name,city'),
      db.from('aisles').select('id,store_id,code,name'),
      db.from('shelves').select('id,aisle_id,name,level'),
      db.from('products').select('id,company_id,sku,barcode,name,category,price_cents,image_path,archived,updated_at'),
      db.from('product_price_changes').select('id,company_id,product_id,old_cents,new_cents,status,requested_by,requested_at,published_at,cancelled_at'),
      db.from('promotions').select('id,company_id,product_id,promo_cents,starts_at,ends_at,status,created_by,created_at,published_at'),
      db.from('displays').select('*'),
      db.from('display_positions').select('id,display_id,product_id,layout,position,width_units').order('position'),
      db.from('audit_events').select('id,company_id,actor_name,action,entity_type,entity_id,summary,created_at').order('created_at', { ascending: false }).limit(300),
    ]);
  const firstError = [companies, memberships, profiles, stores, aisles, shelves, products, prices, promos, displays, positions, audit]
    .find((r) => r.error)?.error;
  if (firstError) throw new Error(firstError.message);

  const names = new Map((profiles.data ?? []).map((p: any) => [p.user_id, p]));
  const mine = (memberships.data ?? []).filter((m: any) => m.user_id === uid);
  const companyList = (companies.data ?? []) as any[];
  const previous = getSession()?.companyId ?? null;
  const superRow = mine.find((m: any) => m.role === 'super_admin');
  const chosen = companyList.find((c) => c.id === previous)?.id
    ?? mine.find((m: any) => m.company_id)?.company_id
    ?? companyList[0]?.id
    ?? null;
  const role: Role = superRow ? 'super_admin' : (mine.find((m: any) => m.company_id === chosen)?.role as Role | undefined) ?? 'retailer_viewer';
  if (mine.length === 0) {
    // No membership: the user is signed in but has no tenant access.
    setSession(null);
    replaceRemoteState(emptyState());
    return;
  }
  const session: Session = { userId: uid, role, companyId: chosen };

  const positionsByDisplay = new Map<string, Position[]>();
  const publishedByDisplay = new Map<string, Position[]>();
  for (const p of (positions.data ?? []) as any[]) {
    const target = p.layout === 'draft' ? positionsByDisplay : publishedByDisplay;
    const list = target.get(p.display_id) ?? [];
    list.push({ id: p.id, productId: p.product_id, widthUnits: p.width_units });
    target.set(p.display_id, list);
  }

  const state: DemoState = {
    version: 1,
    companies: companyList.map((c): Company => ({ id: c.id, name: c.name, slug: c.slug, currency: 'MAD', createdAt: c.created_at })),
    stores: (stores.data ?? []).map((s: any): Store => ({ id: s.id, companyId: s.company_id, name: s.name, city: s.city })),
    aisles: (aisles.data ?? []).map((a: any): Aisle => ({ id: a.id, storeId: a.store_id, code: a.code, name: a.name })),
    shelves: (shelves.data ?? []).map((s: any): Shelf => ({ id: s.id, aisleId: s.aisle_id, name: s.name, level: s.level })),
    products: (products.data ?? []).map((p: any): Product => ({
      id: p.id, companyId: p.company_id, sku: p.sku, barcode: p.barcode ?? '', name: p.name, category: p.category,
      priceCents: p.price_cents, imageDataUrl: publicImageUrl(p.image_path), archived: p.archived, updatedAt: p.updated_at,
    })),
    priceChanges: (prices.data ?? []).map((c: any): PriceChange => ({
      id: c.id, companyId: c.company_id, productId: c.product_id, oldCents: c.old_cents, newCents: c.new_cents,
      status: c.status, requestedBy: c.requested_by, requestedAt: c.requested_at, publishedAt: c.published_at, cancelledAt: c.cancelled_at,
    })),
    promotions: (promos.data ?? []).map((p: any): Promotion => ({
      id: p.id, companyId: p.company_id, productId: p.product_id, promoCents: p.promo_cents, startsAt: p.starts_at,
      endsAt: p.ends_at, status: p.status, createdBy: p.created_by, createdAt: p.created_at, publishedAt: p.published_at,
    })),
    displays: (displays.data ?? []).map((d: any): Display => ({
      id: d.id, companyId: d.company_id, storeId: d.store_id, shelfId: d.shelf_id, name: d.name, deviceCode: d.device_code,
      widthPx: d.width_px, heightPx: d.height_px, units: d.units, showNames: d.show_names,
      pairedAt: d.paired_at ?? d.created_at, revokedAt: d.revoked_at, simulated: false, simulatedOnline: false,
      lastHeartbeatAt: d.last_heartbeat_at, lastAckVersion: d.last_ack_version, lastAckAt: d.last_ack_at,
      configVersion: d.config_version, draftPositions: positionsByDisplay.get(d.id) ?? [],
      publishedPositions: publishedByDisplay.get(d.id) ?? [], layoutPublishedAt: d.layout_published_at,
    })),
    members: mine.length === 0 ? [] : (memberships.data ?? []).map((m: any): Member => {
      const p: any = names.get(m.user_id);
      return { id: m.user_id, companyId: m.company_id, name: p?.display_name ?? 'Member', email: p?.email ?? '', role: m.role };
    }),
    audit: (audit.data ?? []).map((a: any): AuditEvent => ({
      id: String(a.id), companyId: a.company_id, actor: a.actor_name, action: a.action, entityType: a.entity_type,
      entityId: a.entity_id, summary: a.summary, at: a.created_at,
    })),
    configs: {},
  };
  setSession(session);
  replaceRemoteState(state);
}

// ---------- Realtime (debounced reload) ----------
let timer: ReturnType<typeof setTimeout> | undefined;
let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

function scheduleReload(): void {
  clearTimeout(timer);
  timer = setTimeout(() => { void loadSnapshot().catch(() => undefined); }, 300);
}

/** Starts the auth listener and realtime subscription. Call once at startup in Supabase mode. */
export function startRemoteSync(): void {
  const db = supabase;
  if (!db) return;
  db.auth.onAuthStateChange((event, session) => {
    if (!session) {
      setSession(null);
      replaceRemoteState(emptyState());
      channel?.unsubscribe();
      channel = null;
      return;
    }
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
      void loadSnapshot().catch(() => undefined);
      if (!channel) {
        channel = db.channel('control-center');
        for (const table of TABLES) {
          channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleReload);
        }
        channel.subscribe();
      }
    }
  });
  // Re-read when the tab becomes visible again, in case realtime missed events while it was in the background.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && getSession()) scheduleReload();
  });
}

// ---------- Writes ----------
async function uploadImage(companyId: string, dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) throw new Error('Upload a PNG, JPEG or WebP image.');
  const path = `${companyId}/${crypto.randomUUID()}.jpg`;
  const { error } = await need().storage.from('product-images').upload(path, blob, { contentType: blob.type, upsert: false });
  if (error) throw new Error(friendly(error.message));
  return path;
}

async function productImagePath(companyId: string, image: string | null): Promise<string | null> {
  if (!image) return null;
  if (image.startsWith('data:')) return uploadImage(companyId, image);
  return null; // an existing image is kept as-is
}

export const remote = {
  async createCompany(name: string, slug: string): Promise<WriteResult> {
    const r = await call('create_company', { p_name: name, p_slug: slug, p_owner: null });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async createStore(companyId: string, name: string, city: string): Promise<WriteResult> {
    const r = await call('create_store', { p_company: companyId, p_name: name, p_city: city });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async createAisle(storeId: string, code: string, name: string): Promise<WriteResult> {
    const r = await call('create_aisle', { p_store: storeId, p_code: code, p_name: name });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async createShelf(aisleId: string, name: string, level: number): Promise<WriteResult> {
    const r = await call('create_shelf', { p_aisle: aisleId, p_name: name, p_level: level });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async createProduct(companyId: string, v: ProductInput, image: string | null): Promise<WriteResult> {
    let cents: number;
    try { cents = parsePriceToCents(v.price); } catch (e) { return { ok: false, error: (e as Error).message }; }
    try {
      const path = await productImagePath(companyId, image);
      const r = await call('create_product', {
        p_company: companyId, p_sku: v.sku, p_barcode: v.barcode || null, p_name: v.name,
        p_category: v.category, p_price_cents: cents, p_image_path: path,
      });
      if (!r.ok) return r;
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    await afterWrite();
    return ok();
  },

  async updateProduct(productId: string, companyId: string, v: ProductInput, image: string | null): Promise<WriteResult> {
    try {
      const path = await productImagePath(companyId, image);
      const r = await call('update_product', {
        p_id: productId, p_sku: v.sku, p_barcode: v.barcode || null, p_name: v.name, p_category: v.category, p_image_path: path,
      });
      if (!r.ok) return r;
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    await afterWrite();
    return ok();
  },

  async setProductArchived(productId: string, archived: boolean): Promise<WriteResult> {
    const r = await call('set_product_archived', { p_id: productId, p_archived: archived });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async requestPriceChange(productId: string, priceText: string): Promise<WriteResult> {
    let cents: number;
    try { cents = parsePriceToCents(priceText); } catch (e) { return { ok: false, error: (e as Error).message }; }
    const r = await call('request_price_change', { p_product: productId, p_new_cents: cents });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async publishPriceChange(changeId: string): Promise<WriteResult> {
    const r = await call('publish_price_change', { p_change: changeId });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async cancelPriceChange(changeId: string): Promise<WriteResult> {
    const r = await call('cancel_price_change', { p_change: changeId });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async createPromotion(input: { productId: string; promoPrice: string; startsAt: string; endsAt: string }): Promise<WriteResult> {
    let cents: number;
    try { cents = parsePriceToCents(input.promoPrice); } catch (e) { return { ok: false, error: (e as Error).message }; }
    const r = await call('create_promotion', {
      p_product: input.productId, p_promo_cents: cents, p_starts: input.startsAt, p_ends: input.endsAt,
    });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async publishPromotion(promoId: string): Promise<WriteResult> {
    const r = await call('publish_promotion', { p_promo: promoId });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async cancelPromotion(promoId: string): Promise<WriteResult> {
    const r = await call('cancel_promotion', { p_promo: promoId });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async registerDisplay(input: { storeId: string; name: string; widthPx: number; heightPx: number; units: number; shelfId: string | null }): Promise<WriteResult> {
    const r = await call('register_display', {
      p_store: input.storeId, p_name: input.name, p_width: input.widthPx, p_height: input.heightPx,
      p_units: input.units, p_shelf: input.shelfId, p_show_names: true,
    });
    if (!r.ok) return r;
    await afterWrite();
    return ok({ pairingCode: r.data.pairing_code as string });
  },

  async revokeDisplay(displayId: string): Promise<WriteResult> {
    const r = await call('revoke_display', { p_display: displayId });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  /** Replaces the whole draft layout. Positions are left-to-right; the server validates widths and products. */
  async saveLayout(displayId: string, positions: { productId: string; widthUnits: number }[]): Promise<WriteResult> {
    const r = await call('save_layout_draft', {
      p_display: displayId,
      p_items: positions.map((p) => ({ product_id: p.productId, width_units: p.widthUnits })),
    });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },

  async publishLayout(displayId: string): Promise<WriteResult> {
    const r = await call('publish_layout', { p_display: displayId });
    if (!r.ok) return r;
    await afterWrite();
    return ok({ version: Number(r.data) });
  },

  async setMemberRole(companyId: string, userId: string, role: Role): Promise<WriteResult> {
    const r = await call('set_member_role', { p_company: companyId, p_user: userId, p_role: role });
    if (!r.ok) return r;
    await afterWrite();
    return ok();
  },
};
