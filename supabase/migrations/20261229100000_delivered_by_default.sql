-- Every day counts as delivered from 9 AM (India time), unless the admin marked it
-- "not to deliver" or a worker recorded something else. Nothing is written for
-- such a day: bills and screens work it out, so no day can be lost. A daily job
-- brings every customer's draft bill of the month up to date.

-- The last day that counts as delivered without a record, at a moment. Same rule
-- as deliveredThrough in packages/shared.
create function public._delivered_through(p_at timestamptz default now())
returns date
language sql
stable
set search_path = public
as $$
  select ((p_at at time zone 'Asia/Kolkata') - interval '9 hours')::date;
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
    -- the customer stands in for one unrecorded product.
    where u.rn > (
      select count(*) from recorded r
      where r.delivery_date = u.day and not exists (
        select 1 from expected e where e.day = u.day and e.milk_type_id = r.milk_type_id
      )
    )
  )
  select delivery_id, day, milk_type_id, quantity_ml, price_paise,
    round((price_paise::numeric * quantity_ml::numeric) / 1000)::bigint
  from charges;
$function$;

create or replace function public._charges(p_customer_id uuid, p_month date)
returns table (
  delivery_id uuid, day date, milk_type_id uuid, quantity_ml integer, price_paise bigint, amount_paise bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select * from public._charges_between(p_customer_id, p_month, (p_month + interval '1 month')::date - 1);
$$;

-- For the admin's screens: what counts as delivered, recorded or not, exactly as billed.
create function public.delivered_products(p_from date, p_to date, p_customer_id uuid default null)
returns table (
  customer_id uuid, delivery_date date, milk_type_id uuid, quantity_ml integer,
  amount_paise bigint, delivery_id uuid
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  return query
  select c.id, ch.day, ch.milk_type_id, ch.quantity_ml, ch.amount_paise, ch.delivery_id
  from public.customers c
  cross join lateral public._charges_between(c.id, p_from, p_to) ch
  where p_customer_id is null or c.id = p_customer_id;
end;
$$;

CREATE OR REPLACE FUNCTION public.get_bill_document(p_bill_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with bill as (
    select b.*, least(
      (b.billing_month + interval '1 month')::date - 1,
      greatest(
        public._delivered_through(coalesce(b.finalized_at, now())),
        -- Days added when a later bill was generated.
        (select max(i.delivery_date) from public.bill_items i where i.bill_id = b.id)
      )
    ) as billed_through
    from public.monthly_bills b
    where b.id = p_bill_id
      and (b.status not in ('draft', 'voided') or public.is_admin())
  )
  select jsonb_build_object(
    'business', (
      select jsonb_build_object(
        'businessName', s.business_name, 'contactPhone', s.contact_phone,
        'contactEmail', s.contact_email, 'address', s.address, 'upiId', s.upi_id
      ) from public.business_settings s
    ),
    'customer', jsonb_build_object(
      'fullName', c.full_name, 'address', c.address,
      'mobileNumber', c.mobile_number, 'accountReference', c.account_reference
    ),
    'bill', jsonb_build_object(
      'billNumber', bill.bill_number,
      'billingMonth', bill.billing_month,
      'billedThrough', bill.billed_through,
      'status', bill.status,
      'previousOutstandingBalancePaise', bill.previous_outstanding_balance_paise,
      'subtotalPaise', bill.subtotal_paise,
      'adjustmentsTotalPaise', bill.adjustments_total_paise,
      'totalPayablePaise', bill.total_payable_paise
    ),
    'noDeliveryDays', (
      select count(distinct d.delivery_date) from public.deliveries d
      where d.customer_id = bill.customer_id
        and d.delivery_date between bill.billing_month and bill.billed_through
        and d.status = 'skipped'
        and not exists (
          select 1 from public.bill_items i
          where i.bill_id = bill.id and i.delivery_date = d.delivery_date
        )
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'deliveryDate', i.delivery_date, 'milkTypeName', m.name || coalesce(' (' || nullif(trim(m.name_mr), '') || ')', ''), 'unit', m.unit,
        'quantityMl', i.quantity_ml, 'pricePaise', i.price_paise, 'amountPaise', i.amount_paise
      ) order by i.delivery_date, m.name)
      from public.bill_items i join public.milk_types m on m.id = i.milk_type_id
      where i.bill_id = bill.id
    ), '[]'),
    'adjustments', coalesce((
      select jsonb_agg(jsonb_build_object('reason', a.reason, 'amountPaise', a.amount_paise)
        order by a.created_at)
      from public.bill_adjustments a where a.bill_id = bill.id
    ), '[]'),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'paymentDate', p.payment_date, 'amountPaise', p.amount_paise, 'method', p.method,
        'transactionReference', p.transaction_reference
      ) order by p.payment_date)
      from public.payments p where p.bill_id = bill.id and p.voided_at is null
    ), '[]'),
    -- The newest generated bill after this one; it carries this one's balance.
    'includedIn', (
      select l.bill_number from public.monthly_bills l
      where bill.status <> 'paid'
        and l.customer_id = bill.customer_id
        and l.billing_month > bill.billing_month
        and l.status not in ('draft', 'voided')
      order by l.billing_month desc
      limit 1
    ),
    'paymentLinkExpiresAt', greatest(bill.sent_at, bill.finalized_at) + interval '1 day',
    'pendingClaims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'amountPaise', pc.amount_paise, 'transactionReference', pc.transaction_reference
      ) order by pc.created_at)
      from public.payment_claims pc where pc.bill_id = bill.id and pc.status = 'pending'
    ), '[]')
  )
  from bill join public.customers c on c.id = bill.customer_id;
