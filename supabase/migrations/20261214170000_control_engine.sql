-- NVS Counselling App: control engine core, build step 4.
-- The daily task list, states and alerts are worked out by the app from the year setup
-- (src/lib/control/). Stored here: confirmations (closing records, database clock), supervisor
-- absences with cover (task 39), and who viewed and acknowledged each alert.

-- ---------------------------------------------------------------------------
-- Permissions (generated list: supabase/reference/roles.sql)
-- ---------------------------------------------------------------------------
insert into public.role_actions (role_code, action) values
  ('PRINCIPAL', 'control.overview'),
  ('HEAD_SCO', 'control.overview'),
  ('HEAD_SCO', 'cover.manage'),
  ('SUBSTITUTIONS', 'cover.manage')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Confirmations: a task item closed by a tap (tasks 17, 18, 25, 26, 38)
-- ---------------------------------------------------------------------------
create table public.task_confirmations (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  building_code    text not null check (building_code ~ '^B[0-9]{1,2}$'),
  task_no          smallint not null check (task_no between 1 and 60),
  slot             text not null default '' check (slot ~ '^([A-Z0-9_]+(:[AB])?)?$'),
  confirmed_at     timestamptz not null default now(),
  staff_id         uuid references public.staff (id) on delete set null,
  note             text check (length(note) <= 500),
  unique (on_date, building_code, task_no, slot)
);
create index task_confirmations_building_idx on public.task_confirmations (building_code, on_date);
create index task_confirmations_staff_idx on public.task_confirmations (staff_id);
create index task_confirmations_year_idx on public.task_confirmations (academic_year_id);

-- ---------------------------------------------------------------------------
-- Supervisor absence and cover (task 39)
-- ---------------------------------------------------------------------------
create table public.staff_absences (
  id                 uuid primary key default gen_random_uuid(),
  academic_year_id   uuid not null references public.academic_years (id) on delete cascade,
  staff_id           uuid not null references public.staff (id) on delete cascade,
  on_date            date not null,
  building_code      text not null check (building_code ~ '^B[0-9]{1,2}$'),
  reason             text not null check (length(reason) between 1 and 300),
  recorded_by        uuid references public.staff (id) on delete set null,
  recorded_at        timestamptz not null default now(),
  cover_staff_id     uuid references public.staff (id) on delete set null,
  cover_assigned_at  timestamptz,
  cover_assignment_id uuid references public.role_assignments (id) on delete set null,
  unique (staff_id, on_date)
);
create index staff_absences_building_idx on public.staff_absences (building_code, on_date);
create index staff_absences_year_idx on public.staff_absences (academic_year_id);
create index staff_absences_recorded_by_idx on public.staff_absences (recorded_by);
create index staff_absences_cover_idx on public.staff_absences (cover_staff_id);
create index staff_absences_assignment_idx on public.staff_absences (cover_assignment_id);

-- ---------------------------------------------------------------------------
-- Alert views and acknowledgements (Control Engine rule 3: every view and acknowledgement logged)
-- ---------------------------------------------------------------------------
create table public.alert_receipts (
  id              uuid primary key default gen_random_uuid(),
  staff_id        uuid not null references public.staff (id) on delete cascade,
  -- date|building|task|slot|Llevel, as made by src/lib/control/engine.ts
  alert_key       text not null check (alert_key ~ '^\d{4}-\d{2}-\d{2}\|B[0-9]{1,2}\|[0-9]{1,2}\|([A-Z0-9_]+(:[AB])?)?\|L[1-4]$'),
  viewed_at       timestamptz not null default now(),
  acknowledged_at timestamptz,
  unique (staff_id, alert_key)
);

-- ---------------------------------------------------------------------------
-- Access rules: reads by policy; every write goes through the functions below.
-- ---------------------------------------------------------------------------
alter table public.task_confirmations enable row level security;
alter table public.staff_absences     enable row level security;
alter table public.alert_receipts     enable row level security;
revoke all on public.task_confirmations, public.staff_absences, public.alert_receipts from anon, authenticated;
grant select on public.task_confirmations, public.staff_absences, public.alert_receipts to authenticated;

create policy "building staff and Head of Office read confirmations" on public.task_confirmations
  for select to authenticated
  using ((select app.can('building.read', building_code)) or (select app.can('control.overview')));
create policy "building staff, cover officers and the people concerned read absences" on public.staff_absences
  for select to authenticated
  using (
    (select app.can('building.read', building_code)) or (select app.can('cover.manage'))
    or (select app.can('control.overview'))
    or staff_id = (select app.current_staff_id()) or cover_staff_id = (select app.current_staff_id())
  );
create policy "own alert receipts, or all for the Head of Office and Principal" on public.alert_receipts
  for select to authenticated
  using (staff_id = (select app.current_staff_id()) or (select app.can('control.overview')));

create trigger task_confirmations_audit after insert or update or delete on public.task_confirmations
  for each row execute function app.audit_change();
create trigger staff_absences_audit after insert or update or delete on public.staff_absences
  for each row execute function app.audit_change();
create trigger alert_receipts_audit after insert or update or delete on public.alert_receipts
  for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
create or replace function app.current_year_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.academic_years where is_current
$$;

