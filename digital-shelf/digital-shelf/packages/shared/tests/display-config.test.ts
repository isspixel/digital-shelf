import { describe, expect, it } from 'vitest';
import { buildDisplayConfig, ConfigError, hashContent } from '../src/config';
import { validateLayout, clampWidth, unitsToPixels } from '../src/layout';
import { shouldApplyConfig, isSynced, classifyHealth, backoffDelay } from '../src/sync';
import { createSeedState, DEMO_USERS } from '../src/demo-data';
import { publishPriceChange, requestPriceChange, regenerateConfigs, publishLayout, recordAck, createPromotion, publishPromotion, setDraftPositions, setProductArchived } from '../src/domain';
import type { Session } from '../src/scope';
import { resolveConfigItem } from '../src/pricing';

const now = new Date('2026-10-09T10:00:00Z');
const owner: Session = { userId: DEMO_USERS.atlasOwner.id, role: 'retailer_owner', companyId: 'co_atlas' };

describe('layout constraints', () => {
  const display = { units: 10, companyId: 'co_atlas' };
  const products = [{ id: 'a', companyId: 'co_atlas', archived: false }, { id: 'b', companyId: 'co_atlas', archived: false }, { id: 'z', companyId: 'co_rif', archived: false }];
  it('detects overflow, duplicates, invalid widths and foreign products', () => {
    const codes = validateLayout(display, [
      { id: '1', productId: 'a', widthUnits: 6 },
      { id: '2', productId: 'a', widthUnits: 6 },
      { id: '3', productId: 'z', widthUnits: 0 },
    ], products).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['overflow', 'duplicate_product', 'invalid_width', 'unknown_product']));
  });
  it('accepts a layout that exactly fills the strip', () => {
    expect(validateLayout(display, [{ id: '1', productId: 'a', widthUnits: 5 }, { id: '2', productId: 'b', widthUnits: 5 }], products)).toEqual([]);
  });
  it('requires at least one product unless empty is explicitly allowed', () => {
    expect(validateLayout(display, [], products)[0].code).toBe('empty');
    expect(validateLayout(display, [], products, { allowEmpty: true })).toEqual([]);
  });
  it('clamps widths to remaining capacity', () => {
    expect(clampWidth(20, 10, 4)).toBe(6);
    expect(clampWidth(0, 10, 0)).toBe(1);
  });
  it('converts units to pixels without exceeding the strip', () => {
    const px = unitsToPixels([4, 4, 4], 12, 1200);
    expect(px.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1200);
  });
});

describe('display configuration generation', () => {
  it('contains only published, sellable data for that display', () => {
    const state = createSeedState(now);
    const d = state.displays.find((x) => x.id === 'dsp_rabat_dairy')!;
    const cfg = buildDisplayConfig({ display: d, positions: d.publishedPositions, products: state.products, promotions: [], now }, 1);
    expect(cfg.displayId).toBe(d.id);
    expect(cfg.items.length).toBe(d.publishedPositions.length);
    expect(cfg.items.every((i) => !('cost' in i))).toBe(true);
    expect(JSON.stringify(cfg)).not.toMatch(/co_rif/);
  });
  it('throws on an invalid layout instead of producing a broken configuration', () => {
    const state = createSeedState(now);
    const d = state.displays.find((x) => x.id === 'dsp_rabat_dairy')!;
    expect(() => buildDisplayConfig({ display: { ...d, units: 2 }, positions: d.publishedPositions, products: state.products, promotions: [], now }, 1)).toThrow(ConfigError);
  });
  it('content hash is stable and changes with content', () => {
    expect(hashContent({ a: 1 })).toBe(hashContent({ a: 1 }));
    expect(hashContent({ a: 1 })).not.toBe(hashContent({ a: 2 }));
  });
  it('a published price change updates the display config and bumps its version', () => {
    let state = createSeedState(now);
    const product = state.products.find((p) => p.id === state.displays[0].publishedPositions[0].productId)!;
    const before = state.configs['dsp_rabat_dairy'].version;
    const draft = requestPriceChange(state, owner, product.id, '17.90', now);
    if (!draft.ok) throw new Error(draft.error);
    const pub = publishPriceChange(draft.state, owner, draft.id, now);
    if (!pub.ok) throw new Error(pub.error);
    const cfg = pub.state.configs['dsp_rabat_dairy'];
    expect(cfg.version).toBe(before + 1);
    expect(cfg.items.find((i) => i.productId === product.id)!.standardCents).toBe(1790);
  });
  it('unchanged content does not bump versions', () => {
    const state = createSeedState(now);
    const r = regenerateConfigs(state, now);
    expect(r.changed).toEqual([]);
  });
  it('archiving a product removes it from the published display on regeneration', () => {
    const state = createSeedState(now);
    const product = state.products.find((p) => p.id === state.displays[0].publishedPositions[0].productId)!;
    const r = setProductArchived(state, owner, product.id, true, now);
    if (!r.ok) throw new Error('archive failed');
    const regen = regenerateConfigs(r.state, now);
    expect(regen.state.configs['dsp_rabat_dairy'].items.some((i) => i.productId === product.id)).toBe(false);
  });
  it('a published promotion appears in the configuration as a time-bounded promo', () => {
    let state = createSeedState(now);
    const product = state.products.find((p) => p.id === state.displays[0].publishedPositions[0].productId)!;
    const promo = createPromotion(state, owner, { productId: product.id, promoPrice: '10', startsAt: '2026-10-09T00:00:00Z', endsAt: '2026-10-15T00:00:00Z' }, now);
    if (!promo.ok) throw new Error(promo.error);
    const pub = publishPromotion(promo.state, owner, promo.id, now);
    if (!pub.ok) throw new Error(pub.error);
    const item = pub.state.configs['dsp_rabat_dairy'].items.find((i) => i.productId === product.id)!;
    expect(item.promo).toMatchObject({ cents: 1000 });
    expect(resolveConfigItem(item, now).priceCents).toBe(1000);
    expect(resolveConfigItem(item, new Date('2026-10-16T00:00:00Z')).priceCents).toBe(item.standardCents);
  });
  it('publishLayout refuses an empty or overflowing layout', () => {
    const state = createSeedState(now);
    const emptied = setDraftPositions(state, 'dsp_rabat_dairy', []);
    expect(publishLayout(emptied, owner, 'dsp_rabat_dairy', now).ok).toBe(false);
    const overflow = setDraftPositions(state, 'dsp_rabat_dairy', state.displays[0].draftPositions.map((p) => ({ ...p, widthUnits: 12 })));
    expect(publishLayout(overflow, owner, 'dsp_rabat_dairy', now).ok).toBe(false);
  });
});

