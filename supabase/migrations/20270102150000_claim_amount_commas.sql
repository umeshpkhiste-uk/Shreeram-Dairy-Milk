-- The amount in the message has Indian commas, as everywhere else. Nothing else changes.
create or replace function public.submit_payment_claim(
  p_bill_id uuid,
  p_amount_paise bigint,
  p_transaction_reference text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill public.monthly_bills;
  v_remaining bigint;
begin
  -- Locked so two claims sent at once can't both use the same remaining amount.
  select * into v_bill from public.monthly_bills
  where id = p_bill_id and status in ('finalized', 'partially_paid')
  for update;
  if v_bill.id is null then
    raise exception 'This bill has nothing to pay';
  end if;
  if p_transaction_reference !~ '^[0-9]{12}$' then
    raise exception 'Enter the 12-digit UPI transaction number';
  end if;
  if exists (
    select 1 from public.payment_claims
    where transaction_reference = p_transaction_reference and status <> 'dismissed'
  ) or exists (
    select 1 from public.payments
    where transaction_reference = p_transaction_reference and voided_at is null
  ) then
    raise exception 'We already have this transaction number';
  end if;
  -- Limits what a stranger with the link can send.
  if (select count(*) from public.payment_claims
      where bill_id = p_bill_id and status = 'pending') >= 5 then
    raise exception 'We already have your payment details and will check them soon';
  end if;

  v_remaining := v_bill.total_payable_paise
    - coalesce((select sum(amount_paise) from public.payments
                where bill_id = p_bill_id and voided_at is null), 0)
    - coalesce((select sum(amount_paise) from public.payment_claims
                where bill_id = p_bill_id and status = 'pending'), 0);
  if v_remaining <= 0 then
    raise exception 'We already have your payment details and will check them soon';
  end if;
  if p_amount_paise < 1 or p_amount_paise > v_remaining then
    raise exception 'Enter an amount up to ₹%', to_char(v_remaining / 100.0, 'FM99,99,99,99,990.00');
  end if;

  insert into public.payment_claims (bill_id, amount_paise, transaction_reference)
  values (p_bill_id, p_amount_paise, p_transaction_reference);
end;
$$;
