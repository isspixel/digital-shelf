import type { Product } from './types';
import { formatAmount, parsePriceToCents } from './money';
import { validateProduct, type ProductInput } from './validation';

export const CSV_HEADERS = ['sku', 'barcode', 'name', 'category', 'price_mad'] as const;

/** Minimal RFC 4180-style parser: handles quoted fields, escaped quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

export interface CsvImportRow {
  line: number;
  input: ProductInput;
  errors: string[];
  valid: boolean;
}

export interface CsvImportResult {
  rows: CsvImportRow[];
  headerErrors: string[];
  validCount: number;
  invalidCount: number;
}

/**
 * Parses and validates a product CSV. Nothing is written here: the caller imports only valid rows.
 * Duplicate SKUs inside the file and against existing catalog SKUs are both reported.
 */
export function parseProductCsv(text: string, existing: Pick<Product, 'id' | 'sku' | 'archived'>[]): CsvImportResult {
  const table = parseCsv(text.replace(/^\uFEFF/, ''));
  const headerErrors: string[] = [];
  if (table.length === 0) {
    return { rows: [], headerErrors: ['The file is empty.'], validCount: 0, invalidCount: 0 };
  }
  const header = table[0].map((h) => h.trim().toLowerCase());
  for (const h of CSV_HEADERS) if (!header.includes(h)) headerErrors.push(`Missing column "${h}".`);
  if (headerErrors.length) return { rows: [], headerErrors, validCount: 0, invalidCount: 0 };

  const idx = Object.fromEntries(CSV_HEADERS.map((h) => [h, header.indexOf(h)])) as Record<(typeof CSV_HEADERS)[number], number>;
  const seenInFile = new Map<string, number>();
  const rows: CsvImportRow[] = table.slice(1).map((cells, i) => {
    const get = (k: (typeof CSV_HEADERS)[number]) => (cells[idx[k]] ?? '').trim();
    const input: ProductInput = {
      sku: get('sku'),
      barcode: get('barcode'),
      name: get('name'),
      category: get('category'),
      price: get('price_mad'),
    };
    const line = i + 2;
    const result = validateProduct(input, existing);
    const errors = result.ok ? [] : Object.values(result.errors).filter(Boolean) as string[];
    const sku = input.sku.trim().toUpperCase();
    if (sku) {
      if (seenInFile.has(sku)) errors.push(`SKU ${sku} is duplicated in this file (line ${seenInFile.get(sku)}).`);
      else seenInFile.set(sku, line);
    }
    return { line, input, errors: [...new Set(errors)], valid: errors.length === 0 };
  });
  const validCount = rows.filter((r) => r.valid).length;
  return { rows, headerErrors, validCount, invalidCount: rows.length - validCount };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Exports products as CSV using the import format, so exports can be re-imported. */
export function exportProductsCsv(products: Product[]): string {
  const lines = [CSV_HEADERS.join(',')];
  for (const p of products) {
    lines.push(
      [p.sku, p.barcode, p.name, p.category, formatAmount(p.priceCents).replace(/ /g, '')]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export { parsePriceToCents };
