-- NVS Counselling App: foundation (staff, roles, years, role assignments, audit log),
-- access rules (Row Level Security) and the staff-list sign-in gate.
-- Applied to every Supabase project of the app (dev, pilot). Source of truth: this folder.
-- Every new table must: enable RLS, get explicit policies, and stay closed to "anon".

-- ---------------------------------------------------------------------------
-- Private schema for helper functions (not published through the Data API).
-- ---------------------------------------------------------------------------
create schema if not exists app;
revoke all on schema app from public, anon;
grant usage on schema app to authenticated;

-- Calendar date in Bahrain (school time zone).
create or replace function app.school_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Bahrain')::date
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.roles (
  code    text primary key check (code ~ '^[A-Z0-9_]+$'),
  name_en text not null,
  name_ar text not null
);

-- What each role may do. Generated from src/lib/auth/permissions.ts (supabase/reference/roles.sql).
create table public.role_actions (
  role_code text not null references public.roles (code) on update cascade on delete cascade,
  action    text not null check (action ~ '^[a-z]+\.[a-z]+$'),
  primary key (role_code, action)
);

create table public.academic_years (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  staff_return date not null,
  first_day    date not null,
  last_day     date not null,
  is_current   boolean not null default false,
  created_at   timestamptz not null default now()
);
create unique index academic_years_one_current on public.academic_years (is_current) where is_current;

-- The app's staff list. Only active staff may sign in (gate below).
create table public.staff (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  email        text not null unique check (email = lower(btrim(email)) and email like '%_@_%._%'),
  name_en      text not null check (btrim(name_en) <> ''),
  name_ar      text not null default '',
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.role_assignments (
  id               uuid primary key default gen_random_uuid(),
  staff_id         uuid not null references public.staff (id) on delete cascade,
  role_code        text not null references public.roles (code) on update cascade,
  academic_year_id uuid not null references public.academic_years (id),
  building_code    text check (building_code ~ '^B[0-9]{1,2}$'),
  starts_on        date not null,
  ends_on          date,
  created_at       timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on - 1)
);
create index role_assignments_staff_idx on public.role_assignments (staff_id);
create index role_assignments_role_building_idx on public.role_assignments (role_code, building_code);

create table public.audit_log (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  actor_staff_id uuid references public.staff (id) on delete set null,
  action         text not null,
  entity         text not null,
  entity_id      text,
  before         jsonb,
  after          jsonb,
  reason         text
);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_at_idx on public.audit_log (at);

-- ---------------------------------------------------------------------------
-- Who is signed in, and what they may do (mirrors can() in src/lib/auth/permissions.ts)
-- ---------------------------------------------------------------------------
create or replace function app.current_staff_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s where s.auth_user_id = auth.uid() and s.active
$$;

create or replace function app.is_active_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_staff_id() is not null
$$;

-- p_building null: only school-wide grants count; otherwise school-wide or that building.
create or replace function app.can(p_action text, p_building text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.staff s
    join public.role_assignments ra on ra.staff_id = s.id
    join public.academic_years y on y.id = ra.academic_year_id and y.is_current
    join public.role_actions x on x.role_code = ra.role_code and x.action = p_action
    where s.auth_user_id = auth.uid()
      and s.active
      and ra.starts_on <= app.school_today()
      and (ra.ends_on is null or ra.ends_on >= app.school_today())
      and (ra.building_code is null or ra.building_code = p_building)
  )
$$;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: nothing is visible without a policy.
-- ---------------------------------------------------------------------------
alter table public.roles            enable row level security;
alter table public.role_actions     enable row level security;
alter table public.academic_years   enable row level security;
alter table public.staff            enable row level security;
alter table public.role_assignments enable row level security;
alter table public.audit_log        enable row level security;

revoke all on public.roles, public.role_actions, public.academic_years, public.staff,
  public.role_assignments, public.audit_log from anon, authenticated;
grant select on public.roles, public.role_actions, public.academic_years to authenticated;
grant select, insert, update on public.staff, public.role_assignments to authenticated;
grant select on public.audit_log to authenticated;
-- Tables added later are not handed to the API roles automatically.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

create policy "active staff read roles" on public.roles
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read role actions" on public.role_actions
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read years" on public.academic_years
  for select to authenticated using ((select app.is_active_staff()));

