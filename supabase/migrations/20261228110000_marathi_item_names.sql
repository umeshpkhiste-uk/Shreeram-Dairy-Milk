-- Owner request: each order item has a Marathi name, shown as "Cow Milk (गाईचे दूध)"
-- on the admin pages and the customer's bill. Copied to the linked daily product
-- type the same way the name is.

alter table public.products add column name_mr text;
alter table public.milk_types add column name_mr text;

create or replace function public.link_product_to_milk_type()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.milk_type_id is not null then
    if new.name is distinct from old.name or new.name_mr is distinct from old.name_mr then
      update public.milk_types set name = new.name, name_mr = new.name_mr, updated_at = now()
      where id = new.milk_type_id;
    end if;
    return new;
  end if;

  select m.id into new.milk_type_id
  from public.milk_types m
  where m.name = new.name
    and not exists (select 1 from public.products p where p.milk_type_id = m.id);
  if new.milk_type_id is null then
    insert into public.milk_types (name, name_mr, unit, default_price_paise)
    values (new.name, new.name_mr, new.unit, new.price_paise)
    returning id into new.milk_type_id;
  elsif new.name_mr is not null then
    update public.milk_types set name_mr = new.name_mr, updated_at = now()
    where id = new.milk_type_id;
  end if;
  return new;
end;
$$;

drop trigger products_link_milk_type on public.products;
create trigger products_link_milk_type
  before insert or update of name, name_mr on public.products
  for each row execute function public.link_product_to_milk_type();

-- Existing items.
update public.products p set name_mr = v.mr
from (values
  ('Aamrakhand', 'आम्रखंड'), ('Basundi', 'बासुंदी'), ('Buffalo Ghee', 'म्हशीचे तूप'),
  ('Buffalo Milk', 'म्हशीचे दूध'), ('Cow Ghee', 'गाईचे तूप'), ('Cow Milk', 'गाईचे दूध'),
  ('Curd', 'दही'), ('Dahi', 'दही'), ('Paneer', 'पनीर'), ('Shrikhand', 'श्रीखंड'), ('Taak', 'ताक')
) as v(name, mr)
where p.name = v.name;
-- Daily types with no order item of their own.
update public.milk_types m set name_mr = v.mr
from (values
  ('Aamrakhand', 'आम्रखंड'), ('Basundi', 'बासुंदी'), ('Buffalo Ghee', 'म्हशीचे तूप'),
  ('Buffalo Milk', 'म्हशीचे दूध'), ('Cow Ghee', 'गाईचे तूप'), ('Cow Milk', 'गाईचे दूध'),
  ('Curd', 'दही'), ('Paneer', 'पनीर'), ('Shrikhand', 'श्रीखंड'), ('Taak', 'ताक')
) as v(name, mr)
where m.name = v.name and m.name_mr is null;

create or replace function public.get_bill_document(p_bill_id uuid)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  with bill as (
    select b.*, least(
      (b.billing_month + interval '1 month')::date - 1,
      greatest(
        (coalesce(b.finalized_at, now()) at time zone 'Asia/Kolkata')::date,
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
$$;
