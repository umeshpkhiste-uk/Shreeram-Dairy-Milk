-- Owner decision: all of December 2026 is charged at the prices in Settings, which
-- reached daily customers only from 01/01/2027, also on the two bills already generated.

-- A standard price set afterwards for past days. The price history (_row_on) stays as it was.
create table public.milk_type_price_corrections (
  milk_type_id uuid not null references public.milk_types (id),
  from_day date not null,
  to_day date not null,
  price_paise bigint not null check (price_paise >= 0),
  created_at timestamptz not null default now(),
  primary key (milk_type_id, from_day),
  check (to_day >= from_day)
);
alter table public.milk_type_price_corrections enable row level security;
revoke all on public.milk_type_price_corrections from public, anon, authenticated;

create or replace function public.resolve_milk_price_paise(
  p_customer_id uuid,
  p_milk_type_id uuid,
  p_as_of date
)
returns bigint
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (
      select price_paise
      from public.customer_milk_rates
      where customer_id = p_customer_id
        and milk_type_id = p_milk_type_id
        and effective_from <= p_as_of
        and (effective_to is null or effective_to > p_as_of)
      order by effective_from desc
      limit 1
    ),
    (
      select price_paise
      from public.milk_type_price_corrections
      where milk_type_id = p_milk_type_id and p_as_of between from_day and to_day
      order by from_day desc
      limit 1
    ),
    (
      select (public._row_on('milk_types', m.id, p_as_of, to_jsonb(m))->>'default_price_paise')::bigint
      from public.milk_types m where m.id = p_milk_type_id
    )
  );
$$;

insert into public.milk_type_price_corrections (milk_type_id, from_day, to_day, price_paise)
select milk_type_id, '2026-12-01', '2026-12-31', price_paise
from public.products where milk_type_id is not null;

-- One generated bill is of a customer with an own, lower rate.
with own as (
  update public.customer_milk_rates r set effective_to = '2026-12-01'
  from public.monthly_bills b, public.products p
  where b.bill_number = 'SDDS-1226-0003' and r.customer_id = b.customer_id
    and p.milk_type_id = r.milk_type_id
    and r.effective_to is null and r.effective_from < '2026-12-01' and r.price_paise < p.price_paise
  returning r.customer_id, r.milk_type_id, p.price_paise
)
insert into public.customer_milk_rates (customer_id, milk_type_id, price_paise, effective_from)
select customer_id, milk_type_id, price_paise, '2026-12-01' from own;

-- The two generated bills, as generate_bill does it; then every open bill.
do $$
declare
  v_bill record;
begin
  for v_bill in
    select id from public.monthly_bills where bill_number in ('SDDS-1226-0001', 'SDDS-1226-0003')
  loop
    perform public._refresh_bill(v_bill.id);
    update public.monthly_bills
    set finalized_at = now(), flagged_for_review = false, flagged_reason = null
    where id = v_bill.id;
    perform public._recompute_bill_status(v_bill.id);
  end loop;

  for v_bill in
    select distinct on (customer_id) id from public.monthly_bills
    where status = 'draft' order by customer_id, billing_month desc
  loop
    perform public._refresh_bill(v_bill.id);
  end loop;
end;
$$;
