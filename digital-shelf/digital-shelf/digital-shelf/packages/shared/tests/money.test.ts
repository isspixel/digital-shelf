import { describe, expect, it } from 'vitest';
import { formatAmount, formatMAD, parsePriceToCents, MoneyParseError } from '../src/money';
import { discountPercent, resolvePrice, isMajorPriceChange, promotionPhase, priceChangePercent } from '../src/pricing';

describe('money parsing (decimal-safe)', () => {
  it('parses integers, decimals and comma decimals into centimes', () => {
    expect(parsePriceToCents('12')).toBe(1200);
    expect(parsePriceToCents('12.5')).toBe(1250);
    expect(parsePriceToCents('12,50')).toBe(1250);
    expect(parsePriceToCents('1 250.00')).toBe(125000);
    expect(parsePriceToCents(0.1 + 0.2)).toBe(30); // float noise is removed
  });
  it('rejects ambiguous or invalid input', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1..2', '12.', '1e3']) {
      expect(() => parsePriceToCents(bad), bad).toThrow(MoneyParseError);
    }
    expect(() => parsePriceToCents(Number.NaN)).toThrow(MoneyParseError);
  });
  it('formats consistently', () => {
    expect(formatAmount(1250)).toBe('12.50');
    expect(formatAmount(125000)).toBe('1 250.00');
    expect(formatMAD(5)).toBe('0.05 DH');
    expect(formatMAD(1990)).toBe('19.90 DH');
  });
});

describe('discount calculation', () => {
  it('computes rounded integer percentages', () => {
    expect(discountPercent(1000, 800)).toBe(20);
    expect(discountPercent(1990, 1490)).toBe(25);
    expect(discountPercent(1000, 1000)).toBe(0);
    expect(discountPercent(1000, 1200)).toBe(0);
    expect(discountPercent(0, 100)).toBe(0);
    expect(discountPercent(300, 200)).toBe(33); // 33.33 -> 33
  });
  it('never mutates the standard price when resolving a promotion', () => {
    const promo = { cents: 800, startsAt: '2026-10-01T00:00:00Z', endsAt: '2026-10-31T00:00:00Z' };
    const r = resolvePrice(1000, promo, new Date('2026-10-10T10:00:00Z'));
    expect(r).toEqual({ priceCents: 800, originalCents: 1000, discountPercent: 20, promoActive: true });
  });
  it('flags large price changes for confirmation', () => {
    expect(isMajorPriceChange(1000, 1050)).toBe(false);
    expect(isMajorPriceChange(1000, 1200)).toBe(true); // 20%
    expect(isMajorPriceChange(50000, 60000)).toBe(true); // 100 MAD
    expect(priceChangePercent(1000, 1250)).toBe(25);
  });
});

describe('promotion scheduling', () => {
  const promo = { status: 'published' as const, startsAt: '2026-10-10T00:00:00Z', endsAt: '2026-10-12T00:00:00Z' };
  it('resolves scheduled, active and expired phases from the clock', () => {
    expect(promotionPhase(promo, new Date('2026-10-09T23:59:59Z'))).toBe('scheduled');
    expect(promotionPhase(promo, new Date('2026-10-10T00:00:00Z'))).toBe('active');
    expect(promotionPhase(promo, new Date('2026-10-11T23:59:59Z'))).toBe('active');
    expect(promotionPhase(promo, new Date('2026-10-12T00:00:00Z'))).toBe('expired');
  });
  it('treats drafts and cancelled promotions as never active', () => {
    expect(promotionPhase({ ...promo, status: 'draft' }, new Date('2026-10-11T00:00:00Z'))).toBe('draft');
    expect(promotionPhase({ ...promo, status: 'cancelled' }, new Date('2026-10-11T00:00:00Z'))).toBe('cancelled');
  });
  it('does not apply a promotion outside its window', () => {
    expect(resolvePrice(1000, { cents: 800, startsAt: promo.startsAt, endsAt: promo.endsAt }, new Date('2026-10-12T00:00:00Z')).promoActive).toBe(false);
  });
});
