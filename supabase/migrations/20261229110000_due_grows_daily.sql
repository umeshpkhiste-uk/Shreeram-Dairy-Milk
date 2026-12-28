-- "Amount due" grows every day at 9 AM. It counts draft bills, which the daily job
-- keeps up to date, and this month's delivered days that are on no bill yet: those
-- after a bill was generated early, or of a customer the job has not reached.
create or replace view public.customer_list with (security_invoker = true) as
select c.id, c.full_name, c.mobile_number, c.locality, c.status, c.assigned_worker_id,
  c.milk_type_id, c.default_daily_quantity_ml, c.extra_products,
  array(
    select c.milk_type_id
    union
    select (p ->> 'milk_type_id')::uuid from jsonb_array_elements(c.extra_products) p
  ) as product_ids,
  -- The same balance the bills carry (_recompute_customer_bill_statuses).
  -- Below zero: paid in advance.
  due.paise as due_paise
from public.customers c
cross join lateral (
  select (coalesce((
    select sum(b.subtotal_paise + b.adjustments_total_paise - (
      select coalesce(sum(p.amount_paise), 0)
      from public.payments p where p.bill_id = b.id and p.voided_at is null
    ))
    from public.monthly_bills b
    where b.customer_id = c.id and b.status <> 'voided'
  ), 0) + coalesce((
    select sum(d.amount_paise)
    from (select date_trunc('month', now() at time zone 'Asia/Kolkata' - interval '9 hours')::date as first_day) m
    left join public.monthly_bills b
      on b.customer_id = c.id and b.billing_month = m.first_day and b.status <> 'voided'
    cross join lateral public.delivered_products(
      coalesce((select max(i.delivery_date) + 1 from public.bill_items i where i.bill_id = b.id), m.first_day),
      (m.first_day + interval '1 month')::date - 1,
      c.id
    ) d
    where b.status is distinct from 'draft'
  ), 0))::bigint as paise
  -- Keeps the sum worked out once per customer when a page filters and sorts on it.
  offset 0
) due;

-- Today's amounts now, instead of from the next 9 AM.
select public._count_daily_bills();
