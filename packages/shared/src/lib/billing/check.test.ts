import { billCheckReasons } from './check';

const NONE = { started_on: null, not_delivered_days: 0, extra_days: 0, less_days: 0, inactive: false };

describe('billCheckReasons', () => {
  it('names every known reason', () => {
    expect(
      billCheckReasons({ started_on: '2026-12-18', not_delivered_days: 1, extra_days: 6, less_days: 2, inactive: true }),
    ).toEqual([
      'Customer is inactive',
      'Starts on 18/12/2026',
      '1 day not delivered',
      'Extra on 6 days',
      'Less on 2 days',
    ]);
  });

  it('otherwise says that something changed', () => {
    expect(billCheckReasons(NONE)).toEqual(['Item, quantity or price changed']);
  });
});
