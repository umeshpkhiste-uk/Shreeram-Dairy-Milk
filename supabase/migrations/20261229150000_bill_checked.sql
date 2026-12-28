-- "No issue" on the list of bills to check: the admin looked at the bill and it
-- is right, so it leaves the list. What is kept is the difference from the normal
-- month: ordinary days add the same to both sides, so the bill stays off the list
-- as the month goes on, and comes back when something new changes it.
create table public.bill_checks (
  bill_id uuid primary key references public.monthly_bills (id) on delete cascade,
  difference_paise bigint not null,
  checked_by uuid not null default auth.uid() references public.profiles (id),
  checked_at timestamptz not null default now()
);

-- Only through the two functions below.
alter table public.bill_checks enable row level security;
revoke all on public.bill_checks from public, anon, authenticated;

-- p_difference_paise is the difference the admin saw, so a change that arrived
-- in the meantime still brings the bill back.
create function public.confirm_bill_checked(p_bill_id uuid, p_difference_paise bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if not exists (select 1 from public.monthly_bills where id = p_bill_id and status = 'draft') then
    raise exception 'This bill is no longer a draft';
  end if;

  insert into public.bill_checks (bill_id, difference_paise)
  values (p_bill_id, p_difference_paise)
  on conflict (bill_id) do update
  set difference_paise = excluded.difference_paise, checked_by = auth.uid(), checked_at = now();
end;
$$;

revoke all on function public.confirm_bill_checked(uuid, bigint) from public, anon;
grant execute on function public.confirm_bill_checked(uuid, bigint) to authenticated;

-- As before, without the bills already checked.
create or replace function public.bills_to_check(p_month date)
returns table (
  bill_id uuid,
  customer_id uuid,
  full_name text,
  normal_paise bigint,
  charges_paise bigint,
  -- Only when after the first of the month.
  started_on date,
  not_delivered_days integer,
  extra_days integer,
  less_days integer,
  inactive boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := least((v_from + interval '1 month')::date - 1, public._delivered_through());
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  return query
  with drafts as (
    select b.id, c.id as customer, c.full_name::text as name, c.delivery_start_date, c.status,
      -- A record that arrived after the draft was last counted is counted here.
      case when exists (
        select 1 from public.deliveries d
        where d.customer_id = c.id and d.delivery_date between v_from and v_to
          and d.updated_at >= b.updated_at
      ) then (
        select coalesce(sum(ch.amount_paise), 0)::bigint from public._charges(c.id, v_from) ch
      ) else b.subtotal_paise::bigint end as charges,
      (
        select coalesce(sum(
          round(public.resolve_milk_price_paise(c.id, p.milk_type_id, v_to)::numeric * p.quantity_ml / 1000)
          * case when exists (
              select 1 from public.alternate_days a
              where a.customer_id = c.id and a.milk_type_id = p.milk_type_id
            ) then (
              select count(*) from generate_series(v_from::timestamp, v_to, '1 day') g
              where not public._is_off_day(c.id, p.milk_type_id, g::date)
            ) else v_to - v_from + 1 end
        ), 0)::bigint
        from public._customer_products_on(c.id, greatest(v_to, c.delivery_start_date)) p
      ) as normal
    from public.monthly_bills b
    join public.customers c on c.id = b.customer_id
    where b.billing_month = v_from and b.status = 'draft'
  )
  select x.id, x.customer, x.name, x.normal, x.charges,
    case when x.delivery_start_date > v_from then x.delivery_start_date end,
    r.not_delivered, r.extra, r.less, x.status <> 'active'
  from drafts x
  cross join lateral (
    select
      count(distinct d.delivery_date) filter (where d.status in ('skipped', 'missed'))::integer as not_delivered,
      count(distinct d.delivery_date) filter (
        where d.status in ('completed', 'partial') and d.delivered_quantity_ml > coalesce(p.planned, 0)
      )::integer as extra,
      count(distinct d.delivery_date) filter (
        where d.status in ('completed', 'partial') and d.delivered_quantity_ml < p.planned
      )::integer as less
    from public.deliveries d
    left join lateral (
      select sum(q.quantity_ml) as planned
      from public._customer_products_on(d.customer_id, d.delivery_date) q
      where q.milk_type_id = d.milk_type_id
        and not public._is_off_day(d.customer_id, d.milk_type_id, d.delivery_date)
    ) p on true
    where d.customer_id = x.customer and d.delivery_date between v_from and v_to
  ) r
  where (x.charges <= 0 or abs(x.charges - x.normal) * 10 > x.normal)
    and not exists (
      select 1 from public.bill_checks k
      where k.bill_id = x.id and k.difference_paise = x.charges - x.normal
    )
  order by x.name, x.id;
end;
$$;
