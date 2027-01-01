import { formatQuantity, formatQuantityTotal, parseQuantityToBaseUnit, unitLabel } from './quantity';

describe('product quantities', () => {
  it('uses the small and large unit of the product', () => {
    expect(formatQuantity(500, 'litre')).toBe('500 ml');
    expect(formatQuantity(500, 'kg')).toBe('500 g');
    expect(unitLabel('litre')).toBe('L');
    expect(unitLabel('kg')).toBe('Kg');
  });

  it('falls back to litre when the unit is not known', () => {
    expect(formatQuantity(500, undefined)).toBe('500 ml');
  });

  it('never adds litres and kilos together', () => {
    expect(
      formatQuantityTotal([
        { quantity: 500, unit: 'kg' },
        { quantity: 1500, unit: 'litre' },
        { quantity: 1000, unit: undefined },
      ]),
    ).toBe('2.50 L + 0.50 Kg');
    expect(formatQuantityTotal([{ quantity: 250, unit: 'kg' }])).toBe('0.25 Kg');
    expect(formatQuantityTotal([])).toBe('0.00 L');
  });
});

describe('parseQuantityToBaseUnit', () => {
  it.each([
    ['1500 g', 'kg', 1500],
    ['1500G', 'kg', 1500],
    ['250 gm', 'kg', 250],
    ['1.5 Kg', 'kg', 1500],
    ['1.5KG', 'kg', 1500],
    ['0.5', 'kg', 500],
    ['500 ml', 'litre', 500],
    ['500ML', 'litre', 500],
    ['2 l', 'litre', 2000],
    ['2L', 'litre', 2000],
    [' 1.25 ', 'litre', 1250],
  ] as const)('reads %s of a product sold by the %s', (input, unit, expected) => {
    expect(parseQuantityToBaseUnit(input, unit)).toBe(expected);
  });

  it.each([
    ['', 'kg'],
    ['g', 'kg'],
    ['0 g', 'kg'],
    ['0.5 g', 'kg'],
    ['-1', 'kg'],
    ['1.5 k', 'kg'],
    ['500 ml', 'kg'],
    ['500 g', 'litre'],
  ] as const)('refuses "%s" of a product sold by the %s', (input, unit) => {
    expect(parseQuantityToBaseUnit(input, unit)).toBeNull();
  });
});
