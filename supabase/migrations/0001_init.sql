-- timebox-planner, stage 4: tables, access control and encryption.
-- Run once, from top to bottom, in the SQL Editor of an empty project.
-- Some references are deferred to the commit, so that deleting a whole account
-- can remove both sides in any order.
begin;

create extension if not exists pgcrypto with schema extensions;

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.account_role as enum ('owner', 'editor', 'viewer');
create type public.work_status as enum ('todo', 'doing', 'review', 'done', 'on_hold');
create type public.task_priority as enum ('high', 'medium', 'low');

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 100),
  email_reminder boolean not null default true
);

create table public.accounts (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 100),
  weekend_days smallint[] not null default '{0,6}',
  holidays date[] not null default '{}',
  fiscal_year_start_month smallint not null default 4 check (fiscal_year_start_month between 1 and 12),
  reminder_days_before smallint[] not null default '{3,0}',
  version integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.account_users (
  account_id uuid not null references public.accounts on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.account_role not null,
  can_view_cost boolean not null default false,
  primary key (account_id, user_id)
);
create index on public.account_users (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts on delete cascade,
  email text not null check (email = lower(email)),
  role public.account_role not null,
  can_view_cost boolean not null default false,
  invited_by uuid references auth.users on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index on public.invitations (account_id, email) where accepted_at is null;

create table public.teams (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  name text not null,
  color text not null,
  sort_order integer not null default 0,
  version integer not null default 1,
  unique (account_id, id)
);

create table public.members (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  user_id uuid,
  team_id uuid,
  last_name text not null,
  first_name text not null,
  company text,
  department text,
  title text,
  color text not null,
  sort_order integer not null default 0,
  archived_at date,
  daily_hours numeric(4, 2) not null default 8 check (daily_hours between 0.25 and 24),
  allocation_pct smallint not null default 100 check (allocation_pct between 0 and 100),
  version integer not null default 1,
  unique (account_id, id),
  unique (account_id, user_id),
  foreign key (account_id, team_id) references public.teams (account_id, id) on delete set null (team_id),
  foreign key (account_id, user_id) references public.account_users (account_id, user_id) on delete set null (user_id)
);

create table public.member_time_off (
  account_id uuid not null,
  member_id uuid not null,
  date date not null,
  hours numeric(4, 2) not null check (hours > 0 and hours <= 24),
  primary key (member_id, date),
  foreign key (account_id, member_id) references public.members (account_id, id) on delete cascade
);

create table public.member_rates (
  member_id uuid primary key,
  account_id uuid not null,
  rate_enc bytea not null,
  version integer not null default 1,
  foreign key (account_id, member_id) references public.members (account_id, id) on delete cascade
);

create table public.projects (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  name text not null,
  color text not null,
  charter text,
  start_date date,
  end_date date,
  closed_on date,
  sort_order integer not null default 0,
  version integer not null default 1,
  unique (account_id, id),
  check (start_date is null or end_date is null or start_date <= end_date)
);

create table public.project_budgets (
  project_id uuid primary key,
  account_id uuid not null,
  budget_enc bytea not null,
  version integer not null default 1,
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade
);

create table public.phases (
  id uuid primary key,
  account_id uuid not null,
  project_id uuid not null,
  parent_id uuid,
  name text not null,
  sort_order integer not null default 0,
  version integer not null default 1,
  unique (account_id, project_id, id),
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade,
  foreign key (account_id, project_id, parent_id)
    references public.phases (account_id, project_id, id) on delete set null (parent_id)
);

create table public.milestones (
  id uuid primary key,
  account_id uuid not null,
  project_id uuid not null,
  phase_id uuid,
  name text not null,
  date date not null,
  kind text not null check (kind in ('internal', 'delivery', 'acceptance')),
  due_only boolean not null default false,
  completed_on date,
  version integer not null default 1,
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade,
  foreign key (account_id, project_id, phase_id)
    references public.phases (account_id, project_id, id) on delete set null (phase_id)
);

create table public.tasks (
  id uuid primary key,
  account_id uuid not null,
  project_id uuid not null,
  phase_id uuid,
  kind text not null default 'internal' check (kind in ('internal', 'partner')),
  title text not null,
  description text,
  estimated_hours numeric(7, 2) not null check (estimated_hours >= 0),
  progress_pct smallint check (progress_pct between 0 and 100),
  start_date date,
  deadline date not null,
  work_status public.work_status not null default 'todo',
  completed_on date,
  priority public.task_priority not null default 'medium',
  tags text[] not null default '{}',
  reminder_days_before smallint[],
  color text,
  texture text,
  version integer not null default 1,
  unique (account_id, id),
  check (kind = 'internal' or (start_date is not null and start_date <= deadline)),
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade,
  foreign key (account_id, project_id, phase_id)
    references public.phases (account_id, project_id, id) on delete set null (phase_id)
);
create index on public.tasks (account_id, project_id);

create table public.task_assignees (
  account_id uuid not null,
  task_id uuid not null,
  member_id uuid not null,
  primary key (task_id, member_id),
  foreign key (account_id, task_id) references public.tasks (account_id, id) on delete cascade,
  foreign key (account_id, member_id) references public.members (account_id, id) deferrable initially deferred
);

create table public.placements (
  account_id uuid not null,
  task_id uuid not null,
  member_id uuid not null,
  date date not null,
  hours numeric(4, 2) not null check (hours between 0 and 24),
  actual_hours numeric(4, 2) check (actual_hours between 0 and 24),
  version integer not null default 1,
  primary key (task_id, member_id, date),
  check (hours > 0 or actual_hours is not null),
  foreign key (account_id, task_id) references public.tasks (account_id, id) on delete cascade,
  foreign key (account_id, member_id) references public.members (account_id, id) deferrable initially deferred
);
create index on public.placements (account_id, date);

create table public.task_dependencies (
  account_id uuid not null,
  predecessor_id uuid not null,
  successor_id uuid not null,
  lag_days smallint not null default 0 check (lag_days between -1 and 365),
  version integer not null default 1,
  primary key (predecessor_id, successor_id),
  check (predecessor_id <> successor_id),
  foreign key (account_id, predecessor_id) references public.tasks (account_id, id) on delete cascade,
  foreign key (account_id, successor_id) references public.tasks (account_id, id) on delete cascade
);
create index on public.task_dependencies (successor_id);

create table public.task_history (
  account_id uuid not null,
  task_id uuid not null,
  date date not null,
  progress_pct smallint,
  done boolean not null default false,
  estimated_hours numeric(7, 2) not null,
  deadline date not null,
  primary key (task_id, date),
  foreign key (account_id, task_id) references public.tasks (account_id, id) on delete cascade
);

create table public.baselines (
  id uuid primary key,
  account_id uuid not null,
  project_id uuid not null,
  name text not null,
  reason text,
  saved_on date not null,
  cost_incomplete boolean not null,
  tasks jsonb not null,
  unique (account_id, id),
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade
);

create table public.partners (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  name text not null,
  archived_at date,
  version integer not null default 1,
  unique (account_id, id)
);

create table public.sales_contracts (
  project_id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  client_name text not null,
  ordered_on date,
  delivery_due date not null,
  acceptance_due date,
  accepted_on date,
  payment_due date,
  version integer not null default 1,
  foreign key (account_id, project_id) references public.projects (account_id, id) deferrable initially deferred
);

create table public.purchase_orders (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  project_id uuid not null,
  partner_id uuid not null,
  title text not null,
  scope text,
  kind text not null check (kind in ('fixed', 'quasi_mandate')),
  status text not null check (status in ('draft', 'ordered', 'closed', 'cancelled')),
  ordered_on date,
  terms_notified_on date,
  start_date date not null,
  due_date date not null check (due_date >= start_date),
  planned_hours numeric(8, 2) check (planned_hours > 0),
  version integer not null default 1,
  unique (account_id, id),
  check (kind = 'fixed' or planned_hours is not null),
  check (status = 'draft' or ordered_on is not null),
  foreign key (account_id, project_id) references public.projects (account_id, id) deferrable initially deferred,
  foreign key (account_id, partner_id) references public.partners (account_id, id) deferrable initially deferred
);

create table public.monthly_reports (
  id uuid primary key,
  account_id uuid not null,
  purchase_order_id uuid not null,
  month date not null check (extract(day from month) = 1),
  hours numeric(8, 2) not null check (hours >= 0),
  version integer not null default 1,
  unique (purchase_order_id, month),
  foreign key (account_id, purchase_order_id) references public.purchase_orders (account_id, id) on delete cascade
);

create table public.deliverables (
  id uuid primary key,
  account_id uuid not null,
  purchase_order_id uuid not null,
  task_id uuid not null unique,
  test_task_id uuid,
  weight numeric(6, 2) not null default 1 check (weight > 0),
  accepted_on date,
  version integer not null default 1,
  unique (account_id, id),
  foreign key (account_id, purchase_order_id) references public.purchase_orders (account_id, id) on delete cascade,
  foreign key (account_id, task_id) references public.tasks (account_id, id) deferrable initially deferred,
  foreign key (account_id, test_task_id) references public.tasks (account_id, id) on delete set null (test_task_id)
);

create table public.submissions (
  id uuid primary key,
  account_id uuid not null,
  deliverable_id uuid not null,
  round smallint not null check (round >= 1),
  received_on date not null,
  test_started_on date check (test_started_on >= received_on),
  judged_on date check (judged_on >= test_started_on),
  result text check (result in ('passed', 'rejected')),
  resubmit_due date,
  note text,
  version integer not null default 1,
  unique (deliverable_id, round),
  unique (account_id, deliverable_id, id),
  check ((result is null) = (judged_on is null)),
  check (judged_on is null or test_started_on is not null),
  check (result is distinct from 'rejected' or resubmit_due is not null),
  foreign key (account_id, deliverable_id) references public.deliverables (account_id, id) on delete cascade
);

create table public.test_cases (
  id uuid primary key,
  account_id uuid not null,
  deliverable_id uuid not null,
  title text not null,
  sort_order integer not null default 0,
  version integer not null default 1,
  unique (account_id, deliverable_id, id),
  foreign key (account_id, deliverable_id) references public.deliverables (account_id, id) on delete cascade
);

create table public.test_results (
  account_id uuid not null,
  deliverable_id uuid not null,
  submission_id uuid not null,
  test_case_id uuid not null,
  result text not null check (result in ('pass', 'fail', 'blocked')),
  tested_on date not null,
  member_id uuid,
  version integer not null default 1,
  primary key (submission_id, test_case_id),
  foreign key (account_id, deliverable_id, submission_id)
    references public.submissions (account_id, deliverable_id, id) on delete cascade,
  foreign key (account_id, deliverable_id, test_case_id)
    references public.test_cases (account_id, deliverable_id, id) on delete cascade,
  foreign key (account_id, member_id) references public.members (account_id, id) deferrable initially deferred
);

create table public.defects (
  id uuid primary key,
  account_id uuid not null,
  deliverable_id uuid not null,
  submission_id uuid not null,
  test_case_id uuid,
  title text not null,
  description text,
  severity text not null check (severity in ('critical', 'major', 'minor')),
  cause text not null default 'undecided' check (cause in ('partner', 'own', 'spec_change', 'undecided')),
  status text not null default 'open' check (status in ('open', 'fixed', 'verified', 'wont_fix')),
  owner_id uuid,
  due_on date,
  created_on date not null,
  closed_on date,
  version integer not null default 1,
  foreign key (account_id, deliverable_id, submission_id)
    references public.submissions (account_id, deliverable_id, id) on delete cascade,
  foreign key (account_id, deliverable_id, test_case_id)
    references public.test_cases (account_id, deliverable_id, id) on delete set null (test_case_id),
  foreign key (account_id, owner_id) references public.members (account_id, id) deferrable initially deferred
);

create table public.change_orders (
  id uuid primary key,
  account_id uuid not null references public.accounts on delete cascade,
  project_id uuid not null,
  side text not null check (side in ('client', 'partner')),
  purchase_order_id uuid,
  client_change_id uuid,
  title text not null,
  reason text,
  new_due_date date,
  status text not null check (status in ('proposed', 'negotiating', 'agreed', 'rejected')),
  agreed_on date,
  version integer not null default 1,
  unique (account_id, project_id, id),
  check ((side = 'partner') = (purchase_order_id is not null)),
  check (side = 'partner' or client_change_id is null),
  check ((status = 'agreed') = (agreed_on is not null)),
  foreign key (account_id, project_id) references public.projects (account_id, id) deferrable initially deferred,
  foreign key (account_id, purchase_order_id) references public.purchase_orders (account_id, id) deferrable initially deferred,
  foreign key (account_id, project_id, client_change_id)
    references public.change_orders (account_id, project_id, id) deferrable initially deferred
);

create table public.expenses (
  id uuid primary key,
  account_id uuid not null,
  project_id uuid not null,
  category text not null check (category in ('license', 'equipment', 'travel', 'other')),
  title text not null,
  date date not null,
  confirmed boolean not null default false,
  version integer not null default 1,
  foreign key (account_id, project_id) references public.projects (account_id, id) on delete cascade
);

create table public.secure_amounts (
  account_id uuid not null references public.accounts on delete cascade,
  kind text not null check (kind in ('sales', 'purchase', 'settlement', 'monthly', 'change', 'expense', 'baseline')),
  ref_id uuid not null,
  amount_enc bytea not null,
  version integer not null default 1,
  primary key (kind, ref_id)
);

-- ---------------------------------------------------------------------------
-- Who may do what. Every check also requires the authenticator app (aal2).

create function private.my_accounts(p_roles public.account_role[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select account_id from public.account_users
  where user_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2' and role = any (p_roles)
$$;

create function private.my_cost_accounts(p_roles public.account_role[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select account_id from public.account_users
  where user_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2' and role = any (p_roles)
    and (role = 'owner' or can_view_cost)
$$;

create function private.my_peers() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.account_users
  where account_id in (select private.my_accounts('{owner,editor,viewer}'))
$$;

-- The automatic grants are off, but nothing here depends on that setting.
revoke all on all tables in schema public from anon, authenticated;

do $$
declare t text;
begin
  -- Tables that owners and editors change directly.
  foreach t in array array['teams','members','member_time_off','projects','phases','milestones','tasks',
    'task_assignees','placements','task_dependencies','partners','sales_contracts','purchase_orders',
    'monthly_reports','deliverables','submissions','test_cases','test_results','defects','change_orders','expenses']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (account_id in (select private.my_accounts('{owner,editor,viewer}')))$p$, t || '_select', t);
    execute format($p$create policy %I on public.%I for insert to authenticated
      with check (account_id in (select private.my_accounts('{owner,editor}')))$p$, t || '_insert', t);
    execute format($p$create policy %I on public.%I for update to authenticated
      using (account_id in (select private.my_accounts('{owner,editor}')))
      with check (account_id in (select private.my_accounts('{owner,editor}')))$p$, t || '_update', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
      using (account_id in (select private.my_accounts('{owner,editor}')))$p$, t || '_delete', t);
  end loop;
end $$;

-- Reachable only through the functions below.
alter table public.member_rates enable row level security;
alter table public.project_budgets enable row level security;
alter table public.secure_amounts enable row level security;

alter table public.task_history enable row level security;
grant select on public.task_history to authenticated;
create policy task_history_select on public.task_history for select to authenticated
  using (account_id in (select private.my_accounts('{owner,editor,viewer}')));

alter table public.baselines enable row level security;
grant select, delete on public.baselines to authenticated;
create policy baselines_select on public.baselines for select to authenticated
  using (account_id in (select private.my_accounts('{owner,editor,viewer}')));
create policy baselines_delete on public.baselines for delete to authenticated
  using (account_id in (select private.my_accounts('{owner,editor}')));

alter table public.accounts enable row level security;
grant select, delete on public.accounts to authenticated;
grant update (name, weekend_days, holidays, fiscal_year_start_month, reminder_days_before) on public.accounts to authenticated;
create policy accounts_select on public.accounts for select to authenticated
  using (id in (select private.my_accounts('{owner,editor,viewer}')));
create policy accounts_update on public.accounts for update to authenticated
  using (id in (select private.my_accounts('{owner}'))) with check (id in (select private.my_accounts('{owner}')));
create policy accounts_delete on public.accounts for delete to authenticated
  using (id in (select private.my_accounts('{owner}')));

alter table public.account_users enable row level security;
grant select, delete on public.account_users to authenticated;
grant update (role, can_view_cost) on public.account_users to authenticated;
create policy account_users_select on public.account_users for select to authenticated
  using (account_id in (select private.my_accounts('{owner,editor,viewer}')));
create policy account_users_update on public.account_users for update to authenticated
  using (account_id in (select private.my_accounts('{owner}')))
  with check (account_id in (select private.my_accounts('{owner}')));
create policy account_users_delete on public.account_users for delete to authenticated
  using (account_id in (select private.my_accounts('{owner}')));

alter table public.invitations enable row level security;
grant select, delete on public.invitations to authenticated;
create policy invitations_select on public.invitations for select to authenticated
  using (account_id in (select private.my_accounts('{owner}')));
create policy invitations_delete on public.invitations for delete to authenticated
  using (account_id in (select private.my_accounts('{owner}')));

alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2'
    and (user_id = (select auth.uid()) or user_id in (select private.my_peers())));
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select auth.jwt() ->> 'aal') = 'aal2' and user_id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2' and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- The invite function runs with the service key.
grant select, insert, update, delete on public.invitations to service_role;
grant select on public.accounts, public.account_users to service_role;

-- ---------------------------------------------------------------------------
-- Rules that foreign keys can't express.

create function private.guard_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if to_jsonb(new) ->> 'account_id' is distinct from to_jsonb(old) ->> 'account_id' then
    raise exception 'account_change';
  end if;
  if to_jsonb(old) ? 'version' then
    new := jsonb_populate_record(new, jsonb_build_object('version', (to_jsonb(old) ->> 'version')::int + 1));
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'profiles' loop
    execute format('create trigger guard_row before update on public.%I for each row execute function private.guard_row()', t);
  end loop;
end $$;

create function private.prevent_cycle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.account_id::text, 0));
  if exists (
    with recursive upstream (id) as (
      select new.predecessor_id
      union
      select d.predecessor_id from public.task_dependencies d join upstream u on d.successor_id = u.id
    )
    select 1 from upstream where id = new.successor_id
  ) then
    raise exception 'dependency_cycle';
  end if;
  return new;
