import type { ProductUnit } from '../types/database';

/**
 * Order/delivery quantities are always stored as an integer base unit
 * (millilitres for litre-priced products, grams for kg-priced products) —
 * never floating point. This is the only place a user-typed decimal (e.g.
 * "1.5" litres) is converted to that integer, so rounding stays consistent.
 * The unit may be typed after the number, in any case: "1500 g", "1.5Kg", "500 ML".
 * A plain number is in L or Kg. Null for anything else, also a unit of the other kind.
 */
export function parseQuantityToBaseUnit(input: string, unit: ProductUnit): number | null {
  const [, number, typedUnit] = /^(\d+(?:\.\d{1,3})?)\s*([a-z]*)$/.exec(input.trim().toLowerCase()) ?? [];
  if (number === undefined) return null;
  const words = UNIT_WORDS[unit];
  const isSmall = words.small.includes(typedUnit);
  if (typedUnit !== '' && !isSmall && !words.large.includes(typedUnit)) return null;
  const value = isSmall ? Number(number) : Math.round(Number(number) * 1000);
  return value > 0 && Number.isInteger(value) ? value : null;
}

const UNIT_WORDS = {
  litre: { small: ['ml'], large: ['l', 'ltr', 'litre', 'litres', 'liter', 'liters'] },
  kg: { small: ['g', 'gm', 'gms', 'gram', 'grams'], large: ['kg', 'kgs'] },
};

const UNITS = {
  litre: { small: 'ml', large: 'L' },
  kg: { small: 'g', large: 'Kg' },
};

/** Litre is the unit when none is known, e.g. a phone's cache saved before products had units. */
export function unitLabel(unit: ProductUnit | undefined): string {
  return UNITS[unit ?? 'litre'].large;
}

/** 500 → "500 ml" or "500 g". */
export function formatQuantity(quantity: number, unit: ProductUnit | undefined): string {
  return `${quantity} ${UNITS[unit ?? 'litre'].small}`;
}

/** A third decimal only when there is one, so quantity × rate is the amount on a bill. */
function largeQuantity(base: number): string {
  return (base / 1000).toFixed(base % 10 === 0 ? 2 : 3);
}

/** Totals in L and Kg, never added together: "12.50 L + 0.50 Kg". */
export function formatQuantityTotal(
  items: { quantity: number; unit: ProductUnit | undefined }[],
): string {
  const totals: Partial<Record<ProductUnit, number>> = {};
  for (const { quantity, unit = 'litre' } of items) {
    totals[unit] = (totals[unit] ?? 0) + quantity;
  }
  const parts = (['litre', 'kg'] as const)
    .filter((unit) => totals[unit])
    .map((unit) => `${largeQuantity(totals[unit] ?? 0)} ${UNITS[unit].large}`);
  return parts.join(' + ') || '0.00 L';
}
