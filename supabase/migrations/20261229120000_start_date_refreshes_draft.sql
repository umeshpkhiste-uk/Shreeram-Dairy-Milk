-- A corrected start date changes the customer's draft bills at once, not at the next
-- 9 AM. Generated bills are flagged instead (flag_bills_on_customer_change).
create function public.refresh_drafts_on_start_date()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._refresh_bill(b.id) from public.monthly_bills b
  where b.customer_id = new.id and b.status = 'draft';
  return null;
end;
$$;

revoke all on function public.refresh_drafts_on_start_date() from public, anon, authenticated;

create trigger refresh_drafts_on_start_date
  after update of delivery_start_date on public.customers
  for each row when (new.delivery_start_date is distinct from old.delivery_start_date)
  execute function public.refresh_drafts_on_start_date();