end $$;
create trigger prevent_cycle before insert or update of predecessor_id, successor_id on public.task_dependencies
  for each row execute function private.prevent_cycle();

create function private.keep_one_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    perform pg_advisory_xact_lock(hashtextextended(old.account_id::text, 0));
    -- Deleting the whole account is allowed: its row is already gone then.
    if exists (select 1 from public.accounts where id = old.account_id)
      and not exists (select 1 from public.account_users
        where account_id = old.account_id and user_id <> old.user_id and role = 'owner') then
      raise exception 'last_owner';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger keep_one_owner before update or delete on public.account_users
  for each row execute function private.keep_one_owner();

create function private.check_phase_depth() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and (
    new.parent_id = new.id
    or exists (select 1 from public.phases where id = new.parent_id and parent_id is not null)
    or exists (select 1 from public.phases where parent_id = new.id)
  ) then
    raise exception 'phase_depth';
  end if;
  return new;
end $$;
create trigger check_phase_depth before insert or update of parent_id on public.phases
  for each row execute function private.check_phase_depth();

create function private.check_partner_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tasks where id = new.task_id and kind = 'partner') then
    raise exception 'partner_task';
  end if;
  return new;
end $$;
create trigger check_partner_task before insert or update on public.task_assignees
  for each row execute function private.check_partner_task();
