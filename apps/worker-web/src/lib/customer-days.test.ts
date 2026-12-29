import { customerDays, dueProducts } from './customer-days';
import { summarizeHistory } from './history-summary';

const TODAY = '2026-12-29';
const customer = { milk_type_id: 'cow', default_daily_quantity_ml: 1000, delivery_start_date: '2026-12-01' };
const record = (delivery_date: string, status: 'completed' | 'missed' | 'skipped', milk_type_id = 'cow') => ({
  delivery_date,
  milk_type_id,
  scheduled_quantity_ml: 1000,
  delivered_quantity_ml: status === 'completed' ? 1000 : 0,
  status,
});
const counted = (days: string[], quantity_ml = 1000) => ({ customer_id: 'c', milk_type_id: 'cow', quantity_ml, days });

it('today is open until 9 AM and delivered after, unless it was marked otherwise', () => {
  expect(dueProducts(customer, [], TODAY, false)).toMatchObject([{ status: null }]);
  expect(dueProducts(customer, [], TODAY, true)).toMatchObject([{ status: 'completed', delivery: null }]);
  expect(dueProducts(customer, [record(TODAY, 'missed')], TODAY, true)).toMatchObject([{ status: 'missed' }]);
});

it('nothing is due before the start date', () => {
  expect(dueProducts({ ...customer, delivery_start_date: '2026-12-30' }, [], TODAY, true)).toEqual([]);
  expect(dueProducts({ ...customer, delivery_start_date: TODAY }, [], TODAY, true)).toHaveLength(1);
});

it('not to deliver covers a product added since', () => {
  const two = { ...customer, extra_products: [{ milk_type_id: 'curd', quantity_ml: 500 }] };
  expect(dueProducts(two, [record(TODAY, 'skipped')], TODAY, true)).toMatchObject([{ status: 'skipped' }]);
});

it('counts past days as the server does, and a record on the phone wins', () => {
  const days = customerDays(
    customer,
    [record('2026-12-27', 'missed'), record('2026-12-26', 'skipped')],
    [counted(['2026-12-25'], 100), counted(['2026-12-26', '2026-12-27', '2026-12-28', TODAY])],
    TODAY,
    true,
  );
  expect(summarizeHistory(days, '2026-12-15', TODAY)).toEqual({
    delivered: 3,
    missed: 1,
    skipped: 1,
    quantities: [
      { milkTypeId: 'cow', quantity: 100 },
      { milkTypeId: 'cow', quantity: 1000 },
      { milkTypeId: 'cow', quantity: 1000 },
    ],
  });
});
