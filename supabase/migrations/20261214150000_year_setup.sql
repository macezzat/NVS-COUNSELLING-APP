-- NVS Counselling App: year setup imported from the Annual Setup Workbook (00-FRM-03), build step 3.
-- Every table carries the academic year, so a new year needs no code change.
-- Setup tables are read by active staff and written only by app.apply_year_import (one transaction).

-- ---------------------------------------------------------------------------
-- Year: all key dates from sheet Year
-- ---------------------------------------------------------------------------
alter table public.academic_years
  add column admin_return date,
  add column t1_start     date,
  add column t1_end       date,
  add column t2_start     date,
  add column t2_end       date,
  add column staff_last   date,
  add column weekend_days smallint[] not null default '{5,6}' check (weekend_days <@ '{0,1,2,3,4,5,6}'),
  add column school_days  integer check (school_days >= 0),
  add column updated_at   timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- Setup tables
-- ---------------------------------------------------------------------------
create table public.calendar_entries (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  starts_on        date not null,
  ends_on          date not null,
  name_en          text not null,
  name_ar          text not null default '',
  kind             text not null,
  no_school        boolean not null,
  check (ends_on >= starts_on)
);
create index calendar_entries_year_idx on public.calendar_entries (academic_year_id, starts_on);

create table public.bell_events (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  code             text not null check (code ~ '^[A-Z0-9_]+$'),
  name_en          text not null,
  name_ar          text not null default '',
  time_a           time,
  time_b           time,
  primary key (academic_year_id, code)
);

create table public.buildings (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  code             text not null check (code ~ '^B[0-9]{1,2}$'),
  name             text not null,
  grades           text not null default '',
  schedule         text not null check (schedule in ('A', 'B', 'A+B')),
  has_bus          boolean not null,
  supervisor_name  text,
  counsellor_name  text,
  cleaner_name     text,
  primary key (academic_year_id, code)
);

create table public.classes (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null,
  code             text not null,
  grade            smallint not null check (grade between 1 and 12),
  building_code    text not null,
  room             text,
  schedule         text not null check (schedule in ('A', 'B')),
  students         integer check (students >= 0),
  class_teacher    text,
  unique (academic_year_id, code),
  foreign key (academic_year_id, building_code) references public.buildings (academic_year_id, code) on delete cascade
);

create table public.targets (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  code             text not null check (code ~ '^[A-Z0-9_]+$'),
  name_en          text not null,
  name_ar          text not null default '',
  value_text       text not null,
  value_number     numeric,
  primary key (academic_year_id, code)
);

create table public.routine_items (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  position         integer not null check (position > 0),
  action_en        text not null,
  action_ar        text not null default '',
  event_code       text not null,
  offset_minutes   integer not null,
  duration_minutes integer not null check (duration_minutes >= 0),
  applies_to       text not null check (applies_to in ('All', 'A', 'B', 'Bus')),
  recorded_in      text not null default '',
  primary key (academic_year_id, position),
  foreign key (academic_year_id, event_code) references public.bell_events (academic_year_id, code)
);

-- One upload of the workbook: what was read, what is wrong, and whether it was applied.
-- The file itself is not kept (name and SHA-256 fingerprint only).
create table public.import_batches (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  created_by  uuid references public.staff (id) on delete set null default app.current_staff_id(),
  file_name   text not null,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  year_name   text,
  status      text not null default 'preview' check (status in ('preview', 'applied')),
  has_errors  boolean not null,
  issues      jsonb not null default '[]',
  setup       jsonb,
  applied_at  timestamptz,
  applied_by  uuid references public.staff (id) on delete set null,
  summary     jsonb
);
create index import_batches_created_idx on public.import_batches (created_at desc);

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------
alter table public.calendar_entries enable row level security;
alter table public.bell_events      enable row level security;
alter table public.buildings        enable row level security;
alter table public.classes          enable row level security;
alter table public.targets          enable row level security;
alter table public.routine_items    enable row level security;
alter table public.import_batches   enable row level security;

revoke all on public.calendar_entries, public.bell_events, public.buildings, public.classes,
  public.targets, public.routine_items, public.import_batches from anon, authenticated;
grant select on public.calendar_entries, public.bell_events, public.buildings, public.classes,
  public.targets, public.routine_items to authenticated;
grant select, insert on public.import_batches to authenticated;

create policy "active staff read the calendar" on public.calendar_entries
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read bell times" on public.bell_events
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read buildings" on public.buildings
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read classes" on public.classes
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read targets" on public.targets
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read the routine" on public.routine_items
  for select to authenticated using ((select app.is_active_staff()));

create policy "importers read import batches" on public.import_batches
  for select to authenticated using ((select app.can('setup.import')));
create policy "importers add preview batches" on public.import_batches
  for insert to authenticated
  with check (
    (select app.can('setup.import'))
    and status = 'preview' and applied_at is null and applied_by is null and summary is null
    and created_by = (select app.current_staff_id())
  );

-- Year changes are audited like staff changes.
create trigger academic_years_audit after insert or update or delete on public.academic_years
  for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Apply an import (one transaction: all or nothing)
