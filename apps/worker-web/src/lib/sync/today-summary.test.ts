import { summarizeTodayDeliveries } from './today-summary';

const customers = ['a', 'b', 'c', 'd'].map((id) => ({
  id,
  milk_type_id: id === 'b' ? 'buffalo' : 'cow',
  default_daily_quantity_ml: 1000,
}));

describe('summarizeTodayDeliveries', () => {
  it('tallies statuses, quantities, and sync state', () => {
    const s = summarizeTodayDeliveries(customers, [
      {
        customer_id: 'a',
        milk_type_id: 'cow',
        scheduled_quantity_ml: 1000,
        delivered_quantity_ml: 1000,
        status: 'completed',
        sync_status: 'synced',
      },
      {
        customer_id: 'b',
        milk_type_id: 'buffalo',
        scheduled_quantity_ml: 1000,
        delivered_quantity_ml: 250,
        status: 'partial',
        sync_status: 'pending',
      },
      {
        customer_id: 'c',
        milk_type_id: 'cow',
        scheduled_quantity_ml: 1000,
        delivered_quantity_ml: 0,
        status: 'missed',
        sync_status: 'failed',
      },
    ], '2027-01-02');
    expect(s).toMatchObject({
      totalCustomers: 4,
      delivered: 1,
      partial: 1,
      missed: 1,
      skipped: 0,
      notRecorded: 1,
      deliveredMlByMilkType: { cow: 1000, buffalo: 250 },
      synced: 1,
      waitingToSync: 2,
    });
  });

  it('counts a product that is not recorded yet, even when another one is', () => {
    const s = summarizeTodayDeliveries(
      [{ ...customers[0], extra_products: [{ milk_type_id: 'curd', quantity_ml: 500 }] }],
      [
        {
          customer_id: 'a',
          milk_type_id: 'cow',
          scheduled_quantity_ml: 1000,
          delivered_quantity_ml: 1000,
          status: 'completed',
          sync_status: 'synced',
        },
      ],
      '2027-01-02',
    );
    expect(s).toMatchObject({ totalCustomers: 1, delivered: 1, notRecorded: 1 });
  });

  it('ignores deliveries for customers no longer on the route', () => {
    const s = summarizeTodayDeliveries(customers.slice(0, 1), [
      {
        customer_id: 'z',
        milk_type_id: 'cow',
        scheduled_quantity_ml: 1000,
        delivered_quantity_ml: 1000,
        status: 'completed',
        sync_status: 'synced',
      },
    ], '2027-01-02');
    expect(s.delivered).toBe(0);
    expect(s.deliveredMlByMilkType).toEqual({});
    expect(s.notRecorded).toBe(1);
  });

  it('leaves out a customer on alternate days on the day between', () => {
    const alternate = [{ milk_type_id: 'cow', first_day: '2027-01-01', last_day: null }];
    const route = [{ ...customers[0], alternate_days: alternate }, customers[2]];
    expect(summarizeTodayDeliveries(route, [], '2027-01-02')).toMatchObject({ totalCustomers: 1, notRecorded: 1 });
    expect(summarizeTodayDeliveries(route, [], '2027-01-03')).toMatchObject({ totalCustomers: 2, notRecorded: 2 });
  });

  it('handles an empty route', () => {
    const s = summarizeTodayDeliveries([], [], '2027-01-02');
    expect(s.totalCustomers).toBe(0);
    expect(s.notRecorded).toBe(0);
  });
});
