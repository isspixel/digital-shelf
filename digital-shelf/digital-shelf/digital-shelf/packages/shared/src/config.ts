import { isPromotionActive } from './pricing';
import { validateLayout } from './layout';
import type { ConfigItem, Display, Product, Promotion, PublishedConfig } from './types';

/** Stable, non-cryptographic FNV-1a hash of the content, used to detect real changes. */
export function hashContent(value: unknown): string {
  const s = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export interface ConfigInput {
  display: Display;
  positions: Display['publishedPositions'];
  products: Product[];
  promotions: Promotion[];
  now: Date;
}

export class ConfigError extends Error {
  constructor(public issues: string[]) {
    super(issues.join('; '));
  }
}

/**
 * Builds the published configuration for one display. Only published, sellable products and
 * published promotions are included. Throws ConfigError if the layout is invalid.
 */
export function buildDisplayConfig(input: ConfigInput, version: number): PublishedConfig {
  const { display, positions, products, promotions, now } = input;
  const issues = validateLayout(display, positions, products, { allowEmpty: true });
  if (issues.length) throw new ConfigError(issues.map((i) => i.message));

  const byId = new Map(products.map((p) => [p.id, p]));
  const items: ConfigItem[] = positions.map((pos) => {
    const p = byId.get(pos.productId) as Product;
    const promo = promotions
      .filter((x) => x.productId === p.id && x.companyId === p.companyId && x.status === 'published')
      .filter((x) => Date.parse(x.endsAt) > now.getTime())
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
    return {
      productId: p.id,
      name: p.name,
      sku: p.sku,
      imageUrl: p.imageDataUrl,
      standardCents: p.priceCents,
      promo:
        promo && promo.promoCents < p.priceCents
          ? { cents: promo.promoCents, startsAt: promo.startsAt, endsAt: promo.endsAt }
          : null,
      widthUnits: pos.widthUnits,
    };
  });
  const body = { units: display.units, showNames: display.showNames, items };
  return {
    displayId: display.id,
    version,
    generatedAt: now.toISOString(),
    ...body,
    contentHash: hashContent(body),
  };
}

/** Whether a promotion is currently inside its window (used by monitoring and previews). */
export function isLive(promo: Promotion, now: Date): boolean {
  return promo.status === 'published' && isPromotionActive(promo, now);
}
