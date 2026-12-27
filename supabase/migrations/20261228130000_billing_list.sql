-- The Billing page: every customer who can have a bill for a month, with that
-- bill, so the page filters, sorts and loads one page at a time. Read with the
-- caller's own rights (security invoker), so row-level security applies.
create function public.billing_list(p_month date)
returns table (
  customer_id uuid, full_name text, mobile_number text, customer_status public.customer_status,
  bill_id uuid, bill_number text, bill_status text, flagged boolean,
  charges_paise bigint, total_paise bigint, paid_paise bigint, due_paise bigint
)
language sql
stable
set search_path = public
as $$
  select c.id, c.full_name, c.mobile_number, c.status,
    b.id, b.bill_number, coalesce(b.status::text, 'none'), coalesce(b.flagged_for_review, false),
    b.subtotal_paise + b.adjustments_total_paise, b.total_payable_paise, p.paid,
    -- Same rule as billAmountDue in packages/shared: a paid bill has nothing due
    -- even when the money was recorded on a later bill.
    case when b.status = 'paid' then least(b.total_payable_paise - p.paid, 0)
      else b.total_payable_paise - p.paid end
  from public.customers c
  left join public.monthly_bills b
    on b.customer_id = c.id and b.billing_month = p_month and b.status <> 'voided'
  left join lateral (
    select coalesce(sum(amount_paise), 0)::bigint as paid
    from public.payments where bill_id = b.id and voided_at is null
  ) p on b.id is not null
  -- An inactive customer may still owe for days before they stopped.
  where c.status = 'active' or b.id is not null or c.updated_at >= p_month;
$$;

create function public.billing_month_totals(p_month date)
returns table (
  customers bigint, billed_customers bigint,
  charges_paise bigint, paid_paise bigint, due_paise bigint
)
language sql
stable
set search_path = public
as $$
  select count(*), count(bill_id), coalesce(sum(charges_paise), 0)::bigint,
    coalesce(sum(paid_paise), 0)::bigint, coalesce(sum(due_paise), 0)::bigint
  from public.billing_list(p_month);
$$;

revoke all on function public.billing_list(date), public.billing_month_totals(date) from public, anon;
grant execute on function public.billing_list(date), public.billing_month_totals(date) to authenticated;