create policy "own record or staff managers read staff" on public.staff
  for select to authenticated
  using ((auth_user_id = (select auth.uid()) and active) or (select app.can('staff.manage')));
create policy "staff managers add staff" on public.staff
  for insert to authenticated with check ((select app.can('staff.manage')));
create policy "staff managers change staff" on public.staff
  for update to authenticated
  using ((select app.can('staff.manage'))) with check ((select app.can('staff.manage')));

create policy "own roles or staff managers read assignments" on public.role_assignments
  for select to authenticated
  using (staff_id = (select app.current_staff_id()) or (select app.can('staff.manage')));
create policy "staff managers assign roles" on public.role_assignments
  for insert to authenticated with check ((select app.can('staff.manage')));
create policy "staff managers change assignments" on public.role_assignments
  for update to authenticated
  using ((select app.can('staff.manage'))) with check ((select app.can('staff.manage')));

create policy "audit readers read the audit log" on public.audit_log
  for select to authenticated using ((select app.can('audit.read')));

-- ---------------------------------------------------------------------------
-- Staff rules enforced in the database
-- ---------------------------------------------------------------------------
create or replace function app.staff_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(btrim(new.email));
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    -- Nobody closes their own access (the Head of Office would lock themself out).
    if old.active and not new.active and old.id = app.current_staff_id() then
      raise exception 'You cannot close your own access.' using errcode = 'P0001', hint = 'self';
    end if;
    -- The sign-in link is set by the system only.
    if new.auth_user_id is distinct from old.auth_user_id and auth.uid() is not null then
      new.auth_user_id := old.auth_user_id;
    end if;
  elsif auth.uid() is not null then
    new.auth_user_id := null;
  end if;
  -- Link to an existing sign-in account with the same email (re-added staff).
  if new.auth_user_id is null then
    select u.id into new.auth_user_id from auth.users u where lower(u.email) = new.email;
  end if;
  return new;
end $$;
create trigger staff_before_write before insert or update on public.staff
  for each row execute function app.staff_before_write();

-- Closing access ends every open session at once.
create or replace function app.staff_after_close() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.active and not new.active and new.auth_user_id is not null then
    delete from auth.sessions where user_id = new.auth_user_id;
  end if;
  return null;
end $$;
create trigger staff_after_close after update of active on public.staff
  for each row execute function app.staff_after_close();

-- Every change to staff and role assignments is written to the audit log.
create or replace function app.audit_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_staff_id, action, entity, entity_id, before, after)
  values (
    app.current_staff_id(),
    lower(tg_op),
    tg_table_name,
    coalesce(new.id, old.id)::text,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;
create trigger staff_audit after insert or update or delete on public.staff
  for each row execute function app.audit_change();
create trigger role_assignments_audit after insert or update or delete on public.role_assignments
  for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Sign-in gate: only active staff on the list get a sign-in account.
-- Works for Microsoft and (development) email sign-in alike.
-- ---------------------------------------------------------------------------
create or replace function app.gate_new_sign_in_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff s where s.email = lower(new.email) and s.active) then
    raise exception 'not_on_staff_list' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger nvs_gate_new_sign_in_account before insert on auth.users
  for each row execute function app.gate_new_sign_in_account();

create or replace function app.link_sign_in_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set auth_user_id = new.id where email = lower(new.email) and auth_user_id is null;
  return null;
end $$;
create trigger nvs_link_sign_in_account after insert on auth.users
  for each row execute function app.link_sign_in_account();

-- Sign-ins and sign-outs (sessions created and ended) in the audit log.
create or replace function app.audit_session() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid;
begin
  select s.id into v_staff from public.staff s
    where s.auth_user_id = coalesce(new.user_id, old.user_id);
  insert into public.audit_log (actor_staff_id, action, entity, entity_id)
  values (v_staff, case when tg_op = 'INSERT' then 'sign_in' else 'sign_out' end, 'session',
          coalesce(new.id, old.id)::text);
  return null;
end $$;
create trigger nvs_audit_session after insert or delete on auth.sessions
  for each row execute function app.audit_session();

-- Trigger functions are not callable by anyone directly.
revoke execute on function app.staff_before_write(), app.staff_after_close(), app.audit_change(),
  app.gate_new_sign_in_account(), app.link_sign_in_account(), app.audit_session()
  from public, anon, authenticated;
