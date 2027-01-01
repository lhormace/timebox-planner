-- Lets the app save a frozen plan. Run once, after 0001_init.sql.
begin;

grant insert on public.baselines to authenticated;
create policy baselines_insert on public.baselines for insert to authenticated
  with check (account_id in (select private.my_accounts('{owner,editor}')));

-- The planned cost is written once with its plan and never changed.
create function private.set_baseline_cost(p_baseline uuid, p_value bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_account uuid;
begin
  select account_id into v_account from public.baselines where id = p_baseline;
  if v_account is null or v_account not in (select private.my_cost_accounts('{owner,editor}')) then
    raise exception 'forbidden';
  end if;
  insert into public.secure_amounts (account_id, kind, ref_id, amount_enc)
  values (v_account, 'baseline', p_baseline, private.encrypt_cost('baseline:' || p_baseline, to_jsonb(p_value)));
end $$;

create function public.set_baseline_cost(p_baseline uuid, p_value bigint) returns void
language sql security invoker set search_path = '' as $$ select private.set_baseline_cost(p_baseline, p_value) $$;

revoke all on function private.set_baseline_cost, public.set_baseline_cost from public, anon, authenticated;
grant execute on function private.set_baseline_cost, public.set_baseline_cost to authenticated;

commit;
