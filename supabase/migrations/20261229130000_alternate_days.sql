-- Alternate days: a few customers take an item every second day, not daily. The
-- item is due on first_day and every second day after it, also across months.
-- A customer without a row here is not touched by any of this.
create table public.alternate_days (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  milk_type_id uuid not null references public.milk_types (id),
  first_day date not null,
  -- Null: until stopped.
  last_day date check (last_day >= first_day),
  unique (customer_id, milk_type_id, first_day)
);

alter table public.alternate_days enable row level security;
revoke all on public.alternate_days from public, anon, authenticated;
grant select on public.alternate_days to authenticated;

-- Whoever can see the customer: the admin and the assigned worker.
create policy alternate_days_select on public.alternate_days for select to authenticated
using (exists (select 1 from public.customers c where c.id = customer_id));

create trigger audit_alternate_days
  after insert or update on public.alternate_days
  for each row execute function public.audit_row_change();

-- Same rule as alternateDay in packages/shared.
create function public._is_off_day(p_customer_id uuid, p_milk_type_id uuid, p_day date)
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from public.alternate_days a
    where a.customer_id = p_customer_id and a.milk_type_id = p_milk_type_id
      and p_day >= a.first_day and (a.last_day is null or p_day <= a.last_day)
      and (p_day - a.first_day) % 2 = 1
  );
$$;

