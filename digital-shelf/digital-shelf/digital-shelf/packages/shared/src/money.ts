// Decimal-safe money handling. All internal values are integer centimes.

export const CURRENCY = 'MAD';
export const CURRENCY_SYMBOL = 'DH';
export const MAX_PRICE_CENTS = 1_000_000 * 100; // 1,000,000 MAD sanity ceiling

export class MoneyParseError extends Error {}

/**
 * Parses a user-entered price such as "12", "12.5", "12,50" or "1 250.00" into centimes.
 * Throws MoneyParseError for anything ambiguous, negative, or with more than 2 decimals.
 */
export function parsePriceToCents(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new MoneyParseError('Price must be a finite number.');
    input = input.toFixed(2);
  }
  const normalized = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized)) {
    throw new MoneyParseError('Enter a price with up to 2 decimals, e.g. 12.50.');
  }
  const [whole, frac = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new MoneyParseError('Price is too large.');
  return cents;
}

/** Formats centimes as "12.50" (no currency symbol). */
export function formatAmount(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole.toLocaleString('en-US').replace(/,/g, ' ')}.${frac}`;
}

/** Formats centimes with the currency, e.g. "12.50 DH". */
export function formatMAD(cents: number): string {
  return `${formatAmount(cents)} ${CURRENCY_SYMBOL}`;
}
