-- Anyone can reach the sign-up address with the public key, and the role came from
-- what they sent. A new account was inactive either way; now it can't be an admin
-- waiting to be switched on. The worker screen creates workers, so nothing changes there.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role, is_active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email, 'Unnamed user'),
    new.raw_user_meta_data ->> 'phone',
    'worker',
    false
  );
  return new;
end;
$$;

-- These refuse anyone but an admin; signed-out visitors need not reach them at all.
revoke execute on function
  public.create_order(uuid, uuid, date, text, jsonb, text),
  public.update_order_items(uuid, jsonb)
from public, anon;
grant execute on function
  public.create_order(uuid, uuid, date, text, jsonb, text),
  public.update_order_items(uuid, jsonb)
to authenticated;
