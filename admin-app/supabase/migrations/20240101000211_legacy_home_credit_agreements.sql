-- Historical agreement details use the same private table as regular completion.
alter function public.legacy_sale(public.legacy_entries,date,timestamptz)
  rename to legacy_sale_without_agreement;
revoke all on function public.legacy_sale_without_agreement(public.legacy_entries,date,timestamptz)
  from public,anon,authenticated;

create function public.legacy_sale(e public.legacy_entries, cutoff date, finished timestamptz)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  d jsonb := e.details;
  account_no text := nullif(btrim(d->>'accountNo'),'');
  terms integer;
  monthly integer;
  deposit integer;
  sale public.orders%rowtype;
begin
  if d->>'method'='home_credit' and finished is not null then
    if account_no is null or length(account_no)>80 or account_no ~ '[[:cntrl:]]'
      or coalesce(d->>'termsMonths','') !~ '^[0-9]{1,3}$' then
      raise exception 'Enter valid Home Credit account and financing details.';
    end if;
    terms := (d->>'termsMonths')::integer;
    monthly := public.legacy_money(d->>'monthlyPayment');
    deposit := public.legacy_money(d->>'deposit');
    if terms not between 1 and 120 then
      raise exception 'Enter a Home Credit term between 1 and 120 months.';
    end if;
  end if;

  perform public.legacy_sale_without_agreement(e,cutoff,finished);

  if d->>'method'='home_credit' and finished is not null then
    select * into strict sale from public.orders where legacy_id=e.id;
    if deposit > sale.total_minor or (deposit < sale.total_minor and monthly=0) then
      raise exception 'Enter a valid Home Credit downpayment and monthly payment.';
    end if;
    insert into public.order_home_credit_details (
      order_id,home_credit_acc_no,downpayment_minor,terms_months,monthly_payment_minor,recorded_by
    ) values (sale.id,account_no,deposit,terms,monthly,auth.uid());
  end if;
end;
$$;
revoke all on function public.legacy_sale(public.legacy_entries,date,timestamptz)
  from public,anon,authenticated;

notify pgrst,'reload schema';
