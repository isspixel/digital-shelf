import { describe, expect, it } from 'vitest';
import { isValidGtin, validateProduct, validatePromotion } from '../src/validation';
import { parseProductCsv, exportProductsCsv, parseCsv } from '../src/csv';
import type { Product } from '../src/types';

const base = { sku: 'abc-100', barcode: '', name: 'Test Milk', category: 'Dairy', price: '8.20' };
const existing = [{ id: 'p1', sku: 'ABC-200', archived: false }, { id: 'p2', sku: 'OLD-1', archived: true }] as Pick<Product, 'id' | 'sku' | 'archived'>[];

describe('product validation', () => {
  it('accepts a valid product and normalises SKU and name', () => {
    const r = validateProduct({ ...base, name: '  Test   Milk ' }, existing);
    expect(r).toEqual({ ok: true, value: { sku: 'ABC-100', barcode: '', name: 'Test Milk', category: 'Dairy', priceCents: 820 } });
  });
  it('rejects duplicate SKUs (case-insensitive) but allows reuse of archived SKUs', () => {
    const dup = validateProduct({ ...base, sku: 'abc-200' }, existing);
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.errors.sku).toMatch(/already exists/);
    expect(validateProduct({ ...base, sku: 'OLD-1' }, existing).ok).toBe(true);
  });
  it('lets an edit keep its own SKU', () => {
    expect(validateProduct({ ...base, sku: 'ABC-200' }, existing, 'p1').ok).toBe(true);
  });
  it('validates prices and rejects zero, negative and malformed values', () => {
    for (const price of ['0', '-1', 'free', '1.555']) {
      const r = validateProduct({ ...base, price }, []);
      expect(r.ok, price).toBe(false);
    }
  });
  it('validates barcodes with GTIN check digits', () => {
    expect(isValidGtin('6111234500014')).toBe(true);
    expect(isValidGtin('6111234500013')).toBe(false);
    expect(isValidGtin('12345')).toBe(false);
    expect(validateProduct({ ...base, barcode: '6111234500013' }, []).ok).toBe(false);
  });
  it('rejects unknown categories', () => {
    expect(validateProduct({ ...base, category: 'Toys' }, []).ok).toBe(false);
  });
});

describe('promotion validation', () => {
  const now = new Date('2026-10-09T10:00:00Z');
  it('requires promo price below standard price and a valid future window', () => {
    const ok = validatePromotion({ promoPrice: '7.00', startsAt: '2026-10-09T00:00:00Z', endsAt: '2026-10-20T00:00:00Z' }, 820, now);
    expect(ok.ok).toBe(true);
    const high = validatePromotion({ promoPrice: '9.00', startsAt: '2026-10-09T00:00:00Z', endsAt: '2026-10-20T00:00:00Z' }, 820, now);
    expect(high.ok).toBe(false);
    const backwards = validatePromotion({ promoPrice: '7.00', startsAt: '2026-10-20T00:00:00Z', endsAt: '2026-10-19T00:00:00Z' }, 820, now);
    expect(!backwards.ok && backwards.errors.endsAt).toMatch(/after start/);
    const past = validatePromotion({ promoPrice: '7.00', startsAt: '2026-10-01T00:00:00Z', endsAt: '2026-10-05T00:00:00Z' }, 820, now);
    expect(!past.ok && past.errors.endsAt).toMatch(/future/);
  });
});

describe('CSV import and export', () => {
  it('parses quoted fields, escaped quotes and CRLF', () => {
    expect(parseCsv('a,"b, c","d ""q"""\r\n1,2,3\r\n')).toEqual([['a', 'b, c', 'd "q"'], ['1', '2', '3']]);
  });
  it('reports row-level errors and duplicates within the file without importing', () => {
    const csv = [
      'sku,barcode,name,category,price_mad',
      'NEW-1,,Yogurt,Dairy,4.50',
      'NEW-1,,Yogurt copy,Dairy,4.50',
      'NEW-2,,Bad,Dairy,-3',
      'ABC-200,,Existing,Dairy,5',
    ].join('\n');
    const r = parseProductCsv(csv, existing);
    expect(r.validCount).toBe(1);
    expect(r.invalidCount).toBe(3);
    expect(r.rows[1].errors.join(' ')).toMatch(/duplicated/);
    expect(r.rows[3].errors.join(' ')).toMatch(/already exists/);
  });
  it('reports missing headers', () => {
    expect(parseProductCsv('sku,name\nA,B', []).headerErrors[0]).toMatch(/barcode|category|price_mad/);
  });
  it('round-trips export → import', () => {
    const products = [{ id: 'x', companyId: 'c', sku: 'A-1', barcode: '', name: 'Name, with comma', category: 'Pantry', priceCents: 1990, imageDataUrl: null, archived: false, updatedAt: '' }] as Product[];
    const csv = exportProductsCsv(products);
    expect(csv).toContain('"Name, with comma"');
    expect(parseProductCsv(csv, []).validCount).toBe(1);
  });
});