$function$;

CREATE OR REPLACE FUNCTION public.flag_changed_bill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_day public.deliveries := case when tg_op = 'DELETE' then old else new end;
begin
  update public.monthly_bills b
  set flagged_for_review = true,
      flagged_reason = coalesce(b.flagged_reason || '; ', '')
        || 'Delivery record for ' || v_day.delivery_date || ' changed after this bill was generated'
  where b.customer_id = v_day.customer_id
    and b.billing_month = date_trunc('month', v_day.delivery_date)::date
    and b.status in ('finalized', 'partially_paid', 'paid')
    and (
      v_day.delivery_date <= public._delivered_through(b.finalized_at)
      or exists (
        select 1 from public.bill_items i
        where i.bill_id = b.id and i.delivery_date = v_day.delivery_date
      )
    )
    and (
      select jsonb_object_agg(i.milk_type_id, array[i.quantity_ml, i.price_paise])
      from public.bill_items i
      where i.bill_id = b.id and i.delivery_date = v_day.delivery_date and i.quantity_ml > 0
    ) is distinct from (
      select jsonb_object_agg(c.milk_type_id, array[c.quantity_ml, c.price_paise])
      from public._charges(b.customer_id, b.billing_month) c
      where c.day = v_day.delivery_date and c.quantity_ml > 0
    );
  return null;
end;
$function$;

drop trigger flag_changed_bill on public.deliveries;
create trigger flag_changed_bill
  after insert or delete or update of status, delivered_quantity_ml on public.deliveries
  for each row execute function public.flag_changed_bill();

-- A customer nobody delivers to yet can say "not to deliver" too.
alter table public.deliveries alter column worker_id drop not null;

-- The worker who takes a customer over must see the days not to deliver.
create function public.move_skipped_days_to_worker()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.deliveries set worker_id = new.assigned_worker_id
  where customer_id = new.id
    and status = 'skipped'
    and delivery_date >= (now() at time zone 'Asia/Kolkata')::date;
  return null;
end;
$$;

create trigger move_skipped_days_to_worker
  after update of assigned_worker_id on public.customers
  for each row when (new.assigned_worker_id is distinct from old.assigned_worker_id)
  execute function public.move_skipped_days_to_worker();

-- A draft follows a day marked or unmarked at once; a generated bill is flagged instead.
create function public._refresh_draft_on(p_customer_id uuid, p_date date)
returns void
language sql
security definer
set search_path = public
as $$
  select public._refresh_bill(b.id) from public.monthly_bills b
  where b.customer_id = p_customer_id
    and b.billing_month = date_trunc('month', p_date)::date
    and b.status = 'draft'
    and p_date <= public._delivered_through();
$$;

CREATE OR REPLACE FUNCTION public.admin_mark_delivery_skipped(p_customer_id uuid, p_delivery_date date, p_reason text)
 RETURNS deliveries
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_admin_id uuid := auth.uid();
  v_customer public.customers;
  v_delivery public.deliveries;
