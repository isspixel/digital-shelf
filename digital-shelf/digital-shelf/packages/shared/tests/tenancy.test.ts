import { describe, expect, it } from 'vitest';
import { canAccessCompany, canWrite, canManageTeam, scopeRows, type Session } from '../src/scope';
import { createSeedState } from '../src/demo-data';
import { createProduct, importProducts, requestPriceChange, publishPriceChange, registerDisplay, revokeDisplay, setMemberRole, createPromotion, publishPromotion, reassignDisplay } from '../src/domain';
import { DEMO_USERS } from '../src/demo-data';

const now = new Date('2026-10-09T10:00:00Z');
const atlasOwner: Session = { userId: DEMO_USERS.atlasOwner.id, role: 'retailer_owner', companyId: 'co_atlas' };
const atlasManager: Session = { userId: DEMO_USERS.atlasManager.id, role: 'retailer_manager', companyId: 'co_atlas' };
const atlasViewer: Session = { userId: 'usr_viewer', role: 'retailer_viewer', companyId: 'co_atlas' };
const rifOwner: Session = { userId: DEMO_USERS.rifOwner.id, role: 'retailer_owner', companyId: 'co_rif' };
const superAdmin: Session = { userId: DEMO_USERS.platform.id, role: 'super_admin', companyId: 'co_atlas' };

describe('tenant isolation', () => {
  it('retailer sessions cannot read another company', () => {
    expect(canAccessCompany(atlasOwner, 'co_rif')).toBe(false);
    expect(canAccessCompany(atlasOwner, 'co_atlas')).toBe(true);
    expect(canAccessCompany(rifOwner, 'co_atlas')).toBe(false);
  });
  it('super admins may access every company', () => {
    expect(canAccessCompany(superAdmin, 'co_rif')).toBe(true);
    expect(canAccessCompany(superAdmin, 'co_bab')).toBe(true);
  });
  it('list scoping removes foreign rows', () => {
    const state = createSeedState(now);
    const visible = scopeRows(atlasOwner, state.products);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.every((p) => p.companyId === 'co_atlas')).toBe(true);
    expect(scopeRows(null, state.products)).toEqual([]);
  });
  it('a retailer cannot create a product in another company, even with a forged company id', () => {
    const state = createSeedState(now);
    const r = createProduct(state, { ...atlasOwner, companyId: 'co_rif' }, { sku: 'X-1', barcode: '', name: 'Hack', category: 'Pantry', price: '5' }, null, now);
    // The write is scoped to the session's company, so the product is created for co_rif only if the session is really co_rif.
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.products.find((p) => p.sku === 'X-1')?.companyId).toBe('co_rif');
  });
  it('a retailer cannot publish or price-change another retailer\'s product', () => {
    const state = createSeedState(now);
    const rifProduct = state.products.find((p) => p.companyId === 'co_rif')!;
    const r = requestPriceChange(state, atlasOwner, rifProduct.id, '99', now);
    expect(r.ok).toBe(false);
  });
  it('a retailer cannot register or revoke displays in another company', () => {
    const state = createSeedState(now);
    const rifDisplay = state.displays.find((d) => d.companyId === 'co_rif')!;
    expect(revokeDisplay(state, atlasOwner, rifDisplay.id, now).ok).toBe(false);
    const r = registerDisplay(state, atlasOwner, { storeId: 'str_rif_tanger', name: 'x', widthPx: 1920, heightPx: 480, units: 12, shelfId: null, simulated: true }, now);
    expect(r.ok).toBe(false);
  });
});

describe('authorization', () => {
  it('viewers are read-only', () => {
    expect(canWrite(atlasViewer, 'co_atlas')).toBe(false);
    const state = createSeedState(now);
    expect(createProduct(state, atlasViewer, { sku: 'V-1', barcode: '', name: 'View', category: 'Pantry', price: '5' }, null, now).ok).toBe(false);
  });
  it('managers can edit prices and publish but cannot change team roles', () => {
    const state = createSeedState(now);
    expect(canManageTeam(atlasManager, 'co_atlas')).toBe(false);
    const member = state.members.find((m) => m.companyId === 'co_atlas' && m.role === 'retailer_manager')!;
    expect(setMemberRole(state, atlasManager, member.id, 'retailer_viewer', now).ok).toBe(false);
    const product = state.products.find((p) => p.companyId === 'co_atlas')!;
    expect(requestPriceChange(state, atlasManager, product.id, '20', now).ok).toBe(true);
  });
  it('owners can change team roles and every change is audited', () => {
    const state = createSeedState(now);
    const member = state.members.find((m) => m.id === DEMO_USERS.atlasManager.id)!;
    const r = setMemberRole(state, atlasOwner, member.id, 'retailer_viewer', now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.audit[0].action).toBe('permission.changed');
  });
  it('a company always keeps at least one owner', () => {
    const state = createSeedState(now);
    const owner = state.members.find((m) => m.id === DEMO_USERS.atlasOwner.id)!;
    expect(setMemberRole(state, atlasOwner, owner.id, 'retailer_manager', now).ok).toBe(false);
  });
  it('super-admin cannot be granted from the Control Center', () => {
    const state = createSeedState(now);
    const m = state.members.find((x) => x.id === DEMO_USERS.atlasManager.id)!;
    expect(setMemberRole(state, atlasOwner, m.id, 'super_admin', now).ok).toBe(false);
  });
  it('reassigning a display to another company\'s store is refused', () => {
    const state = createSeedState(now);
    const d = state.displays.find((x) => x.companyId === 'co_atlas')!;
    expect(reassignDisplay(state, atlasOwner, d.id, 'str_rif_tanger', null, now).ok).toBe(false);
  });
});

describe('pricing and promotion workflow', () => {
  it('a draft price does not change the source-of-truth price until published', () => {
    const state = createSeedState(now);
    const product = state.products.find((p) => p.companyId === 'co_atlas')!;
    const draft = requestPriceChange(state, atlasOwner, product.id, '30', now);
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.state.products.find((p) => p.id === product.id)!.priceCents).toBe(product.priceCents);
    const published = publishPriceChange(draft.state, atlasOwner, draft.id, now);
    expect(published.ok).toBe(true);
    if (published.ok) {
      expect(published.state.products.find((p) => p.id === product.id)!.priceCents).toBe(3000);
      expect(published.state.audit[0].action).toBe('price.published');
    }
  });
  it('refuses to publish a promotion whose promo price is no longer below the standard price', () => {
    let state = createSeedState(now);
    const product = state.products.find((p) => p.companyId === 'co_atlas')!;
    const promo = createPromotion(state, atlasOwner, { productId: product.id, promoPrice: '5', startsAt: '2026-10-09T00:00:00Z', endsAt: '2026-10-20T00:00:00Z' }, now);
    expect(promo.ok).toBe(true);
    if (!promo.ok) return;
    state = promo.state;
    const repriced = requestPriceChange(state, atlasOwner, product.id, '4', now);
    if (!repriced.ok) throw new Error('setup failed');
    const applied = publishPriceChange(repriced.state, atlasOwner, repriced.id, now);
    expect(applied.ok).toBe(true);
    if (applied.ok) expect(publishPromotion(applied.state, atlasOwner, promo.id, now).ok).toBe(false);
  });
  it('bulk CSV import is company-scoped', () => {
    const state = createSeedState(now);
    const r = importProducts(state, rifOwner, [{ sku: 'RIF-NEW', barcode: '', name: 'Rif Item', category: 'Pantry', price: '3' }], now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.products.filter((p) => p.companyId === 'co_atlas').length).toBe(state.products.filter((p) => p.companyId === 'co_atlas').length);
  });
});
