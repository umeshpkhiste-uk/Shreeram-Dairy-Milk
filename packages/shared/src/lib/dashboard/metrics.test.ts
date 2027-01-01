import { liveCustomerGroups, mergeDeliveryReport, type CustomerRow, type DeliveryRow } from './metrics';

function customer(overrides: Partial<CustomerRow> = {}): CustomerRow {
  return {
    id: 'customer-1',
    full_name: 'Test Customer',
    mobile_number: '+919000000000',
    email: null,
    address: '1 Test St',
    locality: null,
    landmark: null,
    assigned_worker_id: 'worker-1',
    route_id: null,
    route_sequence: null,
    status: 'active',
    default_daily_quantity_ml: 500,
    milk_type_id: 'milk-1',
    extra_products: [],
    preferred_delivery_window: null,
    delivery_start_date: '2026-01-01',
    notes: null,
    billing_contact_name: null,
    billing_contact_phone: null,
    account_reference: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    created_by: null,
    ...overrides,
  };
}

function delivery(overrides: Partial<DeliveryRow> = {}): DeliveryRow {
  return {
    id: 'delivery-1',
    customer_id: 'customer-1',
    worker_id: 'worker-1',
    milk_type_id: 'milk-1',
    delivery_date: '2026-01-15',
    scheduled_quantity_ml: 500,
    delivered_quantity_ml: 500,
    status: 'completed',
    reason: null,
    price_paise_snapshot: 5500,
    device_recorded_at: '2026-01-15T06:00:00.000Z',
    server_created_at: '2026-01-15T06:00:01.000Z',
    version: 1,
    has_conflict: false,
    created_by: 'worker-1',
    updated_at: '2026-01-15T06:00:01.000Z',
    ...overrides,
  };
}

describe('mergeDeliveryReport', () => {
  it('includes a customer with no delivery row', () => {
    const rows = mergeDeliveryReport([customer({ id: 'c1' })], [], '2026-01-15');
    expect(rows).toHaveLength(1);
    expect(rows[0].delivery).toBeNull();
  });

  it('pairs a customer with their matching delivery', () => {
    const rows = mergeDeliveryReport(
      [customer({ id: 'c1' })],
      [delivery({ customer_id: 'c1', status: 'partial' })],
      '2026-01-15',
    );
    expect(rows[0].delivery?.status).toBe('partial');
  });
});

describe('liveCustomerGroups', () => {
  it('puts each live customer in one group, and the parts add up', () => {
    const customers = [
      customer({ id: 'two-products' }),
      customer({ id: 'one-of-two' }),
      customer({ id: 'told-not-to' }),
      customer({ id: 'alternate-off' }),
      customer({ id: 'later', delivery_start_date: '2026-01-20' }),
      customer({ id: 'stopped', status: 'inactive' }),
    ];
    const row = (id: string, status: string) => ({ customer: { id }, status });
    const report = [
      row('two-products', 'completed'),
      row('two-products', 'missed'),
      row('one-of-two', 'completed'),
      row('one-of-two', 'skipped'),
      row('told-not-to', 'skipped'),
      row('stopped', 'completed'),
    ];
    expect(liveCustomerGroups(customers, report, '2026-01-15')).toEqual({
      live: ['two-products', 'one-of-two', 'told-not-to', 'alternate-off', 'later'],
      getting: ['two-products', 'one-of-two'],
      double: ['two-products'],
      off: ['told-not-to', 'alternate-off'],
      starting: ['later'],
    });
  });
});
