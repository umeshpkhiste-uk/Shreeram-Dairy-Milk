-- "Generate all bills" with a check first: the drafts that differ from the
-- customer's normal month are listed, and any of them can be left out. The
-- generating runs in small groups, so more customers never meet the 8-second
-- limit on one request.

-- A month's drafts whose milk charges are more than 10% above or below the
-- customer's daily milk for every day of the month (so far), or are nothing.
create function public.bills_to_check(p_month date)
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
  where x.charges <= 0 or abs(x.charges - x.normal) * 10 > x.normal
  order by x.name, x.id;
end;
$$;

drop function public.generate_all_drafts(date);

-- Generates the month's drafts, at most p_limit of them, without those in
-- p_leave_out. Each call is all or none; returns how many.
create function public.generate_all_drafts(
  p_month date,
  p_leave_out uuid[] default '{}',
  p_limit integer default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill record;
  v_generated integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  for v_bill in
    select id, bill_number from public.monthly_bills
    where billing_month = date_trunc('month', p_month)::date and status = 'draft'
      and id <> all (coalesce(p_leave_out, '{}'))
    order by bill_number
    limit p_limit
  loop
    begin
      perform public.generate_bill(v_bill.id);
    exception when raise_exception then
      raise exception 'Bill %: %', v_bill.bill_number, sqlerrm;
    end;
    v_generated := v_generated + 1;
  end loop;
  return v_generated;
end;
$$;

revoke all on function public.bills_to_check(date), public.generate_all_drafts(date, uuid[], integer) from public, anon;
grant execute on function public.bills_to_check(date), public.generate_all_drafts(date, uuid[], integer) to authenticated;
