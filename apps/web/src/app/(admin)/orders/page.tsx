import Link from 'next/link';

import { buttonClass, EmptyState, PageHeader } from '@/components/ui';
import { listCustomers } from '@/lib/data/customers';
import { listRecentOrders } from '@/lib/data/orders';
import { listActiveProducts } from '@/lib/data/products';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { OrderForm } from './order-form';

type PageProps = { searchParams: Promise<{ customer?: string }> };

export default async function OrdersPage({ searchParams }: PageProps) {
  const { customer: customerId } = await searchParams;
  const supabase = await createClient();
  const [customers, workers, products, orders] = await Promise.all([
    listCustomers(supabase, { status: 'active' }),
    listWorkers(supabase),
    listActiveProducts(supabase),
    listRecentOrders(supabase),
  ]);

  const activeWorkers = workers.filter((w) => w.isActive);
  const workerOptions = activeWorkers.map((w) => ({ id: w.id, label: w.fullName }));

  return (
    <div className="flex flex-col gap-2 md:gap-6">
      <PageHeader
        back
        title="New Order"
        description="One-time items such as paneer, ghee and dahi. They are not added to the monthly bill; the worker sees them as a delivery reminder."
        actions={
          <Link href="/orders/walk-in" className={buttonClass('secondary')}>
            Walk-in orders
          </Link>
        }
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
    </div>
  );
}