begin
  if v_admin_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_admin() then
    raise exception 'Only an admin can mark a delivery skipped';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to mark a delivery skipped';
  end if;

  select * into v_customer from public.customers where id = p_customer_id;
  if v_customer.id is null then
    raise exception 'Customer % not found', p_customer_id;
  end if;

  if exists (
    select 1 from public.deliveries
    where customer_id = p_customer_id and delivery_date = p_delivery_date
      and status in ('completed', 'partial')
  ) then
    raise exception 'This day already has a recorded delivery and cannot be marked skipped';
  end if;

  update public.deliveries set
    status = 'skipped',
    delivered_quantity_ml = 0,
    reason = p_reason,
    version = version + 1
  where customer_id = p_customer_id and delivery_date = p_delivery_date;

  insert into public.deliveries (
    id, customer_id, worker_id, milk_type_id, delivery_date,
    scheduled_quantity_ml, delivered_quantity_ml, status, reason,
    price_paise_snapshot, device_recorded_at, version, created_by
  )
  select
    gen_random_uuid(), p_customer_id, v_customer.assigned_worker_id, p.milk_type_id,
    p_delivery_date, p.quantity_ml, 0, 'skipped', p_reason,
    public.resolve_milk_price_paise(p_customer_id, p.milk_type_id, p_delivery_date),
    now(), 1, v_admin_id
  from public._customer_products_on(p_customer_id, p_delivery_date) p
  on conflict (customer_id, delivery_date, milk_type_id) do nothing;

  perform public._refresh_draft_on(p_customer_id, p_delivery_date);

  select * into v_delivery from public.deliveries
  where customer_id = p_customer_id and delivery_date = p_delivery_date
  order by milk_type_id = v_customer.milk_type_id desc
  limit 1;

  return v_delivery;
end;
$function$;

-- Undoes "not to deliver": the days are delivered as usual again. Returns how many days.
create function public.admin_unmark_delivery_skipped(p_customer_id uuid, p_from date, p_to date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days date[];
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  with removed as (
    delete from public.deliveries
    where customer_id = p_customer_id
      and delivery_date between p_from and p_to
      and status = 'skipped'
    returning *
  ), logged as (
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_data)
    select auth.uid(), 'DELETE', 'deliveries', r.id, to_jsonb(r) from removed r
  )
  select array_agg(distinct delivery_date) into v_days from removed;

  -- One refresh covers the month.
  perform public._refresh_draft_on(p_customer_id, min(d))
  from unnest(v_days) d group by date_trunc('month', d);
  return coalesce(cardinality(v_days), 0);
end;
$$;

-- The daily job: a draft for every customer with something to charge this month,
-- and every draft brought up to date. Generated bills are left as they were sent.
-- One customer's error must not stop the others. Returns how many are up to date.
create function public._count_daily_bills()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', public._delivered_through())::date;
  v_row record;
  v_bill uuid;
  v_done integer := 0;
begin
  for v_row in
    select c.id as customer_id, b.id as bill_id
    from public.customers c
    left join public.monthly_bills b
      on b.customer_id = c.id and b.billing_month = v_month and b.status <> 'voided'
    where b.status = 'draft'
      or (b.id is null and exists (
        select 1 from public._charges(c.id, v_month) ch where ch.amount_paise > 0
      ))
    order by c.full_name, c.id
  loop
    begin
      v_bill := v_row.bill_id;
      if v_bill is null then
        insert into public.monthly_bills (customer_id, billing_month)
        values (v_row.customer_id, v_month)
        returning id into v_bill;
      end if;
      perform public._refresh_bill(v_bill);
      v_done := v_done + 1;
    exception when others then
      raise warning 'Daily bill for customer % failed: %', v_row.customer_id, sqlerrm;
    end;
  end loop;
  return v_done;
end;
$$;

revoke all on function
  public._delivered_through(timestamptz),
  public._charges_between(uuid, date, date),
  public._refresh_draft_on(uuid, date),
  public._count_daily_bills(),
  public.move_skipped_days_to_worker(),
  public.delivered_products(date, date, uuid),
  public.admin_unmark_delivery_skipped(uuid, date, date)
from public, anon, authenticated;
grant execute on function
  public.delivered_products(date, date, uuid),
  public.admin_unmark_delivery_skipped(uuid, date, date)
to authenticated;

-- 9:00 AM in India is 3:30 UTC.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('count-daily-bills', '30 3 * * *', 'select public._count_daily_bills()');
