-- When each worker's phone last finished a sync, and which "Sync now" of the admin it had
-- then. Its own table: every update of `workers` is written to the audit log.
create table public.worker_syncs (
  worker_id uuid primary key references public.profiles (id) on delete cascade,
  synced_at timestamptz not null,
  sync_request timestamptz
);

alter table public.worker_syncs enable row level security;
revoke all on public.worker_syncs from anon, authenticated;
grant select on public.worker_syncs to authenticated;
create policy worker_syncs_admin_select on public.worker_syncs
  for select to authenticated using (public.is_admin());

create function public.report_worker_sync(p_request timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_active_worker() then
    raise exception 'Only an active worker can report a sync';
  end if;
  insert into public.worker_syncs (worker_id, synced_at, sync_request)
  values (auth.uid(), now(), p_request)
  on conflict (worker_id) do update
  set synced_at = excluded.synced_at, sync_request = excluded.sync_request;
end;
$$;

revoke all on function public.report_worker_sync(timestamptz) from public, anon;
grant execute on function public.report_worker_sync(timestamptz) to authenticated;
