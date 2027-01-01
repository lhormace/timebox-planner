-- Keeps the order of the records, and lets the owner replace everything in an
-- account with a file. Run once, after 0004_invite.sql. Existing data is kept.
begin;

-- Rows are numbered as they are added. An import numbers its own from 1, so
-- whatever is added later comes after them.
create sequence private.row_seq start with 1000000000;
grant usage on sequence private.row_seq to authenticated;

do $$
declare t text;
begin
  -- teams, members and projects already have sort_order.
  foreach t in array array['phases', 'milestones', 'tasks', 'task_assignees', 'placements', 'task_dependencies',
    'partners', 'sales_contracts', 'purchase_orders', 'monthly_reports', 'deliverables', 'submissions', 'test_cases',
    'test_results', 'defects', 'change_orders', 'expenses', 'baselines', 'task_history'] loop
    execute format('alter table public.%I add column seq bigint not null default nextval(''private.row_seq'')', t);
  end loop;
end $$;

-- As in 0003_import.sql, except that each row also gets its place in the file.
create or replace function private.import_account_data(p_account uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text;
  item jsonb;
  found boolean;
begin
  perform private.my_owned_account(p_account);
  -- Two imports at once must not both see an empty account.
  perform pg_advisory_xact_lock(hashtextextended(p_account::text, 0));
  foreach t in array array['teams','members','projects','tasks','partners'] loop
    execute format('select exists (select 1 from public.%I where account_id = $1)', t) into found using p_account;
    if found then raise exception 'not_empty'; end if;
  end loop;
  perform set_config('app.importing', 'on', true);

  update public.accounts set
    weekend_days = array(select jsonb_array_elements_text(p_data -> 'settings' -> 'weekend_days'))::smallint[],
    holidays = array(select jsonb_array_elements_text(p_data -> 'settings' -> 'holidays'))::date[],
    fiscal_year_start_month = (p_data -> 'settings' ->> 'fiscal_year_start_month')::smallint,
    reminder_days_before = array(select jsonb_array_elements_text(p_data -> 'settings' -> 'reminder_days_before'))::smallint[]
  where id = p_account;

  -- Parents before children. The account and the version are never taken from the data.
  foreach t in array array['teams', 'members', 'member_time_off', 'projects', 'phases', 'milestones', 'tasks', 'task_assignees', 'placements', 'task_dependencies', 'partners', 'sales_contracts', 'purchase_orders', 'monthly_reports', 'deliverables', 'submissions', 'test_cases', 'test_results', 'defects', 'change_orders', 'expenses', 'baselines', 'task_history'] loop
    execute format($q$insert into public.%I select (jsonb_populate_record(null::public.%I,
        (e - 'user_id') || jsonb_build_object('account_id', $1::uuid, 'version', 1, 'seq', n))).*
      from jsonb_array_elements(coalesce($2, '[]'::jsonb)) with ordinality as x (e, n)
      order by coalesce(e ->> 'side' = 'partner', false), n$q$, t, t)
      using p_account, p_data -> 'tables' -> t;
  end loop;

  for item in select * from jsonb_array_elements(coalesce(p_data -> 'rates', '[]')) loop
    if (item ->> 'value')::numeric not between 0 and 100000000 then raise exception 'invalid_value'; end if;
    insert into public.member_rates (member_id, account_id, rate_enc)
    values ((item ->> 'id')::uuid, p_account, private.encrypt_cost(item ->> 'id', item -> 'value'));
  end loop;
  for item in select * from jsonb_array_elements(coalesce(p_data -> 'budgets', '[]')) loop
    insert into public.project_budgets (project_id, account_id, budget_enc)
    values ((item ->> 'id')::uuid, p_account, private.encrypt_cost(item ->> 'id', item -> 'value'));
  end loop;
  for item in select * from jsonb_array_elements(coalesce(p_data -> 'amounts', '[]')) loop
    -- An amount may only belong to a row of this account.
    execute format('select exists (select 1 from public.%I where account_id = $1 and %I = $2)',
      case item ->> 'kind' when 'sales' then 'sales_contracts' when 'purchase' then 'purchase_orders'
        when 'settlement' then 'purchase_orders' when 'monthly' then 'monthly_reports'
        when 'change' then 'change_orders' when 'expense' then 'expenses' when 'baseline' then 'baselines' end,
      case when item ->> 'kind' = 'sales' then 'project_id' else 'id' end)
      into found using p_account, (item ->> 'id')::uuid;
    if not found then raise exception 'invalid_value'; end if;
    insert into public.secure_amounts (account_id, kind, ref_id, amount_enc)
    values (p_account, item ->> 'kind', (item ->> 'id')::uuid,
      private.encrypt_cost((item ->> 'kind') || ':' || (item ->> 'id'), item -> 'value'));
  end loop;
  perform set_config('app.importing', 'off', true);
end $$;

-- Both steps happen or neither does.
create function private.replace_account_data(p_account uuid, p_name text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.clear_account_data(p_account, p_name);
  perform private.import_account_data(p_account, p_data);
end $$;
create function public.replace_account_data(p_account uuid, p_name text, p_data jsonb) returns void
language sql security invoker set search_path = '' as $$ select private.replace_account_data(p_account, p_name, p_data) $$;

revoke all on function private.replace_account_data, public.replace_account_data from public, anon, authenticated;
grant execute on function private.replace_account_data, public.replace_account_data to authenticated;

commit;