-- Close a task item for today with the database clock (no back-dating, no typed times).
create or replace function app.confirm_task(p_building text, p_task int, p_slot text, p_note text default null)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_at   timestamptz;
begin
  if not app.can('building.write', p_building) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if v_year is null or not exists (select 1 from public.buildings where academic_year_id = v_year and code = p_building) then
    raise exception 'unknown_building' using errcode = 'P0001';
  end if;
  -- Live confirm tasks of step 4 (src/lib/control/definitions.ts LIVE_RULES).
  if not (
    (p_task in (17, 18, 38) and coalesce(p_slot, '') = '')
    or (p_task = 25 and p_slot ~ '^P[0-9]+_END(:[AB])?$')
    or (p_task = 26 and p_slot ~ '^BRK_(START|END)(:[AB])?$')
  ) then
    raise exception 'not_a_confirm_task' using errcode = 'P0001';
  end if;
  insert into public.task_confirmations (academic_year_id, on_date, building_code, task_no, slot, staff_id, note)
  values (v_year, app.school_today(), p_building, p_task, coalesce(p_slot, ''), app.current_staff_id(), nullif(trim(p_note), ''))
  returning confirmed_at into v_at;
  return v_at;
exception when unique_violation then
  raise exception 'already_confirmed' using errcode = 'P0001';
end $$;

-- Record a building supervisor's absence (today or a later school date).
create or replace function app.record_absence(p_staff uuid, p_date date, p_building text, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_id   uuid;
begin
  if not app.can('cover.manage') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if p_date < app.school_today() then
    raise exception 'date_passed' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.role_assignments ra
    where ra.staff_id = p_staff and ra.role_code = 'BUILDING_SUPERVISOR' and ra.building_code = p_building
      and ra.academic_year_id = v_year and ra.starts_on <= p_date and (ra.ends_on is null or ra.ends_on >= p_date)
  ) then
    raise exception 'not_supervisor_of_building' using errcode = 'P0001';
  end if;
  insert into public.staff_absences (academic_year_id, staff_id, on_date, building_code, reason, recorded_by)
  values (v_year, p_staff, p_date, p_building, trim(p_reason), app.current_staff_id())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'already_recorded' using errcode = 'P0001';
end $$;

-- Assign the cover: a one-day COVER_1 role for the building, so the usual access rules apply.
create or replace function app.assign_cover(p_absence uuid, p_cover uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  a    public.staff_absences;
  v_ra uuid;
begin
  if not app.can('cover.manage') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  select * into a from public.staff_absences where id = p_absence for update;
  if not found then raise exception 'absence_not_found' using errcode = 'P0002'; end if;
  if a.cover_staff_id is not null then raise exception 'cover_already_assigned' using errcode = 'P0001'; end if;
  if a.on_date < app.school_today() then raise exception 'date_passed' using errcode = 'P0001'; end if;
  if p_cover = a.staff_id or not exists (select 1 from public.staff where id = p_cover and active) then
    raise exception 'invalid_cover' using errcode = 'P0001';
  end if;
  insert into public.role_assignments (staff_id, role_code, building_code, academic_year_id, starts_on, ends_on)
  values (p_cover, 'COVER_1', a.building_code, a.academic_year_id, a.on_date, a.on_date)
  returning id into v_ra;
  update public.staff_absences
  set cover_staff_id = p_cover, cover_assigned_at = now(), cover_assignment_id = v_ra
  where id = p_absence;
end $$;

-- Alert views and acknowledgements, with the database clock; each person only their own.
create or replace function app.log_alert_views(p_keys text[])
returns void
language sql security definer set search_path = '' as $$
  insert into public.alert_receipts (staff_id, alert_key)
  select app.current_staff_id(), k from unnest(p_keys) k
  where app.is_active_staff() and app.current_staff_id() is not null
  on conflict (staff_id, alert_key) do nothing
$$;

create or replace function app.acknowledge_alert(p_key text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active_staff() then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  insert into public.alert_receipts (staff_id, alert_key, acknowledged_at)
  values (app.current_staff_id(), p_key, now())
  on conflict (staff_id, alert_key) do update set acknowledged_at = coalesce(public.alert_receipts.acknowledged_at, now());
end $$;

revoke all on function app.current_year_id(), app.confirm_task(text, int, text, text), app.record_absence(uuid, date, text, text),
  app.assign_cover(uuid, uuid), app.log_alert_views(text[]), app.acknowledge_alert(text) from public, anon;
grant execute on function app.current_year_id(), app.confirm_task(text, int, text, text), app.record_absence(uuid, date, text, text),
  app.assign_cover(uuid, uuid), app.log_alert_views(text[]), app.acknowledge_alert(text) to authenticated;

-- Entry points for the app (the Data API publishes the public schema); the checks are in app.*.
create or replace function public.confirm_task(p_building text, p_task int, p_slot text, p_note text default null)
returns timestamptz language sql security invoker set search_path = '' as $$ select app.confirm_task(p_building, p_task, p_slot, p_note) $$;
create or replace function public.record_absence(p_staff uuid, p_date date, p_building text, p_reason text)
returns uuid language sql security invoker set search_path = '' as $$ select app.record_absence(p_staff, p_date, p_building, p_reason) $$;
create or replace function public.assign_cover(p_absence uuid, p_cover uuid)
returns void language sql security invoker set search_path = '' as $$ select app.assign_cover(p_absence, p_cover) $$;
create or replace function public.log_alert_views(p_keys text[])
returns void language sql security invoker set search_path = '' as $$ select app.log_alert_views(p_keys) $$;
create or replace function public.acknowledge_alert(p_key text)
returns void language sql security invoker set search_path = '' as $$ select app.acknowledge_alert(p_key) $$;
revoke all on function public.confirm_task(text, int, text, text), public.record_absence(uuid, date, text, text),
  public.assign_cover(uuid, uuid), public.log_alert_views(text[]), public.acknowledge_alert(text) from public, anon;
grant execute on function public.confirm_task(text, int, text, text), public.record_absence(uuid, date, text, text),
  public.assign_cover(uuid, uuid), public.log_alert_views(text[]), public.acknowledge_alert(text) to authenticated;
