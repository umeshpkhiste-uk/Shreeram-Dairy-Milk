-- Every order item (products) is also a daily product type (milk_types), so the
-- customer form offers it. Only adding and renaming are copied: the price is
-- copied once when the type is created, so a one-time sale price never changes a
-- daily customer's rate, and turning an item off for orders never stops daily deliveries.

alter table public.products
  add column milk_type_id uuid unique references public.milk_types (id);

create function public.link_product_to_milk_type()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.milk_type_id is not null then
    if new.name is distinct from old.name then
      update public.milk_types set name = new.name, updated_at = now()
      where id = new.milk_type_id;
    end if;
    return new;
  end if;

  select m.id into new.milk_type_id
  from public.milk_types m
  where m.name = new.name
    and not exists (select 1 from public.products p where p.milk_type_id = m.id);
  if new.milk_type_id is null then
    insert into public.milk_types (name, unit, default_price_paise)
    values (new.name, new.unit, new.price_paise)
    returning id into new.milk_type_id;
  end if;
  return new;
end;
$$;

create trigger products_link_milk_type
  before insert or update of name on public.products
  for each row execute function public.link_product_to_milk_type();

-- Existing items: Dahi is the same product as Curd; the rest match by name or are added.
update public.products set milk_type_id = (select id from public.milk_types where name = 'Curd')
where name = 'Dahi';
update public.products set name = name where milk_type_id is null;
