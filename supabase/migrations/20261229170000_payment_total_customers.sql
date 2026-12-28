-- The Payments page's totals also say how many customers each amount is from. The
-- ids, not a count: a customer who paid by two methods is one customer in the total.
drop function public.payment_totals(date);

create function public.payment_totals(p_month date)
returns table (method public.payment_method, payments bigint, amount_paise bigint, customer_ids uuid[])
language sql
stable
set search_path = public
as $$
  select p.method, count(*), sum(p.amount_paise)::bigint, array_agg(distinct b.customer_id)
  from public.payments p
  join public.monthly_bills b on b.id = p.bill_id
  where p.voided_at is null
    and (p_month is null or (p.payment_date >= p_month and p.payment_date < p_month + interval '1 month'))
  group by p.method;
$$;

revoke all on function public.payment_totals(date) from public, anon;
grant execute on function public.payment_totals(date) to authenticated;
