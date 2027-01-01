-- Owner request: real billing starts with the January 2027 bill. Every earlier bill
-- (samples, generated bills and open drafts) goes, with its payments, as in
-- delete_bill. Customers, deliveries, rates and orders are not touched.
-- audit_logs keeps a full copy of each bill.
insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_data)
select null, 'DELETE', 'monthly_bills', b.id,
  to_jsonb(b) || jsonb_build_object(
    'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.payments p where p.bill_id = b.id),
    'adjustments', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.bill_adjustments a where a.bill_id = b.id),
    'claims', (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from public.payment_claims k where k.bill_id = b.id),
    'items', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.bill_items i where i.bill_id = b.id)
  )
from public.monthly_bills b
where b.billing_month < '2027-01-01';

delete from public.payments p using public.monthly_bills b
where b.id = p.bill_id and b.billing_month < '2027-01-01';

delete from public.monthly_bills where billing_month < '2027-01-01';

-- January drafts again, now without a balance from the deleted bills.
select public._count_daily_bills();
