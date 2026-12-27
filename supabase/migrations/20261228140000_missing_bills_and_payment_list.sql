-- "Create all missing bills" on the Billing page: a draft for every customer of
-- the month who has none and has something to charge. All of them or, on an
-- error, none. Returns how many were created.
create function public.create_missing_bills(p_month date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_customer uuid;
  v_created integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  for v_customer in
    select l.customer_id
    from public.billing_list(v_month) l
    where l.bill_id is null
      and exists (select 1 from public._charges(l.customer_id, v_month) ch where ch.amount_paise > 0)
    order by l.full_name, l.customer_id
  loop
    perform public.create_draft_bill(v_customer, v_month);
    v_created := v_created + 1;
  end loop;
  return v_created;
end;
$$;

revoke all on function public.create_missing_bills(date) from public, anon;
grant execute on function public.create_missing_bills(date) to authenticated;

-- The Payments page: each payment with its customer and bill number, so the page
-- filters, sorts and loads one page at a time. The caller's own rights apply.
create view public.payment_list with (security_invoker = true) as
select p.id, p.bill_id, p.customer_id, c.full_name, b.bill_number, p.amount_paise, p.method,
  p.transaction_reference, p.payment_date, p.created_at, p.voided_at is not null as undone
from public.payments p
join public.customers c on c.id = p.customer_id
join public.monthly_bills b on b.id = p.bill_id;

revoke all on public.payment_list from public, anon, authenticated;
grant select on public.payment_list to authenticated;

-- Received in a month (every month when null), by method; undone payments left out.
create function public.payment_totals(p_month date)
returns table (method public.payment_method, payments bigint, amount_paise bigint)
language sql
stable
set search_path = public
as $$
  select p.method, count(*), sum(p.amount_paise)::bigint
  from public.payments p
  where p.voided_at is null
    and (p_month is null or (p.payment_date >= p_month and p.payment_date < p_month + interval '1 month'))
  group by p.method;
$$;

revoke all on function public.payment_totals(date) from public, anon;
grant execute on function public.payment_totals(date) to authenticated;
