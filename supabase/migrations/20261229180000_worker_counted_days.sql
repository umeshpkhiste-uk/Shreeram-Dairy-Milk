-- The worker app shows the same days as the admin: what counts as delivered without
-- a record (from 9 AM), for the worker's own customers. No amounts: workers never see
-- prices. One jsonb value, so a long route isn't cut at the API's 1000 rows.
create function public.worker_counted_days(p_from date, p_to date, p_customer_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_active_worker() then
    raise exception 'Only an active worker can see these days';
  end if;
  if p_to - p_from > 31 then
    raise exception 'Choose a month at most';
  end if;

  return coalesce((
    select jsonb_agg(x) from (
      select c.id as customer_id, ch.milk_type_id, ch.quantity_ml, array_agg(ch.day order by ch.day) as days
      from public.customers c
      cross join lateral public._charges_between(c.id, p_from, p_to) ch
      where c.assigned_worker_id = auth.uid()
        and c.status = 'active'
        and (p_customer_id is null or c.id = p_customer_id)
        and ch.delivery_id is null
      group by c.id, ch.milk_type_id, ch.quantity_ml
    ) x
  ), '[]');
end;
$$;

revoke all on function public.worker_counted_days(date, date, uuid) from public, anon;
grant execute on function public.worker_counted_days(date, date, uuid) to authenticated;