CREATE OR REPLACE FUNCTION public._charges_between(p_customer_id uuid, p_from date, p_to date)
 RETURNS TABLE(delivery_id uuid, day date, milk_type_id uuid, quantity_ml integer, price_paise bigint, amount_paise bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with bill as (
    select c.id as customer_id, p_from as first_day,
      least(p_to, (now() at time zone 'Asia/Kolkata')::date) as last_day,
      -- What a worker recorded counts at once; any other day from 9 AM.
      least(p_to, public._delivered_through()) as last_default_day,
      c.delivery_start_date, to_jsonb(c) as customer_now
    from public.customers c
    where c.id = p_customer_id
  ), recorded as (
    select d.* from public.deliveries d
    join bill on d.customer_id = bill.customer_id
      and d.delivery_date between bill.first_day and bill.last_day
  ), days as (
    select g::date as day, bill.customer_id,
      public._row_on('customers', bill.customer_id, g::date, bill.customer_now) as customer
    from bill, generate_series(
      greatest(bill.first_day, bill.delivery_start_date)::timestamp, bill.last_default_day, '1 day'
    ) g
    -- Customer informed covers the whole day, also a product added since.
    where not exists (
      select 1 from recorded r where r.delivery_date = g::date and r.status = 'skipped'
    )
  ), expected as (
    select days.day, days.customer_id, p.milk_type_id, p.quantity_ml, p.n
    from days
    cross join lateral public._customer_products_on(days.customer_id, days.day) p
    where customer->>'status' = 'active'
      and not public._is_off_day(days.customer_id, p.milk_type_id, days.day)
  ), unrecorded as (
    select e.*, row_number() over (partition by e.day order by e.n) as rn
    from expected e
    where not exists (
      select 1 from recorded r
      where r.delivery_date = e.day and r.milk_type_id = e.milk_type_id
    )
  ), charges as (
    select r.id as delivery_id, r.delivery_date as day, r.milk_type_id,
      -- A delivered day follows a quantity change that was entered after it was
      -- recorded; otherwise what the worker recorded stands.
      coalesce((
        select p.quantity_ml
        from public._customer_products_on(r.customer_id, r.delivery_date) p
        where p.milk_type_id = r.milk_type_id
          and r.status = 'completed'
          and p.set_at > r.device_recorded_at
      ), r.delivered_quantity_ml) as quantity_ml,
      -- A customer rate set later with an earlier start date counts for recorded
      -- days too; without one, the price the delivery was recorded with stays.
      coalesce((
        select cr.price_paise from public.customer_milk_rates cr
        where cr.customer_id = r.customer_id
          and cr.milk_type_id = r.milk_type_id
          and cr.effective_from <= r.delivery_date
          and (cr.effective_to is null or cr.effective_to > r.delivery_date)
        order by cr.effective_from desc
        limit 1
      ), r.price_paise_snapshot) as price_paise
    from recorded r
    where r.status in ('completed', 'partial')
    union all
    select null, u.day, u.milk_type_id, u.quantity_ml,
      public.resolve_milk_price_paise(u.customer_id, u.milk_type_id, u.day)
    from unrecorded u
    -- As in dayProducts (packages/shared): a record of a product since taken off
    -- the customer stands in for one unrecorded product. One given on its off day
    -- is extra, and stands in for nothing.
    where u.rn > (
      select count(*) from recorded r
      where r.delivery_date = u.day and not exists (
        select 1 from expected e where e.day = u.day and e.milk_type_id = r.milk_type_id
      ) and not public._is_off_day(p_customer_id, r.milk_type_id, u.day)
    )
  )
  select delivery_id, day, milk_type_id, quantity_ml, price_paise,
    round((price_paise::numeric * quantity_ml::numeric) / 1000)::bigint
  from charges;
$function$;

-- Drafts follow at once; a generated bill that covers the days is flagged.
create function public._alternate_days_changed(p_customer_id uuid, p_from date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.monthly_bills b
  set flagged_for_review = true,
      flagged_reason = coalesce(b.flagged_reason || '; ', '')
        || 'The alternate days from ' || p_from || ' changed after this bill was generated'
  where b.customer_id = p_customer_id
    and b.status in ('finalized', 'partially_paid', 'paid')
    and (b.billing_month + interval '1 month')::date > p_from
    and public._delivered_through(b.finalized_at) >= p_from;

  perform public._refresh_bill(b.id) from public.monthly_bills b
  where b.customer_id = p_customer_id and b.status = 'draft';
end;
$$;

-- The items are delivered daily again from a day on.
create function public._end_alternate_days(p_customer_id uuid, p_milk_type_ids uuid[], p_from date)
returns void
language sql
security definer
set search_path = public
as $$
  with removed as (
    delete from public.alternate_days
    where customer_id = p_customer_id and milk_type_id = any (p_milk_type_ids) and first_day >= p_from
    returning *
  )
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_data)
  select auth.uid(), 'DELETE', 'alternate_days', r.id, to_jsonb(r) from removed r;

  update public.alternate_days set last_day = p_from - 1
  where customer_id = p_customer_id and milk_type_id = any (p_milk_type_ids)
    and first_day < p_from and (last_day is null or last_day >= p_from);
$$;

create function public.admin_set_alternate_days(
  p_customer_id uuid, p_milk_type_ids uuid[], p_from date, p_to date default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_from is null or p_from > (now() at time zone 'Asia/Kolkata')::date + 366 then
    raise exception 'Choose the first delivery day';
  end if;
  if p_to < p_from then
    raise exception 'The last day must be on or after the first day';
  end if;
  if coalesce(cardinality(p_milk_type_ids), 0) = 0 then
    raise exception 'Choose at least one item';
  end if;
  perform 1 from public.customers where id = p_customer_id for no key update;
  if exists (
    select unnest(p_milk_type_ids)
    except
    select milk_type_id from public._customer_products_on(p_customer_id, p_from)
  ) then
    raise exception 'The customer does not take this item on the first day chosen';
  end if;

  perform public._end_alternate_days(p_customer_id, p_milk_type_ids, p_from);
  insert into public.alternate_days (customer_id, milk_type_id, first_day, last_day)
  select distinct p_customer_id, m, p_from, p_to from unnest(p_milk_type_ids) m;
  perform public._alternate_days_changed(p_customer_id, p_from);
end;
$$;

create function public.admin_stop_alternate_days(p_customer_id uuid, p_milk_type_id uuid, p_from date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_from is null then
    raise exception 'Choose the day';
  end if;
  perform 1 from public.customers where id = p_customer_id for no key update;
  perform public._end_alternate_days(p_customer_id, array[p_milk_type_id], p_from);
  perform public._alternate_days_changed(p_customer_id, p_from);
end;
$$;

revoke all on function
  public._is_off_day(uuid, uuid, date),
  public._alternate_days_changed(uuid, date),
  public._end_alternate_days(uuid, uuid[], date),
  public.admin_set_alternate_days(uuid, uuid[], date, date),
  public.admin_stop_alternate_days(uuid, uuid, date)
from public, anon, authenticated;
grant execute on function
  public.admin_set_alternate_days(uuid, uuid[], date, date),
  public.admin_stop_alternate_days(uuid, uuid, date)
to authenticated;
