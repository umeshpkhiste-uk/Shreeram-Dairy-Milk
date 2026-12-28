-- The Billing page's totals also say how many customers each amount is from.
drop function public.billing_month_totals(date);

create function public.billing_month_totals(p_month date)
returns table (
  customers bigint, billed_customers bigint,
  charges_paise bigint, paid_paise bigint, due_paise bigint,
  charged_customers bigint, paid_customers bigint, due_customers bigint
)
language sql
stable
set search_path = public
as $$
  select count(*), count(bill_id), coalesce(sum(charges_paise), 0)::bigint,
    coalesce(sum(paid_paise), 0)::bigint, coalesce(sum(due_paise), 0)::bigint,
    count(*) filter (where charges_paise > 0), count(*) filter (where paid_paise > 0),
    count(*) filter (where due_paise > 0)
  from public.billing_list(p_month);
$$;

revoke all on function public.billing_month_totals(date) from public, anon;
grant execute on function public.billing_month_totals(date) to authenticated;
