import { formatDate, formatPaiseAsRupees, unitLabel } from '@shreeram/shared';

import { FilterForm } from '@/components/filter-form';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { listCustomers } from '@/lib/data/customers';
import { listRecentOrders } from '@/lib/data/orders';
import { listActiveProducts } from '@/lib/data/products';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { OrderActions } from './order-actions';
import { OrderForm } from './order-form';

type PageProps = { searchParams: Promise<{ status?: string; search?: string; customer?: string }> };

export default async function OrdersPage({ searchParams }: PageProps) {
  const { status = 'any', search = '', customer: customerId } = await searchParams;
  const supabase = await createClient();
  const [customers, workers, products, orders] = await Promise.all([
    listCustomers(supabase, { status: 'active' }),
    listWorkers(supabase),
    listActiveProducts(supabase),
    listRecentOrders(supabase),
  ]);

  const activeWorkers = workers.filter((w) => w.isActive);
  const workerOptions = activeWorkers.map((w) => ({ id: w.id, label: w.fullName }));

  const visibleOrders = orders.filter(
    ({ order, customerName }) =>
      customerName.toLowerCase().includes(search.trim().toLowerCase()) &&
      (status === 'any' ||
        (order.status === 'cancelled' ? status === 'cancelled' : status === order.payment_status)),
  );

  return (
    <div className="flex flex-col gap-2 md:gap-6">
      <PageHeader
        back
        title="New Order"
        description="One-time items such as paneer, ghee and dahi. They are not added to the monthly bill; the worker sees them as a delivery reminder."
      />

      {customers.length === 0 ? (
        <EmptyState
          title="No active customers"
          description="Add a customer before placing an order, or use the walk-in name field."
        />
      ) : activeWorkers.length === 0 ? (
        <EmptyState title="No active workers" description="Activate a worker before placing an order." />
      ) : products.length === 0 ? (
        <EmptyState title="No products available" description="No active items in the catalog." />
      ) : (
        <OrderForm
          customers={customers.map((c) => {
            const last = orders.find((o) => o.order.customer_id === c.id && o.order.status === 'active');
            return {
              name: c.full_name,
              mobile: c.mobile_number,
              address: c.address,
              workerId: activeWorkers.find((w) => w.id === c.assigned_worker_id)?.id ?? null,
              lastOrder: last ? { date: last.order.order_date, items: last.items } : null,
            };
          })}
          workers={workerOptions}
          products={products}
          initialCustomerName={customers.find((c) => c.id === customerId)?.full_name}
        />
      )}

      <Card className="max-md:mt-2">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold text-text">Recent orders</h2>
          {orders.length > 0 ? (
            <FilterForm className="flex flex-wrap items-start gap-3 max-md:w-full max-md:[&>label]:flex-1">
              <label className="flex flex-col gap-1 text-sm font-medium text-text">
                Status
                <select
                  name="status"
                  defaultValue={status}
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
                >
                  <option value="any">Any status</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-text">
                Customer search
                <input
                  name="search"
                  defaultValue={search}
                  placeholder="Customer name"
                  className="min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
                />
              </label>
            </FilterForm>
          ) : null}
        </div>
        {orders.length === 0 ? (
          <EmptyState title="No orders yet" description="Orders you place above appear here." />
        ) : visibleOrders.length === 0 ? (
          <EmptyState title="No recent orders match these filters" />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {visibleOrders.map(({ order, customerName, workerName, items, totalAmountPaise }) => {
              const quantitiesByProduct = Object.fromEntries(items.map((i) => [i.productId, i.quantity]));
              const cancelled = order.status === 'cancelled';
              const paid = order.payment_status === 'paid';
              return (
                <li key={order.id} className="py-4 last:pb-0">
                  <div className="flex items-start justify-between gap-2 md:flex-wrap">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-text">
                        {customerName}
                        <Badge
                          label={cancelled ? 'Cancelled' : paid ? 'Paid' : 'Unpaid'}
                          tone={cancelled ? 'neutral' : paid ? 'success' : 'warning'}
                        />
                      </p>
                      <p className="mt-0.5 text-sm text-text-secondary">
                        {formatDate(order.order_date)} · {workerName}
                      </p>
                    </div>
                    <p className={`text-lg font-semibold tabular-nums ${cancelled ? 'text-text-secondary line-through' : 'text-text'}`}>
                      {formatPaiseAsRupees(totalAmountPaise)}
                    </p>
                  </div>
                  <ul className="mt-2 text-sm text-text-secondary">
                    {items.map((item) => (
                      <li key={item.productId} className="flex justify-between gap-4 py-0.5 tabular-nums">
                        <span>
                          {item.productName} · {item.quantity / 1000} {unitLabel(item.unit)}
                        </span>
                        <span>{formatPaiseAsRupees(item.amountPaise)}</span>
                      </li>
                    ))}
                  </ul>
                  {order.notes ? (
                    <p className="mt-1 text-sm text-text-secondary">Note: {order.notes}</p>
                  ) : null}
                  {order.status === 'active' ? (
                    <OrderActions
                      orderId={order.id}
                      paymentStatus={order.payment_status}
                      paymentMethod={order.payment_method}
                      products={[
                        ...products,
                        ...items
                          .filter((i) => !products.some((p) => p.id === i.productId))
                          .map((i) => ({ id: i.productId, name: i.productName, unit: i.unit })),
                      ]}
                      workers={workerOptions}
                      currentQuantitiesBaseUnit={quantitiesByProduct}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
