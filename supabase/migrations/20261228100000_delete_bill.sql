-- Owner request: delete any bill (not just drafts) from the Payments and
-- Reports pages. The bill goes with its payments; items, adjustments and UPI
-- claims follow by on delete cascade, which frees its deliveries for a new
-- bill. One audit_logs row keeps a full copy (audit triggers skip deletes).
create function public.delete_bill(p_bill_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill public.monthly_bills;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select * into v_bill from public.monthly_bills where id = p_bill_id for update;
  if v_bill.id is null then
    raise exception 'Bill not found';
  end if;
  -- A later bill that carries this one's unpaid balance would be left
  -- charging for a bill that no longer exists.
  perform public._assert_balance_not_carried(p_bill_id);

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_data)
  values (
    auth.uid(), 'DELETE', 'monthly_bills', v_bill.id,
    to_jsonb(v_bill)
      || jsonb_build_object(
        'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.payments p where p.bill_id = p_bill_id),
        'adjustments', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.bill_adjustments a where a.bill_id = p_bill_id)
      )
  );

  delete from public.payments where bill_id = p_bill_id;
  delete from public.monthly_bills where id = p_bill_id;

  -- Other bills' paid status can depend on this one's payments.
  perform public._recompute_customer_bill_statuses(v_bill.customer_id);
end;
$$;

comment on function public.delete_bill is
  'Admin-only: permanently deletes a bill and its payments, keeping a copy in audit_logs.';

revoke all on function public.delete_bill(uuid) from public, anon;
grant execute on function public.delete_bill(uuid) to authenticated;