describe('version synchronization', () => {
  const cfg = { displayId: 'd1', version: 3, generatedAt: '', units: 10, showNames: true, items: [], contentHash: 'x' };
  it('applies only strictly newer versions for the right display', () => {
    expect(shouldApplyConfig(null, cfg, 'd1').apply).toBe(true);
    expect(shouldApplyConfig(2, cfg, 'd1').apply).toBe(true);
    expect(shouldApplyConfig(3, cfg, 'd1').apply).toBe(false);
    expect(shouldApplyConfig(4, cfg, 'd1').reason).toMatch(/Stale/);
    expect(shouldApplyConfig(1, cfg, 'other').apply).toBe(false);
  });
  it('only counts acknowledgments at or above the published version as synced', () => {
    expect(isSynced(null, 3)).toBe(false);
    expect(isSynced({ displayId: 'd1', version: 2, appliedAt: '' }, 3)).toBe(false);
    expect(isSynced({ displayId: 'd1', version: 3, appliedAt: '' }, 3)).toBe(true);
  });
  it('recordAck never moves a display acknowledgment backwards', () => {
    const state = createSeedState(now);
    const a = recordAck(state, { displayId: 'dsp_rabat_dairy', version: 5, appliedAt: now.toISOString() });
    const b = recordAck(a, { displayId: 'dsp_rabat_dairy', version: 4, appliedAt: now.toISOString() });
    expect(b.displays.find((d) => d.id === 'dsp_rabat_dairy')!.lastAckVersion).toBe(5);
  });
  it('backs off exponentially with a cap', () => {
    expect(backoffDelay(0)).toBe(1000);
    expect(backoffDelay(3)).toBe(8000);
    expect(backoffDelay(20)).toBe(60000);
  });
});

describe('device health classification', () => {
  const t = now.getTime();
  it('distinguishes online, recently seen and offline', () => {
    expect(classifyHealth({ lastHeartbeatAt: new Date(t - 10_000).toISOString(), revokedAt: null }, now)).toBe('online');
    expect(classifyHealth({ lastHeartbeatAt: new Date(t - 120_000).toISOString(), revokedAt: null }, now)).toBe('recently_seen');
    expect(classifyHealth({ lastHeartbeatAt: new Date(t - 3_600_000).toISOString(), revokedAt: null }, now)).toBe('offline');
    expect(classifyHealth({ lastHeartbeatAt: null, revokedAt: null }, now)).toBe('never_seen');
    expect(classifyHealth({ lastHeartbeatAt: new Date(t).toISOString(), revokedAt: now.toISOString() }, now)).toBe('revoked');
  });
});
