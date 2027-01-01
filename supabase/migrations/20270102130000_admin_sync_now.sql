-- "Sync now" on the admin Dashboard: what the 9 AM job does, at once, and a signal
-- that open worker apps look for every minute.
alter table public.business_settings add column worker_sync_requested_at timestamptz;

create function public.admin_sync_now()
returns integer
language plpgsql
security definer
set search_path = public
-- Counting a full month took up to 7 s; a signed-in request is stopped at 8 s otherwise.
set statement_timeout = '60s'
as $$
declare
  v_bills integer;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can sync';
  end if;
  perform public._apply_products(null);
  v_bills := public._count_daily_bills();
  update public.business_settings set worker_sync_requested_at = now() where id;
  return v_bills;
end;
$$;

revoke all on function public.admin_sync_now() from public, anon;
grant execute on function public.admin_sync_now() to authenticated;
