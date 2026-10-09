import type { ConfigItem, Promotion, Product } from './types';

/** Integer discount percentage, rounded half-up. Returns 0 unless the promo price is strictly lower. */
export function discountPercent(standardCents: number, promoCents: number): number {
  if (standardCents <= 0 || promoCents <= 0 || promoCents >= standardCents) return 0;
  return Math.round(((standardCents - promoCents) * 100) / standardCents);
}

export function isPromotionActive(
  promo: { startsAt: string; endsAt: string } | null | undefined,
  now: Date,
): boolean {
  if (!promo) return false;
  const t = now.getTime();
  return t >= Date.parse(promo.startsAt) && t < Date.parse(promo.endsAt);
}

export interface ResolvedPrice {
  priceCents: number;
  originalCents: number | null;
  discountPercent: number;
  promoActive: boolean;
}

/** Resolves the price a customer should see at `now`, honoring the promotion window. */
export function resolvePrice(
  standardCents: number,
  promo: { cents: number; startsAt: string; endsAt: string } | null,
  now: Date,
): ResolvedPrice {
  if (promo && isPromotionActive(promo, now) && promo.cents < standardCents) {
    return {
      priceCents: promo.cents,
      originalCents: standardCents,
      discountPercent: discountPercent(standardCents, promo.cents),
      promoActive: true,
    };
  }
  return { priceCents: standardCents, originalCents: null, discountPercent: 0, promoActive: false };
}

export function resolveConfigItem(item: ConfigItem, now: Date): ResolvedPrice {
  return resolvePrice(item.standardCents, item.promo, now);
}

/** Promotion lifecycle label relative to `now` (scheduled / active / expired), for drafts and cancellations use status. */
export function promotionPhase(
  promo: Pick<Promotion, 'status' | 'startsAt' | 'endsAt'>,
  now: Date,
): 'draft' | 'cancelled' | 'scheduled' | 'active' | 'expired' {
  if (promo.status === 'draft') return 'draft';
  if (promo.status === 'cancelled') return 'cancelled';
  const t = now.getTime();
  if (t < Date.parse(promo.startsAt)) return 'scheduled';
  if (t >= Date.parse(promo.endsAt)) return 'expired';
  return 'active';
}

/** A price change needs explicit confirmation when it is large: >= 20% or >= 100 MAD. */
export function isMajorPriceChange(oldCents: number, newCents: number): boolean {
  if (oldCents <= 0) return true;
  const diff = Math.abs(newCents - oldCents);
  return diff >= 10_000 || diff * 100 >= oldCents * 20;
}

export function priceChangePercent(oldCents: number, newCents: number): number {
  if (oldCents <= 0) return 0;
  return Math.round(((newCents - oldCents) * 1000) / oldCents) / 10;
}

export function productIsSellable(p: Pick<Product, 'archived' | 'priceCents'>): boolean {
  return !p.archived && p.priceCents > 0;
}
