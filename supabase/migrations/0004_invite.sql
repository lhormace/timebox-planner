-- Recording an invitation, for the invite function. Run once, after 0003_import.sql.
begin;

-- Kept apart from the invitations, so that inviting the same address again
-- still counts against the day's limit.
create table private.invite_log (created_at timestamptz not null default now());
-- No policies: only the function below, as the table's owner, reads or writes it.
alter table private.invite_log enable row level security;

create function private.create_invitation(
  p_account uuid, p_inviter uuid, p_email text, p_role public.account_role, p_can_view_cost boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select a.name into v_name from public.accounts a
  join public.account_users u on u.account_id = a.id
  where a.id = p_account and u.user_id = p_inviter and u.role = 'owner';
  if v_name is null then raise exception 'forbidden'; end if;
  if p_role not in ('editor', 'viewer') then raise exception 'invalid_value'; end if;
  -- One at a time, so that the limit can't be passed by sending many at once.
  perform pg_advisory_xact_lock(hashtextextended('invite_limit', 0));
  delete from private.invite_log where created_at < now() - interval '2 days';
  if (select count(*) from private.invite_log
      where (created_at at time zone 'utc')::date = (now() at time zone 'utc')::date) >= 20 then
    raise exception 'invite_limit';
  end if;
  insert into private.invite_log default values;
  delete from public.invitations where account_id = p_account and email = lower(p_email) and accepted_at is null;
  insert into public.invitations (account_id, email, role, can_view_cost, invited_by)
  values (p_account, lower(p_email), p_role, p_can_view_cost, p_inviter);
  return v_name;
end $$;

create function public.create_invitation(
  p_account uuid, p_inviter uuid, p_email text, p_role public.account_role, p_can_view_cost boolean
) returns text
language sql security invoker set search_path = '' as
$$ select private.create_invitation(p_account, p_inviter, p_email, p_role, p_can_view_cost) $$;

revoke all on function private.create_invitation, public.create_invitation from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.create_invitation, public.create_invitation to service_role;

commit;
