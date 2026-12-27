-- The Customers page: one row per customer with what its columns filter and
-- sort on, so the page asks for only the rows it shows. Read with the caller's
-- own rights (security_invoker), so row-level security applies as usual.
create view public.customer_list with (security_invoker = true) as
select c.id, c.full_name, c.mobile_number, c.locality, c.status, c.assigned_worker_id,
  c.milk_type_id, c.default_daily_quantity_ml, c.extra_products,
  array(
    select c.milk_type_id
    union
    select (p ->> 'milk_type_id')::uuid from jsonb_array_elements(c.extra_products) p
  ) as product_ids,
  -- The same balance the bills carry (_recompute_customer_bill_statuses), over
  -- generated bills only. Below zero: paid in advance.
  coalesce((
    select sum(b.subtotal_paise + b.adjustments_total_paise - (
      select coalesce(sum(p.amount_paise), 0)
      from public.payments p where p.bill_id = b.id and p.voided_at is null
    ))
    from public.monthly_bills b
    where b.customer_id = c.id and b.status not in ('draft', 'voided')
  ), 0)::bigint as due_paise
from public.customers c;

create view public.customer_areas with (security_invoker = true) as
select distinct locality from public.customers where locality is not null;

revoke all on public.customer_list, public.customer_areas from public, anon, authenticated;
grant select on public.customer_list, public.customer_areas to authenticated;