create trigger check_partner_task before insert or update on public.placements
  for each row execute function private.check_partner_task();

create function private.check_task_kind() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'partner' and (
    exists (select 1 from public.task_assignees where task_id = new.id)
    or exists (select 1 from public.placements where task_id = new.id)
  ) then
    raise exception 'partner_task';
  end if;
  return new;
end $$;
create trigger check_task_kind before update of kind on public.tasks
  for each row execute function private.check_task_kind();

create function private.check_deliverable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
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
create trigger check_deliverable before insert or update on public.deliverables
  for each row execute function private.check_deliverable();

create function private.check_change_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.purchase_order_id is not null and not exists (
    select 1 from public.purchase_orders where id = new.purchase_order_id and project_id = new.project_id
  ) then
    raise exception 'change_project';
  end if;
  if new.client_change_id is not null and not exists (
    select 1 from public.change_orders where id = new.client_change_id and side = 'client'
  ) then
    raise exception 'change_client';
  end if;
  return new;
end $$;
create trigger check_change_order before insert or update on public.change_orders
  for each row execute function private.check_change_order();

create function private.check_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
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
create trigger check_submission before insert or update on public.submissions
  for each row execute function private.check_submission();

-- Anything already ordered or agreed stays; corrections are recorded as changes.
create function private.protect_ordered() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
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
create trigger protect_ordered before insert or update or delete on public.purchase_orders
  for each row execute function private.protect_ordered();
