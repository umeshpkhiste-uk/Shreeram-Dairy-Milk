-- A price changed in Settings is also what daily customers without their own rate pay,
-- from the day it is changed; earlier days keep the price they had (_row_on).
create function public.copy_product_price_to_milk_type()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.milk_types set default_price_paise = new.price_paise
  where id = new.milk_type_id and default_price_paise <> new.price_paise;
  return null;
end;
$$;

create trigger products_copy_price
  after update of price_paise on public.products
  for each row when (new.price_paise is distinct from old.price_paise)
  execute function public.copy_product_price_to_milk_type();

-- Running totals follow a changed price at once, not at the next 9 AM. Only today's line
-- is priced again: earlier days keep their price, and counting every bill again would
-- take longer than a save may. A recorded delivery keeps the price it was recorded with.
create function public.refresh_drafts_on_standard_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill record;
begin
  for v_bill in
    with changed as (
      update public.bill_items i
      set price_paise = new.default_price_paise,
          amount_paise = round(i.quantity_ml * new.default_price_paise / 1000.0)
      from public.monthly_bills b
      where b.id = i.bill_id and b.status = 'draft'
        and i.milk_type_id = new.id
        and i.delivery_date = (now() at time zone 'Asia/Kolkata')::date
        and i.delivery_id is null
        and not exists (
          select 1 from public.customer_milk_rates r
          where r.customer_id = b.customer_id and r.milk_type_id = new.id
            and r.effective_from <= i.delivery_date
            and (r.effective_to is null or r.effective_to > i.delivery_date)
        )
      returning b.id, b.customer_id
    )
    select * from changed
  loop
    perform public._recompute_bill_financials(v_bill.id);
    perform public._recompute_customer_bill_statuses(v_bill.customer_id);
  end loop;
  return null;
end;
$$;

create trigger refresh_drafts_on_standard_price
  after update of default_price_paise on public.milk_types
  for each row when (new.default_price_paise is distinct from old.default_price_paise)
  execute function public.refresh_drafts_on_standard_price();

-- The same for a customer's own rate. Generated bills are flagged by set_customer_rate.
create function public.refresh_drafts_on_customer_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._refresh_bill(b.id) from public.monthly_bills b
  where b.customer_id = new.customer_id and b.status = 'draft'
  order by b.billing_month desc
  limit 1;
  return null;
end;
$$;

create trigger refresh_drafts_on_customer_rate
  after insert on public.customer_milk_rates
  for each row execute function public.refresh_drafts_on_customer_rate();

revoke all on function public.copy_product_price_to_milk_type(),
  public.refresh_drafts_on_standard_price(), public.refresh_drafts_on_customer_rate()
  from public, anon, authenticated;

-- Prices changed in Settings before this, from today.
update public.milk_types m set default_price_paise = p.price_paise
from public.products p
where p.milk_type_id = m.id and p.price_paise <> m.default_price_paise;
