import { MAX_PRICE_CENTS, MoneyParseError, parsePriceToCents } from './money';
import type { Product, Promotion } from './types';

export const PRODUCT_CATEGORIES = [
  'Fresh Produce',
  'Dairy',
  'Bakery',
  'Meat & Fish',
  'Pantry',
  'Beverages',
  'Household',
  'Personal Care',
] as const;

export type FieldErrors<T extends string> = Partial<Record<T, string>>;

/** GTIN/EAN-8/12/13/14 check digit validation. */
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

export function normalizeSku(sku: string): string {
  return sku.trim().toUpperCase();
}

export interface ProductInput {
  sku: string;
  barcode: string;
  name: string;
  category: string;
  price: string;
}

export interface ValidatedProduct {
  sku: string;
  barcode: string;
  name: string;
  category: string;
  priceCents: number;
}

/**
 * Validates product input. `existing` is the list of this company's products, used for duplicate-SKU
 * detection; `ignoreId` lets an edit keep its own SKU.
 */
export function validateProduct(
  input: ProductInput,
  existing: Pick<Product, 'id' | 'sku' | 'archived'>[] = [],
  ignoreId?: string,
): { ok: true; value: ValidatedProduct } | { ok: false; errors: FieldErrors<keyof ProductInput> } {
  const errors: FieldErrors<keyof ProductInput> = {};
  const sku = normalizeSku(input.sku);
  const name = input.name.trim().replace(/\s+/g, ' ');
  const barcode = input.barcode.trim();
  let priceCents = 0;

  if (!/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(sku)) {
    errors.sku = 'SKU must be 2–32 letters, digits or hyphens.';
  } else if (existing.some((p) => !p.archived && p.id !== ignoreId && p.sku === sku)) {
    errors.sku = `SKU ${sku} already exists.`;
  }
  if (name.length < 2) errors.name = 'Name must be at least 2 characters.';
  else if (name.length > 120) errors.name = 'Name must be 120 characters or fewer.';
  if (barcode && !isValidGtin(barcode)) errors.barcode = 'Barcode must be a valid EAN-8, EAN-12, EAN-13 or GTIN-14.';
  if (!(PRODUCT_CATEGORIES as readonly string[]).includes(input.category)) errors.category = 'Choose a category.';
  try {
    priceCents = parsePriceToCents(input.price);
    if (priceCents <= 0) errors.price = 'Price must be greater than 0.';
    else if (priceCents > MAX_PRICE_CENTS) errors.price = 'Price exceeds the allowed maximum.';
  } catch (e) {
    errors.price = e instanceof MoneyParseError ? e.message : 'Invalid price.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { sku, barcode, name, category: input.category, priceCents } };
}

/** Validates a promotion. Promo must be strictly below standard price, and the window must be valid. */
export function validatePromotion(
  input: { promoPrice: string; startsAt: string; endsAt: string },
  standardCents: number,
  now: Date,
): { ok: true; promoCents: number; startsAt: string; endsAt: string } | { ok: false; errors: FieldErrors<'promoPrice' | 'startsAt' | 'endsAt'> } {
  const errors: FieldErrors<'promoPrice' | 'startsAt' | 'endsAt'> = {};
  let promoCents = 0;
  try {
    promoCents = parsePriceToCents(input.promoPrice);
    if (promoCents <= 0) errors.promoPrice = 'Promotional price must be greater than 0.';
    else if (promoCents >= standardCents) errors.promoPrice = 'Promotional price must be lower than the standard price.';
  } catch (e) {
    errors.promoPrice = e instanceof MoneyParseError ? e.message : 'Invalid promotional price.';
  }
  const start = Date.parse(input.startsAt);
  const end = Date.parse(input.endsAt);
  if (Number.isNaN(start)) errors.startsAt = 'Choose a start date.';
  if (Number.isNaN(end)) errors.endsAt = 'Choose an end date.';
  if (!errors.startsAt && !errors.endsAt) {
    if (end <= start) errors.endsAt = 'End must be after start.';
    else if (end <= now.getTime()) errors.endsAt = 'End must be in the future.';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    promoCents,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(end).toISOString(),
  };
}

export function promotionOverlaps(
  a: Pick<Promotion, 'startsAt' | 'endsAt'>,
  b: Pick<Promotion, 'startsAt' | 'endsAt'>,
): boolean {
  return Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
}
