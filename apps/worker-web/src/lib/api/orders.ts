import { readAll, readByIds, type Database } from '@shreeram/shared';

import { supabase } from '@/lib/supabase/client';

export type OrderRow = Database['public']['Tables']['orders']['Row'];

export type WorkerOrderItem = {
  productName: string;
  unit: 'litre' | 'kg';
  quantity: number;
};

export type WorkerOrder = {
  order: OrderRow;
  customerName: string;
  /** Null for a walk-in order. */
  address: string | null;
  items: WorkerOrderItem[];
};

/**
 * Orders assigned to the signed-in worker — RLS already restricts `orders`
 * to rows where `worker_id = auth.uid()`, so no extra filter is needed here.
 * Read-only: the worker app never writes to orders/order_items (no
 * fulfilment action from the worker side, per owner decision).
 */
export async function listOrdersForWorker(): Promise<WorkerOrder[]> {
  const orders = await readAll((from, to) =>
    supabase
      .from('orders')
      .select('*')
      .eq('status', 'active')
      .order('order_date', { ascending: false })
      .order('id')
      .range(from, to),
  );
  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const [customers, items, productsRes] = await Promise.all([
    // Also customers of another worker's route, which this worker can't read otherwise.
    readAll((from, to) => supabase.rpc('worker_order_customers').order('id').range(from, to)),
    readByIds(orderIds, (ids, from, to) =>
      supabase.from('order_items').select('*').in('order_id', ids).order('id').range(from, to),
    ),
    supabase.from('products').select('id, name, unit'),
  ]);
  if (productsRes.error) throw productsRes.error;

  const customerById = new Map(customers.map((c) => [c.id, c]));
  const productById = new Map((productsRes.data ?? []).map((p) => [p.id, p]));
  const itemsByOrderId = new Map<string, WorkerOrderItem[]>();
  for (const item of items) {
    const product = productById.get(item.product_id);
    const list = itemsByOrderId.get(item.order_id) ?? [];
    list.push({
      productName: product?.name ?? 'Item',
      unit: product?.unit ?? 'kg',
      quantity: item.quantity,
    });
    itemsByOrderId.set(item.order_id, list);
  }

  return orders.map((order) => {
    const customer = order.customer_id ? customerById.get(order.customer_id) : undefined;
    return {
      order,
      customerName: customer?.full_name ?? order.walk_in_customer_name ?? 'Unknown customer',
      address: customer?.address ?? null,
      items: itemsByOrderId.get(order.id) ?? [],
    };
  });
}
