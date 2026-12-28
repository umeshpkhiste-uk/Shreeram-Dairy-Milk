import { alternateDay, customerProducts, dayProducts, dayStatus } from './products';

const customer = {
  milk_type_id: 'cow',
  default_daily_quantity_ml: 1000,
  extra_products: [{ milk_type_id: 'curd', quantity_ml: 500 }],
};
const delivery = (milk_type_id: string) => ({ milk_type_id, scheduled_quantity_ml: 1 });

describe('customerProducts', () => {
  it('lists the first product, then the extras', () => {
    expect(customerProducts(customer)).toEqual([
      { milkTypeId: 'cow', quantity: 1000 },
      { milkTypeId: 'curd', quantity: 500 },
    ]);
  });

  it('works on a row cached before extra products existed', () => {
    const { extra_products, ...old } = customer;
    expect(extra_products).toHaveLength(1);
    expect(customerProducts(old)).toEqual([{ milkTypeId: 'cow', quantity: 1000 }]);
  });
});

describe('dayProducts', () => {
  it('pairs each product with its own delivery', () => {
    const curd = delivery('curd');
    expect(dayProducts(customer, [curd], '2027-01-01').map((p) => p.delivery)).toEqual([null, curd]);
  });

  it('keeps a delivery of a removed product, in place of one unrecorded product', () => {
    const rows = dayProducts(customer, [delivery('buffalo')], '2027-01-01');
    expect(rows.map((p) => p.milkTypeId)).toEqual(['buffalo', 'curd']);
  });

  it('never drops a recorded product for a removed one', () => {
    const rows = dayProducts(customer, ['buffalo', 'cow', 'curd'].map(delivery), '2027-01-01');
    expect(rows.every((p) => p.delivery !== null)).toBe(true);
    expect(rows).toHaveLength(3);
  });
});

describe('alternate days', () => {
  const plan = [{ milk_type_id: 'curd', first_day: '2027-01-01', last_day: null }];
  const alternate = { ...customer, alternate_days: plan };

  it('is due every second day, also across months', () => {
    const due = ['2027-01-01', '2027-01-02', '2027-01-31', '2027-02-01', '2027-02-02'].map((d) =>
      alternateDay(plan, 'curd', d),
    );
    expect(due).toEqual(['due', 'off', 'due', 'off', 'due']);
  });

  it('is daily before the first day, after the last day and for other items', () => {
    const ended = [{ ...plan[0], last_day: '2027-01-05' }];
    expect(alternateDay(plan, 'curd', '2026-12-31')).toBeNull();
    expect(alternateDay(ended, 'curd', '2027-01-06')).toBeNull();
    expect(alternateDay(plan, 'cow', '2027-01-02')).toBeNull();
  });

  it('leaves the item out on its off day only', () => {
    expect(dayProducts(alternate, [], '2027-01-01').map((p) => p.milkTypeId)).toEqual(['cow', 'curd']);
    expect(dayProducts(alternate, [], '2027-01-02').map((p) => p.milkTypeId)).toEqual(['cow']);
  });

  it('counts an item given on its off day as extra, not instead of another', () => {
    const rows = dayProducts(alternate, [delivery('curd')], '2027-01-02');
    expect(rows.map((p) => [p.milkTypeId, p.delivery !== null])).toEqual([['cow', false], ['curd', true]]);
  });
});

describe('dayStatus', () => {
  it.each([
    [[], null],
    [['completed', 'completed'], 'completed'],
    [['completed', 'missed'], 'partial'],
    [['missed', 'skipped'], 'missed'],
    [['skipped', 'skipped'], 'skipped'],
  ] as const)('%j → %s', (statuses, expected) => {
    expect(dayStatus([...statuses])).toBe(expected);
  });
});
