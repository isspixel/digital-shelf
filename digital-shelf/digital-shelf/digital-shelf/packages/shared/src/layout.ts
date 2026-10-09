import type { Display, Position, Product } from './types';

export const MIN_WIDTH_UNITS = 1;
export const MAX_WIDTH_UNITS = 12;
export const MAX_POSITIONS_PER_DISPLAY = 24;

export interface LayoutIssue {
  code: 'empty' | 'overflow' | 'duplicate_product' | 'invalid_width' | 'unknown_product' | 'archived_product' | 'too_many';
  message: string;
  positionId?: string;
}

/** Validates a display's layout against its unit capacity and the company's product catalog. */
export function validateLayout(
  display: Pick<Display, 'units' | 'companyId'>,
  positions: Position[],
  products: Pick<Product, 'id' | 'companyId' | 'archived'>[],
  options: { allowEmpty?: boolean } = {},
): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  if (positions.length === 0 && !options.allowEmpty) {
    issues.push({ code: 'empty', message: 'Add at least one product before publishing.' });
  }
  if (positions.length > MAX_POSITIONS_PER_DISPLAY) {
    issues.push({ code: 'too_many', message: `A display supports at most ${MAX_POSITIONS_PER_DISPLAY} products.` });
  }
  const byId = new Map(products.map((p) => [p.id, p]));
  const seen = new Set<string>();
  let total = 0;
  for (const pos of positions) {
    if (!Number.isInteger(pos.widthUnits) || pos.widthUnits < MIN_WIDTH_UNITS || pos.widthUnits > MAX_WIDTH_UNITS) {
      issues.push({ code: 'invalid_width', message: `Section width must be between ${MIN_WIDTH_UNITS} and ${MAX_WIDTH_UNITS} units.`, positionId: pos.id });
    }
    total += pos.widthUnits;
    const product = byId.get(pos.productId);
    if (!product || product.companyId !== display.companyId) {
      issues.push({ code: 'unknown_product', message: 'A product in this layout no longer exists.', positionId: pos.id });
    } else if (product.archived) {
      issues.push({ code: 'archived_product', message: `"${product.id}" is archived and cannot be shown.`, positionId: pos.id });
    }
    if (seen.has(pos.productId)) {
      issues.push({ code: 'duplicate_product', message: 'The same product appears twice on this display.', positionId: pos.id });
    }
    seen.add(pos.productId);
  }
  if (total > display.units) {
    issues.push({ code: 'overflow', message: `Layout uses ${total} units but the display has ${display.units}.` });
  }
  return issues;
}

/** Clamp a requested width to the valid range and the remaining capacity. */
export function clampWidth(requested: number, units: number, usedByOthers: number): number {
  const remaining = Math.max(MIN_WIDTH_UNITS, units - usedByOthers);
  return Math.min(Math.max(Math.round(requested), MIN_WIDTH_UNITS), MAX_WIDTH_UNITS, remaining);
}

/** Converts layout units to pixel widths for a strip of `widthPx`. Remainder is distributed to the first items. */
export function unitsToPixels(widths: number[], totalUnits: number, widthPx: number): number[] {
  if (totalUnits <= 0) return widths.map(() => 0);
  const unitPx = widthPx / totalUnits;
  return widths.map((w) => Math.floor(w * unitPx));
}