create trigger protect_ordered before insert or update or delete on public.change_orders
  for each row execute function private.protect_ordered();
create trigger protect_ordered before delete on public.deliverables
  for each row execute function private.protect_ordered();

-- One history entry per task and day (Japan), as the app records it.
create function private.record_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_progress smallint := case when new.work_status = 'done' then 100 else new.progress_pct end;
begin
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
create trigger record_history after insert or update on public.tasks
  for each row execute function private.record_history();

create function private.delete_amount() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.secure_amounts
  where ref_id = (to_jsonb(old) ->> tg_argv[0])::uuid and kind = any (tg_argv[1:]);
  return old;
end $$;
create trigger delete_amount after delete on public.sales_contracts
  for each row execute function private.delete_amount('project_id', 'sales');
create trigger delete_amount after delete on public.purchase_orders
  for each row execute function private.delete_amount('id', 'purchase', 'settlement');
create trigger delete_amount after delete on public.monthly_reports
  for each row execute function private.delete_amount('id', 'monthly');
create trigger delete_amount after delete on public.change_orders
  for each row execute function private.delete_amount('id', 'change');
create trigger delete_amount after delete on public.expenses
  for each row execute function private.delete_amount('id', 'expense');
create trigger delete_amount after delete on public.baselines
  for each row execute function private.delete_amount('id', 'baseline');

