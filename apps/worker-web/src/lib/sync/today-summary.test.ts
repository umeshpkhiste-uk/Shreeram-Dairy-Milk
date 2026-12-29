import { summarizeRoute, todayRoute } from './today-summary';

const DAY = '2027-01-02';
const customers = ['a', 'b', 'c', 'd'].map((id) => ({
  id,
  milk_type_id: id === 'b' ? 'buffalo' : 'cow',
  default_daily_quantity_ml: 1000,
}));
const record = (
  customer_id: string,
  status: 'completed' | 'partial' | 'missed' | 'skipped',
  delivered_quantity_ml: number,
  sync_status: 'synced' | 'pending' | 'failed' = 'synced',
) => ({
  customer_id,
  delivery_date: DAY,
  milk_type_id: customer_id === 'b' ? 'buffalo' : 'cow',
  scheduled_quantity_ml: 1000,
  delivered_quantity_ml,
  status,
  sync_status,
});

const records = [
  record('a', 'completed', 1000),
  record('b', 'partial', 250, 'pending'),
  record('c', 'missed', 0, 'failed'),
];

it('tallies statuses, quantities, and sync state', () => {
  const route = todayRoute(customers, records, DAY, false);
  expect(route).toHaveLength(4);
  expect(summarizeRoute(route)).toEqual({
    completed: 1,
    partial: 1,
    missed: 1,
    skipped: 0,
    notRecorded: 1,
    toCarry: { cow: 3000, buffalo: 1000 },
    delivered: { cow: 1000, buffalo: 250 },
    synced: 1,
    waitingToSync: 2,
  });
});

it('from 9 AM what nobody marked counts as delivered, but is still not recorded', () => {
  expect(summarizeRoute(todayRoute(customers, records, DAY, true))).toMatchObject({
    completed: 2,
    notRecorded: 1,
    delivered: { cow: 2000, buffalo: 250 },
  });
});

it('nothing is carried for a customer who said not to deliver', () => {
  const route = todayRoute(customers.slice(0, 1), [record('a', 'skipped', 0)], DAY, true);
  expect(summarizeRoute(route)).toMatchObject({ skipped: 1, completed: 0, toCarry: {}, delivered: {} });
});

it('counts a product that is not recorded yet, even when another one is', () => {
  const two = { ...customers[0], extra_products: [{ milk_type_id: 'curd', quantity_ml: 500 }] };
  const route = todayRoute([two], records.slice(0, 1), DAY, false);
  expect(summarizeRoute(route)).toMatchObject({ completed: 1, notRecorded: 1 });
});

it('ignores deliveries for customers no longer on the route', () => {
  const summary = summarizeRoute(todayRoute(customers.slice(0, 1), [record('z', 'completed', 1000)], DAY, false));
  expect(summary).toMatchObject({ completed: 0, notRecorded: 1, delivered: {} });
});

it('leaves out a customer on alternate days on the day between', () => {
  const alternate = [{ milk_type_id: 'cow', first_day: '2027-01-01', last_day: null }];
  const route = [{ ...customers[0], alternate_days: alternate }, customers[2]];
  expect(todayRoute(route, [], '2027-01-02', false)).toHaveLength(1);
  expect(todayRoute(route, [], '2027-01-03', false)).toHaveLength(2);
});

it('leaves out a customer who starts later', () => {
  const later = { ...customers[0], delivery_start_date: '2027-01-05' };
  expect(todayRoute([later], [], DAY, true)).toEqual([]);
  expect(todayRoute([later], [], '2027-01-05', true)).toHaveLength(1);
});
