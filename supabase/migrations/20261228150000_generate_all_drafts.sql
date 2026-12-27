-- "Generate all drafts" on the Billing page: every draft of the month becomes a
-- generated bill, as if each one was generated on its own page. All of them or,
-- on an error, none. Returns how many.
create function public.generate_all_drafts(p_month date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill uuid;
  v_generated integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  for v_bill in
    select id from public.monthly_bills
    where billing_month = date_trunc('month', p_month)::date and status = 'draft'
    order by bill_number
  loop
    perform public.generate_bill(v_bill);
    v_generated := v_generated + 1;
  end loop;
  return v_generated;
end;
$$;

revoke all on function public.generate_all_drafts(date) from public, anon;
grant execute on function public.generate_all_drafts(date) to authenticated;
