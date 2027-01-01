-- Brings data from a browser or a file into an empty account, and empties an
-- account. Run once, after 0002_baselines.sql.
begin;

-- While importing, records are stored as they were: no history is written and
-- the rules for entering them one by one don't apply. Only the functions below
-- can set this; the API offers no way to.
create or replace function private.protect_ordered() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if current_setting('app.importing', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.accounts where id = old.account_id) then
      return old;
    end if;
    if tg_table_name = 'purchase_orders' then
      v_status := old.status;
    elsif tg_table_name = 'deliverables' then
      select status into v_status from public.purchase_orders where id = old.purchase_order_id;
    elsif tg_table_name = 'change_orders' then
      if old.status = 'agreed' then raise exception 'agreed_change'; end if;
    end if;
    if v_status is distinct from null and v_status <> 'draft' then
      raise exception 'ordered';
    end if;
    return old;
  end if;

  if tg_table_name = 'purchase_orders' then
    if tg_op = 'INSERT' and new.status <> 'draft' then
      raise exception 'order_starts_as_draft';
    end if;
    if tg_op = 'UPDATE' then
      if old.status <> 'draft' and (new.due_date <> old.due_date or new.status = 'draft') then
        raise exception 'ordered';
      end if;
      if old.status = 'draft' and new.status = 'ordered' and not exists (
        select 1 from public.secure_amounts where kind = 'purchase' and ref_id = new.id
      ) then
        raise exception 'amount_missing';
      end if;
    end if;
  elsif tg_table_name = 'change_orders' then
    if tg_op = 'INSERT' and new.status = 'agreed' then
      raise exception 'change_starts_unagreed';
    end if;
    if tg_op = 'UPDATE' then
      if old.status = 'agreed' then raise exception 'agreed_change'; end if;
      if new.status = 'agreed' and not exists (
        select 1 from public.secure_amounts where kind = 'change' and ref_id = new.id
      ) then
        raise exception 'amount_missing';
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function private.record_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_progress smallint := case when new.work_status = 'done' then 100 else new.progress_pct end;
begin
  if current_setting('app.importing', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE'
    and v_progress is not distinct from (case when old.work_status = 'done' then 100 else old.progress_pct end)
    and new.estimated_hours = old.estimated_hours and new.deadline = old.deadline
    and (new.work_status = 'done') = (old.work_status = 'done') then
    return new;
  end if;
  insert into public.task_history (account_id, task_id, date, progress_pct, done, estimated_hours, deadline)
  values (new.account_id, new.id, (now() at time zone 'Asia/Tokyo')::date, v_progress,
    new.work_status = 'done', new.estimated_hours, new.deadline)
  on conflict (task_id, date) do update set progress_pct = excluded.progress_pct, done = excluded.done,
    estimated_hours = excluded.estimated_hours, deadline = excluded.deadline;
  return new;
end $$;

create or replace function private.check_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.importing', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' and new.round > 1 and not exists (
    select 1 from public.submissions
    where deliverable_id = new.deliverable_id and round = new.round - 1 and result = 'rejected'
  ) then
    raise exception 'previous_round';
  end if;
  if new.result = 'passed' and (
    exists (select 1 from public.defects where deliverable_id = new.deliverable_id
      and severity = 'critical' and status in ('open', 'fixed'))
    -- Every test item needs a pass in this round.
    or exists (select 1 from public.test_cases c where c.deliverable_id = new.deliverable_id
      and not exists (select 1 from public.test_results r
        where r.submission_id = new.id and r.test_case_id = c.id and r.result = 'pass'))
  ) then
    raise exception 'cannot_pass';
  end if;
  return new;
end $$;

create or replace function private.check_deliverable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.importing', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if not exists (
    select 1 from public.tasks t join public.purchase_orders o on o.project_id = t.project_id
    where t.id = new.task_id and o.id = new.purchase_order_id and t.kind = 'partner'
  ) then
    raise exception 'deliverable_task';
  end if;
  if new.accepted_on is not null and (
    select result from public.submissions where deliverable_id = new.id order by round desc limit 1
  ) is distinct from 'passed' then
    raise exception 'not_passed';
  end if;
  return new;
end $$;

create or replace function private.broadcast_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_key jsonb := '{}';
  v_name text;
begin
  if current_setting('app.importing', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  foreach v_name in array tg_argv loop
    v_key := v_key || jsonb_build_object(v_name, v_row -> v_name);
  end loop;
  perform realtime.send(jsonb_build_object('table', tg_table_name, 'op', tg_op, 'key', v_key),
    'change', 'account:' || coalesce(v_row ->> 'account_id', v_row ->> 'id'), true);
  return null;
end $$;

create function private.my_owned_account(p_account uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_account is null or p_account not in (select private.my_accounts('{owner}')) then
    raise exception 'forbidden';
  end if;
end $$;

create function private.import_account_data(p_account uuid, p_data jsonb) returns void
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
        (e - 'user_id') || jsonb_build_object('account_id', $1::uuid, 'version', 1))).*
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

-- Removes all the business data. The account, its people and settings stay.
create function private.clear_account_data(p_account uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  perform private.my_owned_account(p_account);
  -- The name has to be typed, so this can't happen by a stray click.
  if not exists (select 1 from public.accounts where id = p_account and name = p_name) then
    raise exception 'name_mismatch';
  end if;
  perform set_config('app.importing', 'on', true);
  foreach t in array array['baselines', 'expenses', 'change_orders', 'defects', 'test_results', 'test_cases', 'submissions', 'deliverables', 'monthly_reports', 'purchase_orders', 'sales_contracts', 'partners', 'task_dependencies', 'placements', 'task_assignees', 'tasks', 'milestones', 'phases', 'projects', 'member_time_off', 'members', 'teams'] loop
    execute format('delete from public.%I where account_id = $1', t) using p_account;
  end loop;
  perform set_config('app.importing', 'off', true);
end $$;

create function public.import_account_data(p_account uuid, p_data jsonb) returns void
language sql security invoker set search_path = '' as $$ select private.import_account_data(p_account, p_data) $$;
create function public.clear_account_data(p_account uuid, p_name text) returns void
language sql security invoker set search_path = '' as $$ select private.clear_account_data(p_account, p_name) $$;

revoke all on function private.my_owned_account, private.import_account_data, private.clear_account_data,
  public.import_account_data, public.clear_account_data from public, anon, authenticated;
grant execute on function private.import_account_data, private.clear_account_data,
  public.import_account_data, public.clear_account_data to authenticated;

commit;