-- ---------------------------------------------------------------------------
-- Accounts and invitations.

create function private.require_mfa() returns void
language plpgsql stable set search_path = '' as $$
begin
  if (select auth.uid()) is null or (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'forbidden';
  end if;
end $$;

create function private.create_account(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mfa();
  insert into public.accounts (id, name) values (p_id, p_name);
  insert into public.account_users (account_id, user_id, role, can_view_cost)
  values (p_id, (select auth.uid()), 'owner', true);
end $$;

create function private.my_invitations()
returns table (id uuid, account_name text, role public.account_role, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, a.name, i.role, i.expires_at
  from public.invitations i join public.accounts a on a.id = i.account_id
  where i.email = lower((select auth.jwt() ->> 'email')) and i.accepted_at is null and i.expires_at > now()
$$;

create function private.accept_invitation(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.invitations;
begin
  perform private.require_mfa();
  select * into v from public.invitations
  where id = p_id and email = lower((select auth.jwt() ->> 'email'))
    and accepted_at is null and expires_at > now()
  for update;
  if not found then raise exception 'invitation_invalid'; end if;
  insert into public.account_users (account_id, user_id, role, can_view_cost)
  values (v.account_id, (select auth.uid()), v.role, v.can_view_cost)
  on conflict do nothing;
  update public.invitations set accepted_at = now() where id = p_id;
  return v.account_id;
end $$;

-- ---------------------------------------------------------------------------
-- Money is stored encrypted. The key is made here and never leaves the database.

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cost_key_v1') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'cost_key_v1');
  end if;
end $$;

create function private.cost_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'cost_key_v1';
  -- Never store something that looks encrypted but isn't.
  if v is null then raise exception 'cost_key_missing'; end if;
  return v;
end $$;

-- The target's id is sealed in, so a value moved to another row is detected.
create function private.encrypt_cost(p_id text, p_value jsonb) returns bytea
language sql volatile security definer set search_path = '' as $$
  select extensions.pgp_sym_encrypt(jsonb_build_object('id', p_id, 'v', p_value)::text,
    private.cost_key(), 'cipher-algo=aes256')
$$;

create function private.decrypt_cost(p_id text, p_data bytea) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := extensions.pgp_sym_decrypt(p_data, private.cost_key())::jsonb;
begin
  if v ->> 'id' is distinct from p_id then raise exception 'amount_moved'; end if;
  return v -> 'v';
end $$;

create function private.get_costs(p_account uuid)
returns table (kind text, ref_id uuid, value jsonb, version integer)
language sql stable security definer set search_path = '' as $$
  select 'rate', r.member_id, private.decrypt_cost(r.member_id::text, r.rate_enc), r.version
  from public.member_rates r
  where r.account_id = p_account and p_account in (select private.my_cost_accounts('{owner,editor,viewer}'))
  union all
  select 'budget', b.project_id, private.decrypt_cost(b.project_id::text, b.budget_enc), b.version
  from public.project_budgets b
  where b.account_id = p_account and p_account in (select private.my_cost_accounts('{owner,editor,viewer}'))
$$;

create function private.get_amounts(p_account uuid)
returns table (kind text, ref_id uuid, value bigint, version integer)
language sql stable security definer set search_path = '' as $$
  select s.kind, s.ref_id, private.decrypt_cost(s.kind || ':' || s.ref_id, s.amount_enc)::text::bigint, s.version
  from public.secure_amounts s
  where s.account_id = p_account and p_account in (select private.my_cost_accounts('{owner,editor,viewer}'))
$$;

-- p_version is the version the caller saw; null means "there was nothing yet".
create function private.check_seen(p_current integer, p_seen integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_current is distinct from p_seen then raise exception 'conflict'; end if;
end $$;

create function private.set_member_rate(p_member uuid, p_value numeric, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_account uuid; v_current integer;
begin
  select account_id into v_account from public.members where id = p_member;
  if v_account is null or v_account not in (select private.my_cost_accounts('{owner,editor}')) then
    raise exception 'forbidden';
  end if;
  if p_value < 0 or p_value > 100000000 then raise exception 'invalid_value'; end if;
  select version into v_current from public.member_rates where member_id = p_member for update;
  perform private.check_seen(v_current, p_version);
  if p_value is null then
    delete from public.member_rates where member_id = p_member;
    return null;
  end if;
  insert into public.member_rates (member_id, account_id, rate_enc)
  values (p_member, v_account, private.encrypt_cost(p_member::text, to_jsonb(p_value)))
  on conflict (member_id) do update set rate_enc = excluded.rate_enc
  returning version into v_current;
  return v_current;
end $$;

create function private.set_project_budget(p_project uuid, p_value jsonb, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_account uuid; v_current integer;
begin
  select account_id into v_account from public.projects where id = p_project;
  if v_account is null or v_account not in (select private.my_cost_accounts('{owner,editor}')) then
    raise exception 'forbidden';
  end if;
  if p_value is not null and (
    jsonb_typeof(p_value) <> 'object'
    or (p_value - 'budgetJpy' - 'targetMarginRate') <> '{}'::jsonb
    or (p_value ->> 'budgetJpy')::numeric < 0
    or (p_value ->> 'targetMarginRate')::numeric > 100
  ) then
    raise exception 'invalid_value';
  end if;
  select version into v_current from public.project_budgets where project_id = p_project for update;
  perform private.check_seen(v_current, p_version);
  if p_value is null then
    delete from public.project_budgets where project_id = p_project;
    return null;
  end if;
  insert into public.project_budgets (project_id, account_id, budget_enc)
  values (p_project, v_account, private.encrypt_cost(p_project::text, p_value))
  on conflict (project_id) do update set budget_enc = excluded.budget_enc
  returning version into v_current;
  return v_current;
end $$;

create function private.set_amount(p_kind text, p_ref uuid, p_value bigint, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_account uuid; v_status text; v_current integer;
begin
  if p_kind = 'sales' then
    select account_id into v_account from public.sales_contracts where project_id = p_ref;
  elsif p_kind in ('purchase', 'settlement') then
    select account_id, status into v_account, v_status from public.purchase_orders where id = p_ref;
  elsif p_kind = 'monthly' then
    select account_id into v_account from public.monthly_reports where id = p_ref;
  elsif p_kind = 'change' then
    select account_id, status into v_account, v_status from public.change_orders where id = p_ref;
  elsif p_kind = 'expense' then
    select account_id into v_account from public.expenses where id = p_ref;
  end if;
  if v_account is null or v_account not in (select private.my_cost_accounts('{owner,editor}')) then
    raise exception 'forbidden';
  end if;
  if p_kind = 'purchase' and v_status <> 'draft' then raise exception 'ordered'; end if;
  if p_kind = 'change' and v_status = 'agreed' then raise exception 'agreed_change'; end if;
  select version into v_current from public.secure_amounts where kind = p_kind and ref_id = p_ref for update;
  perform private.check_seen(v_current, p_version);
  if p_value is null then
    delete from public.secure_amounts where kind = p_kind and ref_id = p_ref;
    return null;
  end if;
  insert into public.secure_amounts (account_id, kind, ref_id, amount_enc)
  values (v_account, p_kind, p_ref, private.encrypt_cost(p_kind || ':' || p_ref, to_jsonb(p_value)))
  on conflict (kind, ref_id) do update set amount_enc = excluded.amount_enc
  returning version into v_current;
  return v_current;
end $$;

-- The public entry points only call the functions above.
create function public.create_account(p_id uuid, p_name text) returns void
language sql security invoker set search_path = '' as $$ select private.create_account(p_id, p_name) $$;
create function public.my_invitations() returns table (id uuid, account_name text, role public.account_role, expires_at timestamptz)
language sql security invoker set search_path = '' as $$ select * from private.my_invitations() $$;
create function public.accept_invitation(p_id uuid) returns uuid
language sql security invoker set search_path = '' as $$ select private.accept_invitation(p_id) $$;
create function public.get_costs(p_account uuid) returns table (kind text, ref_id uuid, value jsonb, version integer)
language sql security invoker set search_path = '' as $$ select * from private.get_costs(p_account) $$;
create function public.get_amounts(p_account uuid) returns table (kind text, ref_id uuid, value bigint, version integer)
language sql security invoker set search_path = '' as $$ select * from private.get_amounts(p_account) $$;
create function public.set_member_rate(p_member uuid, p_value numeric, p_version integer) returns integer
language sql security invoker set search_path = '' as $$ select private.set_member_rate(p_member, p_value, p_version) $$;
create function public.set_project_budget(p_project uuid, p_value jsonb, p_version integer) returns integer
language sql security invoker set search_path = '' as $$ select private.set_project_budget(p_project, p_value, p_version) $$;
create function public.set_amount(p_kind text, p_ref uuid, p_value bigint, p_version integer) returns integer
language sql security invoker set search_path = '' as $$ select private.set_amount(p_kind, p_ref, p_value, p_version) $$;

-- Functions are executable by everyone unless taken away.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function private.my_accounts, private.my_cost_accounts, private.my_peers to authenticated;
grant execute on function private.create_account, public.create_account to authenticated;
grant execute on function private.my_invitations, public.my_invitations to authenticated;
grant execute on function private.accept_invitation, public.accept_invitation to authenticated;
grant execute on function private.get_costs, public.get_costs to authenticated;
grant execute on function private.get_amounts, public.get_amounts to authenticated;
grant execute on function private.set_member_rate, public.set_member_rate to authenticated;
grant execute on function private.set_project_budget, public.set_project_budget to authenticated;
grant execute on function private.set_amount, public.set_amount to authenticated;

-- ---------------------------------------------------------------------------
-- Tell the other members which row changed (never its contents).

create function private.broadcast_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_key jsonb := '{}';
  v_name text;
begin
  foreach v_name in array tg_argv loop
    v_key := v_key || jsonb_build_object(v_name, v_row -> v_name);
  end loop;
  perform realtime.send(jsonb_build_object('table', tg_table_name, 'op', tg_op, 'key', v_key),
    'change', 'account:' || coalesce(v_row ->> 'account_id', v_row ->> 'id'), true);
  return null;
end $$;

do $$
declare r record;
begin
  for r in
    select c.relname as name, string_agg(quote_literal(a.attname), ', ' order by a.attnum) as keys
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey)
    where i.indisprimary and n.nspname = 'public' and c.relname not in ('profiles', 'invitations')
    group by c.relname
  loop
    execute format('create trigger broadcast_change after insert or update or delete on public.%I
      for each row execute function private.broadcast_change(%s)', r.name, r.keys);
  end loop;
end $$;
revoke all on function private.broadcast_change() from public, anon, authenticated;

create policy account_changes on realtime.messages for select to authenticated
  using ((select realtime.topic()) in (
    select 'account:' || id from private.my_accounts('{owner,editor,viewer}') as id));

commit;