-- ---------------------------------------------------------------------------
create or replace function app.apply_year_import(p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b        public.import_batches;
  s        jsonb;
  y        jsonb;
  v_year   uuid;
  v_start  date;
  v_actor  uuid := app.current_staff_id();
  v_new_staff int := 0;
  v_added  int := 0;
  v_ended  int := 0;
begin
  if not app.can('setup.import') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  select * into b from public.import_batches where id = p_batch for update;
  if not found then raise exception 'batch_not_found' using errcode = 'P0002'; end if;
  if b.status <> 'preview' then raise exception 'batch_already_applied' using errcode = 'P0001'; end if;
  if b.has_errors or b.setup is null then raise exception 'batch_has_errors' using errcode = 'P0001'; end if;
  s := b.setup;
  y := s -> 'year';

  -- Year (matched by name; a new year is never made current here)
  insert into public.academic_years (name, admin_return, staff_return, first_day, t1_start, t1_end, t2_start, t2_end,
    last_day, staff_last, weekend_days, school_days, is_current)
  values (y->>'name', (y->>'adminReturn')::date, (y->>'staffReturn')::date, (y->>'firstDay')::date,
    (y->>'t1Start')::date, (y->>'t1End')::date, (y->>'t2Start')::date, (y->>'t2End')::date,
    (y->>'lastDay')::date, (y->>'staffLast')::date,
    array(select jsonb_array_elements_text(y->'weekendDays')::smallint), (y->>'schoolDays')::int, false)
  on conflict (name) do update set
    admin_return = excluded.admin_return, staff_return = excluded.staff_return, first_day = excluded.first_day,
    t1_start = excluded.t1_start, t1_end = excluded.t1_end, t2_start = excluded.t2_start, t2_end = excluded.t2_end,
    last_day = excluded.last_day, staff_last = excluded.staff_last, weekend_days = excluded.weekend_days,
    school_days = excluded.school_days, updated_at = now()
  returning id into v_year;

  -- Calendar, bell times, targets, routine: replaced as a whole
  delete from public.routine_items where academic_year_id = v_year;
  delete from public.calendar_entries where academic_year_id = v_year;
  delete from public.targets where academic_year_id = v_year;
  delete from public.bell_events where academic_year_id = v_year;

  insert into public.calendar_entries (academic_year_id, starts_on, ends_on, name_en, name_ar, kind, no_school)
  select v_year, x."from", x."to", x."nameEn", x."nameAr", x.kind, x."noSchool"
  from jsonb_to_recordset(s->'calendar') as x("from" date, "to" date, "nameEn" text, "nameAr" text, kind text, "noSchool" boolean);

  insert into public.bell_events (academic_year_id, code, name_en, name_ar, time_a, time_b)
  select v_year, x.code, x."nameEn", x."nameAr", x."timeA"::time, x."timeB"::time
  from jsonb_to_recordset(s->'bells') as x(code text, "nameEn" text, "nameAr" text, "timeA" text, "timeB" text);

  insert into public.targets (academic_year_id, code, name_en, name_ar, value_text, value_number)
  select v_year, x.code, x."nameEn", x."nameAr", x."valueText", x."valueNumber"
  from jsonb_to_recordset(s->'targets') as x(code text, "nameEn" text, "nameAr" text, "valueText" text, "valueNumber" numeric);

  -- Buildings and classes: updated in place (keys stay stable for records that point to them)
  insert into public.buildings (academic_year_id, code, name, grades, schedule, has_bus, supervisor_name, counsellor_name, cleaner_name)
  select v_year, x.code, x.name, x.grades, x.schedule, x."hasBus", x."supervisorName", x."counsellorName", x."cleanerName"
  from jsonb_to_recordset(s->'buildings') as x(code text, name text, grades text, schedule text, "hasBus" boolean,
    "supervisorName" text, "counsellorName" text, "cleanerName" text)
  on conflict (academic_year_id, code) do update set name = excluded.name, grades = excluded.grades,
    schedule = excluded.schedule, has_bus = excluded.has_bus, supervisor_name = excluded.supervisor_name,
    counsellor_name = excluded.counsellor_name, cleaner_name = excluded.cleaner_name;

  delete from public.classes c where c.academic_year_id = v_year
    and not exists (select 1 from jsonb_array_elements(s->'classes') e where e->>'code' = c.code);
  delete from public.buildings bd where bd.academic_year_id = v_year
    and not exists (select 1 from jsonb_array_elements(s->'buildings') e where e->>'code' = bd.code);

  insert into public.classes (academic_year_id, code, grade, building_code, room, schedule, students, class_teacher)
  select v_year, x.code, x.grade, x."buildingCode", x.room, x.schedule, x.students, x."classTeacher"
  from jsonb_to_recordset(s->'classes') as x(code text, grade smallint, "buildingCode" text, room text,
    schedule text, students int, "classTeacher" text)
  on conflict (academic_year_id, code) do update set grade = excluded.grade, building_code = excluded.building_code,
    room = excluded.room, schedule = excluded.schedule, students = excluded.students, class_teacher = excluded.class_teacher;

  insert into public.routine_items (academic_year_id, position, action_en, action_ar, event_code, offset_minutes,
    duration_minutes, applies_to, recorded_in)
  select v_year, x."order", x."actionEn", x."actionAr", x."eventCode", x."offsetMinutes", x."durationMinutes",
    x."appliesTo", x."recordedIn"
  from jsonb_to_recordset(s->'routine') as x("order" int, "actionEn" text, "actionAr" text, "eventCode" text,
    "offsetMinutes" int, "durationMinutes" int, "appliesTo" text, "recordedIn" text);

  -- People: new staff by email (existing staff keep their name and access state)
  insert into public.staff (email, name_en)
  select distinct on (lower(x.email)) lower(x.email), x.name
  from jsonb_to_recordset(s->'holders') as x(email text, name text)
  on conflict (email) do nothing;
  get diagnostics v_new_staff = row_count;

  -- Role assignments for this year start on staff return, or today if that has passed
  v_start := greatest((y->>'staffReturn')::date, app.school_today());

  -- A role (and building) the workbook names a holder for: other holders' open assignments end the day before
  with h as (
    select x."roleCode" as role_code, x."buildingCode" as building_code, lower(x.email) as email
    from jsonb_to_recordset(s->'holders') as x("roleCode" text, "buildingCode" text, email text)
  )
  update public.role_assignments ra
  set ends_on = greatest(v_start - 1, ra.starts_on - 1)
  from public.staff st
  where st.id = ra.staff_id
    and ra.academic_year_id = v_year
    and (ra.ends_on is null or ra.ends_on >= v_start)
    and exists (select 1 from h where h.role_code = ra.role_code and h.building_code is not distinct from ra.building_code)
    and not exists (select 1 from h where h.role_code = ra.role_code
                    and h.building_code is not distinct from ra.building_code and h.email = st.email);
  get diagnostics v_ended = row_count;

  insert into public.role_assignments (staff_id, role_code, building_code, academic_year_id, starts_on)
  select distinct st.id, x."roleCode", x."buildingCode", v_year, v_start
  from jsonb_to_recordset(s->'holders') as x("roleCode" text, "buildingCode" text, email text)
  join public.staff st on st.email = lower(x.email)
  where not exists (
    select 1 from public.role_assignments ra
    where ra.staff_id = st.id and ra.role_code = x."roleCode"
      and ra.building_code is not distinct from x."buildingCode"
      and ra.academic_year_id = v_year
      and (ra.ends_on is null or ra.ends_on >= v_start)
  );
  get diagnostics v_added = row_count;

  update public.import_batches set status = 'applied', applied_at = now(), applied_by = v_actor,
    summary = jsonb_build_object(
      'year', y->>'name',
      'calendar', jsonb_array_length(s->'calendar'),
      'bells', jsonb_array_length(s->'bells'),
      'buildings', jsonb_array_length(s->'buildings'),
      'classes', jsonb_array_length(s->'classes'),
      'targets', jsonb_array_length(s->'targets'),
      'routine', jsonb_array_length(s->'routine'),
      'newStaff', v_new_staff,
      'rolesAdded', v_added,
      'rolesEnded', v_ended)
  where id = p_batch;

  insert into public.audit_log (actor_staff_id, action, entity, entity_id, after)
  select v_actor, 'apply_import', 'import_batch', p_batch::text, summary from public.import_batches where id = p_batch;

  select summary into s from public.import_batches where id = p_batch;
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- Make a year the current year (year rollover)
-- ---------------------------------------------------------------------------
create or replace function app.make_year_current(p_year uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.can('setup.import') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if not exists (select 1 from public.academic_years where id = p_year) then
    raise exception 'year_not_found' using errcode = 'P0002';
  end if;
  -- Refuse to lock the person out: they must also be allowed to import in the new year.
  if not exists (
    select 1 from public.staff st
    join public.role_assignments ra on ra.staff_id = st.id and ra.academic_year_id = p_year
    join public.role_actions x on x.role_code = ra.role_code and x.action = 'setup.import'
    where st.id = app.current_staff_id() and ra.ends_on is null and ra.building_code is null
  ) then
    raise exception 'no_role_in_year' using errcode = 'P0001';
  end if;
  update public.academic_years set is_current = false, updated_at = now() where is_current and id <> p_year;
  update public.academic_years set is_current = true, updated_at = now() where id = p_year and not is_current;
end $$;

revoke all on function app.apply_year_import(uuid), app.make_year_current(uuid) from public, anon;
grant execute on function app.apply_year_import(uuid), app.make_year_current(uuid) to authenticated;

-- Entry points for the app (the Data API publishes the public schema only). They run as the
-- caller; the checks are inside the app functions.
create or replace function public.apply_year_import(p_batch uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app.apply_year_import(p_batch) $$;
create or replace function public.make_year_current(p_year uuid) returns void
language sql security invoker set search_path = '' as $$ select app.make_year_current(p_year) $$;
revoke all on function public.apply_year_import(uuid), public.make_year_current(uuid) from public, anon;
grant execute on function public.apply_year_import(uuid), public.make_year_current(uuid) to authenticated;
