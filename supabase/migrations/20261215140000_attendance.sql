-- NVS Counselling App: morning register, bus check, late arrivals, excused absence documents,
-- attendance checker report (build step 6). Decided by the Principal, 15 Dec 2026 (docs/DECISIONS.md).
-- Every table: RLS on, closed to anon, written only through app.* functions, audited.

-- ---------------------------------------------------------------------------
-- Roles and permissions (generated reference: supabase/reference/roles.sql)
-- ---------------------------------------------------------------------------
insert into public.roles (code, name_en, name_ar) values
  ('NURSE', 'School nurse', 'ممرض المدرسة'),
  ('CLINIC_HEAD', 'Head of the clinic', 'رئيس العيادة المدرسية')
on conflict (code) do update set name_en = excluded.name_en, name_ar = excluded.name_ar;

insert into public.role_actions (role_code, action) values
  ('PRINCIPAL', 'attendance.read'), ('PRINCIPAL', 'absencedocs.read'),
  ('HEAD_SCO', 'attendance.read'), ('HEAD_SCO', 'attendance.check'), ('HEAD_SCO', 'absencedocs.read'),
  ('BUILDING_SUPERVISOR', 'attendance.read'), ('BUILDING_SUPERVISOR', 'absencedocs.read'),
  ('COVER_1', 'attendance.read'), ('COVER_2', 'attendance.read'), ('COVER_3', 'attendance.read'),
  ('SOCIAL_COUNSELLOR', 'attendance.read'), ('SOCIAL_COUNSELLOR', 'absencedocs.read'),
  ('ATT_CHECKER', 'attendance.read'), ('ATT_CHECKER', 'attendance.check'), ('ATT_CHECKER', 'absencedocs.read'),
  ('ATT_CHECKER', 'students.read'),
  ('BUS_COLLECTOR', 'bus.confirm'), ('BUS_COLLECTOR', 'students.read'),
  ('NURSE', 'absencedocs.read'), ('CLINIC_HEAD', 'absencedocs.read')
on conflict do nothing;

-- Alert keys: a second alert at the same level gets a letter (task 22: 7:55 reminder, 8:00 alert).
alter table public.alert_receipts drop constraint if exists alert_receipts_alert_key_check;
alter table public.alert_receipts add constraint alert_receipts_alert_key_check
  check (alert_key ~ '^\d{4}-\d{2}-\d{2}\|B[0-9]{1,2}\|[0-9]{1,2}\|([A-Z0-9_]+(:[AB])?)?\|L[1-4][a-z]?$');

-- ---------------------------------------------------------------------------
-- Duty rotas (sheet Duty Schedules of the Annual Setup Workbook v0.3)
-- ---------------------------------------------------------------------------
create table public.duty_assignments (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  duty             text not null check (duty in ('LATE_GATE', 'EARLY_LEAVE')),
  weekday          smallint not null check (weekday between 0 and 6),
  staff_id         uuid not null references public.staff (id) on delete cascade,
  unique (academic_year_id, duty, weekday, staff_id)
);
create index duty_assignments_staff_idx on public.duty_assignments (staff_id);

-- Written with the year import: the rota is replaced as a whole when an import is applied.
create or replace function app.apply_duties() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid;
begin
  if new.status = 'applied' and old.status = 'preview' and new.setup is not null then
    select id into v_year from public.academic_years where name = new.setup->'year'->>'name';
    delete from public.duty_assignments where academic_year_id = v_year;
    insert into public.duty_assignments (academic_year_id, duty, weekday, staff_id)
    select distinct v_year, x.duty, x.weekday, st.id
    from jsonb_to_recordset(coalesce(new.setup->'duties', '[]')) as x(duty text, weekday smallint, email text)
    join public.staff st on st.email = lower(x.email);
  end if;
  return null;
end $$;
create trigger import_batches_apply_duties after update on public.import_batches
  for each row execute function app.apply_duties();

-- On duty today (Bahrain date), in the current year.
create or replace function app.on_duty(p_duty text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.duty_assignments d
    join public.staff s on s.id = d.staff_id and s.active and s.auth_user_id = auth.uid()
    where d.academic_year_id = app.current_year_id() and d.duty = p_duty
      and d.weekday = extract(dow from app.school_today())::int
  )
$$;

-- ---------------------------------------------------------------------------
-- Time helpers: bell times per schedule (A or B) and school days
-- ---------------------------------------------------------------------------
create or replace function app.bell_time(p_year uuid, p_code text, p_schedule text) returns time
language sql stable security definer set search_path = '' as $$
  select case when p_schedule = 'B' then time_b else time_a end
  from public.bell_events where academic_year_id = p_year and code = p_code
$$;

create or replace function app.school_now() returns time
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Bahrain')::time
$$;

create or replace function app.is_school_day(p_year uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.academic_years y
    where y.id = p_year and p_date between y.first_day and y.last_day
      and not (extract(dow from p_date)::smallint = any (y.weekend_days))
  ) and not exists (
    select 1 from public.calendar_entries c
    where c.academic_year_id = p_year and c.no_school and p_date between c.starts_on and c.ends_on
  )
$$;

-- The building of a student's class this year.
create or replace function app.student_building(p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.building_code from public.student_enrolments e
  join public.classes c on c.academic_year_id = e.academic_year_id and c.code = e.class_code
  where e.student_id = p_student and e.academic_year_id = app.current_year_id()
$$;

-- Who may record a late arrival: today's gate duty (any building) or the register taker of the building.
create or replace function app.late_recorder(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.on_duty('LATE_GATE') or app.can('attendance.take', app.student_building(p_student))
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.attendance_registers (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  class_code       text not null,
  completed_at     timestamptz,
  completed_by     uuid references public.staff (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (academic_year_id, on_date, class_code),
  foreign key (academic_year_id, class_code) references public.classes (academic_year_id, code) on update cascade
);
create index attendance_registers_date_idx on public.attendance_registers (on_date);
create index attendance_registers_completed_by_idx on public.attendance_registers (completed_by);

create table public.late_arrivals (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  student_id       uuid not null references public.students (id) on delete cascade,
  arrived_at       time not null,
  reason_code      text not null check (reason_code in ('TRAFFIC', 'HOME', 'APPOINTMENT', 'BUS_LATE', 'FAMILY', 'OTHER')),
  reason_text      text check (length(reason_text) <= 300),
  brought_by       text not null check (length(brought_by) between 1 and 120),
  parent_informed  boolean not null,
  previous_status  text,
  recorded_at      timestamptz not null default now(),
  recorded_by      uuid references public.staff (id) on delete set null,
  cancelled_at     timestamptz,
  cancelled_by     uuid references public.staff (id) on delete set null,
  cancel_reason    text check (length(cancel_reason) <= 300),
  check (reason_code <> 'OTHER' or length(trim(reason_text)) > 0),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index late_arrivals_once_idx on public.late_arrivals (student_id, on_date) where cancelled_at is null;
create index late_arrivals_date_idx on public.late_arrivals (on_date);
create index late_arrivals_recorded_by_idx on public.late_arrivals (recorded_by);
create index late_arrivals_cancelled_by_idx on public.late_arrivals (cancelled_by);
create index late_arrivals_year_idx on public.late_arrivals (academic_year_id);

create table public.absence_documents (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  student_id       uuid not null references public.students (id) on delete cascade,
  covers_from      date not null,
  covers_to        date not null,
  doc_type         text not null check (doc_type in ('medical', 'official', 'other')),
  storage_path     text not null unique,
  file_name        text not null check (length(file_name) <= 200),
  content_type     text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  uploaded_at      timestamptz not null default now(),
  uploaded_by      uuid references public.staff (id) on delete set null,
  check (covers_to >= covers_from)
);
create index absence_documents_student_idx on public.absence_documents (student_id);
create index absence_documents_year_idx on public.absence_documents (academic_year_id);
create index absence_documents_by_idx on public.absence_documents (uploaded_by);

create table public.attendance_entries (
  id              uuid primary key default gen_random_uuid(),
  register_id     uuid not null references public.attendance_registers (id) on delete cascade,
  student_id      uuid not null references public.students (id) on delete cascade,
  status          text not null check (status in ('present', 'absent', 'late', 'excused', 'left_early')),
  excuse_reason   text check (length(excuse_reason) <= 300),
  document_id     uuid references public.absence_documents (id) on delete set null,
  late_arrival_id uuid references public.late_arrivals (id) on delete set null,
  change_reason   text check (length(change_reason) <= 300),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.staff (id) on delete set null,
  unique (register_id, student_id),
  check (status <> 'excused' or length(trim(excuse_reason)) > 0),
  check (status <> 'late' or late_arrival_id is not null)
);
create index attendance_entries_student_idx on public.attendance_entries (student_id);
create index attendance_entries_document_idx on public.attendance_entries (document_id);
create index attendance_entries_late_idx on public.attendance_entries (late_arrival_id);
create index attendance_entries_updated_by_idx on public.attendance_entries (updated_by);

create table public.bus_checks (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  building_code    text not null,
  completed_at     timestamptz,
  completed_by     uuid references public.staff (id) on delete set null,
  confirmed_at     timestamptz,
  confirmed_by     uuid references public.staff (id) on delete set null,
  unique (academic_year_id, on_date, building_code),
  foreign key (academic_year_id, building_code) references public.buildings (academic_year_id, code) on update cascade
);
create index bus_checks_completed_by_idx on public.bus_checks (completed_by);
create index bus_checks_confirmed_by_idx on public.bus_checks (confirmed_by);

create table public.attendance_reports (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  reported_at      timestamptz not null default now(),
  reported_by      uuid references public.staff (id) on delete set null,
  unique (academic_year_id, on_date)
);
create index attendance_reports_by_idx on public.attendance_reports (reported_by);

create or replace function app.register_building(p_register uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.building_code from public.attendance_registers r
  join public.classes c on c.academic_year_id = r.academic_year_id and c.code = r.class_code
  where r.id = p_register
$$;

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------
alter table public.duty_assignments     enable row level security;
alter table public.attendance_registers enable row level security;
alter table public.attendance_entries   enable row level security;
alter table public.late_arrivals        enable row level security;
alter table public.absence_documents    enable row level security;
alter table public.bus_checks           enable row level security;
alter table public.attendance_reports   enable row level security;
revoke all on public.duty_assignments, public.attendance_registers, public.attendance_entries, public.late_arrivals,
  public.absence_documents, public.bus_checks, public.attendance_reports from anon, authenticated;
grant select on public.duty_assignments, public.attendance_registers, public.attendance_entries, public.late_arrivals,
  public.absence_documents, public.bus_checks, public.attendance_reports to authenticated;

create policy "active staff read duty rotas" on public.duty_assignments
  for select to authenticated using ((select app.is_active_staff()));

create policy "attendance staff of the building read registers" on public.attendance_registers
  for select to authenticated
  using (
    (select app.can('attendance.check'))
    or app.can('attendance.read', app.class_building(academic_year_id, class_code))
    or app.can('attendance.take', app.class_building(academic_year_id, class_code))
  );
create policy "attendance staff of the building read register entries" on public.attendance_entries
  for select to authenticated
  using (
    (select app.can('attendance.check'))
    or app.can('attendance.read', app.register_building(register_id))
    or app.can('attendance.take', app.register_building(register_id))
  );
create policy "attendance staff and today's gate duty read late arrivals" on public.late_arrivals
  for select to authenticated
  using (
    (select app.can('attendance.check'))
    or app.can('attendance.read', app.student_building(student_id))
    or app.can('attendance.take', app.student_building(student_id))
    or (on_date = app.school_today() and (select app.on_duty('LATE_GATE')))
  );
create policy "attendance staff of the building read document records" on public.absence_documents
  for select to authenticated
  using (
    (select app.can('attendance.check'))
    or app.can('absencedocs.read', app.student_building(student_id))
    or app.can('attendance.take', app.student_building(student_id))
  );
create policy "attendance staff and the bus roster collector read bus checks" on public.bus_checks
  for select to authenticated
  using (
    (select app.can('attendance.check')) or (select app.can('bus.confirm'))
    or app.can('attendance.read', building_code) or app.can('attendance.take', building_code)
  );
create policy "school-wide attendance staff read reports" on public.attendance_reports
  for select to authenticated using ((select app.can('attendance.read')));

-- Gate duty finds students by name and class (no guardians); the nurse and clinic head see the
-- students whose documents they may open.
create policy "today's gate duty reads students" on public.students
  for select to authenticated using ((select app.on_duty('LATE_GATE')) and app.student_building(id) is not null);
create policy "today's gate duty reads enrolments" on public.student_enrolments
  for select to authenticated
  using (academic_year_id = (select app.current_year_id()) and (select app.on_duty('LATE_GATE')));
create policy "document readers read the students concerned" on public.students
  for select to authenticated
  using (exists (select 1 from public.absence_documents d where d.student_id = students.id
                 and app.can('absencedocs.read', app.student_building(d.student_id))));
create policy "document readers read the enrolments concerned" on public.student_enrolments
  for select to authenticated
  using (academic_year_id = (select app.current_year_id())
         and exists (select 1 from public.absence_documents d where d.student_id = student_enrolments.student_id
                     and app.can('absencedocs.read', app.class_building(student_enrolments.academic_year_id, student_enrolments.class_code))));

create trigger duty_assignments_audit after insert or update or delete on public.duty_assignments
  for each row execute function app.audit_change();
create trigger attendance_registers_audit after insert or update or delete on public.attendance_registers
  for each row execute function app.audit_change();
create trigger attendance_entries_audit after insert or update or delete on public.attendance_entries
  for each row execute function app.audit_change();
create trigger late_arrivals_audit after insert or update or delete on public.late_arrivals
  for each row execute function app.audit_change();
create trigger absence_documents_audit after insert or update or delete on public.absence_documents
  for each row execute function app.audit_change();
create trigger bus_checks_audit after insert or update or delete on public.bus_checks
  for each row execute function app.audit_change();
create trigger attendance_reports_audit after insert or update or delete on public.attendance_reports
  for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Documents: private storage bucket; files are opened through short-lived signed links
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('absence-documents', 'absence-documents', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path: <year id>/<student id>/<random>.<ext>
create or replace function app.document_student(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create or replace function app.document_recorded(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.absence_documents where storage_path = p_name)
$$;

create policy "register takers upload absence documents" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'absence-documents'
    and app.document_student(name) is not null
    and split_part(name, '/', 1) = (select app.current_year_id())::text
    and ((select app.can('attendance.check')) or app.can('attendance.take', app.student_building(app.document_student(name))))
  );
create policy "approved roles open absence documents" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'absence-documents'
    and app.can('absencedocs.read', app.student_building(app.document_student(name)))
  );
-- Only to clean up a file whose record could not be saved; recorded documents cannot be deleted.
create policy "uploaders remove files without a record" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'absence-documents' and owner_id = (select auth.uid())::text
    and not app.document_recorded(name)
  );

-- ---------------------------------------------------------------------------
-- Writing the register
-- ---------------------------------------------------------------------------

-- Register of a class and date, made when first needed.
create or replace function app.register_for(p_year uuid, p_class text, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select id into v_id from public.attendance_registers
  where academic_year_id = p_year and class_code = p_class and on_date = p_date;
  if v_id is null then
    insert into public.attendance_registers (academic_year_id, on_date, class_code) values (p_year, p_date, p_class)
    on conflict (academic_year_id, on_date, class_code) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.attendance_registers
      where academic_year_id = p_year and class_code = p_class and on_date = p_date;
    end if;
  end if;
  return v_id;
end $$;

-- Who may write a class's register on a date, and whether a change needs a reason.
-- Today: register takers of the building from ASM_END (7:30); after ATT_DEADLINE a change needs a reason.
-- A past day: the building's register taker, the attendance checker or the Head of Office, always with a reason.
create or replace function app.register_rules(p_year uuid, p_class text, p_date date, out v_building text, out v_reason_needed boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_schedule text;
  v_open     time;
  v_deadline time;
begin
  select building_code, schedule into v_building, v_schedule from public.classes where academic_year_id = p_year and code = p_class;
  if v_building is null then raise exception 'class_unknown' using errcode = 'P0001'; end if;
  if not (app.can('attendance.check') or app.can('attendance.take', v_building)) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if p_date > app.school_today() then raise exception 'date_future' using errcode = 'P0001'; end if;
  if not app.is_school_day(p_year, p_date) then raise exception 'not_school_day' using errcode = 'P0001'; end if;
  if p_date < app.school_today() then
    v_reason_needed := true;
    return;
  end if;
  v_open := app.bell_time(p_year, 'ASM_END', v_schedule);
  if v_open is not null and app.school_now() < v_open then
    raise exception 'register_not_open' using errcode = 'P0001';
  end if;
  v_deadline := app.bell_time(p_year, 'ATT_DEADLINE', v_schedule);
  -- The whole minute of the deadline still counts as on time, as in the app.
  v_reason_needed := v_deadline is not null and app.school_now() >= v_deadline + interval '1 minute';
end $$;

-- Writes entries ([{student, status, reason}]) into a class register. Late and left early entries are
-- set by their own records and are not changed here. Returns the number of entries changed.
create or replace function app.write_entries(p_year uuid, p_class text, p_date date, p_entries jsonb, p_change_reason text)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_rules    record;
  v_register uuid;
  e          record;
  v_old      public.attendance_entries;
  v_changed  int := 0;
  v_reason   text := nullif(trim(p_change_reason), '');
begin
  select * into v_rules from app.register_rules(p_year, p_class, p_date);
  v_register := app.register_for(p_year, p_class, p_date);
  for e in
    select x.student, x.status, nullif(trim(x.reason), '') as reason
    from jsonb_to_recordset(coalesce(p_entries, '[]')) as x(student uuid, status text, reason text)
  loop
    if e.status not in ('present', 'absent', 'excused') then raise exception 'status_invalid' using errcode = 'P0001'; end if;
    if e.status = 'excused' and e.reason is null then raise exception 'excuse_reason_required' using errcode = 'P0001'; end if;
    if not exists (
      select 1 from public.student_enrolments se
      where se.academic_year_id = p_year and se.student_id = e.student and se.class_code = p_class
        and (se.status = 'enrolled' or se.left_on > p_date)
    ) then
      raise exception 'student_not_in_class' using errcode = 'P0001';
    end if;
    select * into v_old from public.attendance_entries where register_id = v_register and student_id = e.student;
    if v_old.id is not null and v_old.status in ('late', 'left_early') then continue; end if;
    if v_old.id is not null and v_old.status = e.status and v_old.excuse_reason is not distinct from e.reason then continue; end if;
    -- A change to an entry already taken, after the deadline or on a past day, needs a reason.
    if v_rules.v_reason_needed and v_reason is null and (v_old.id is not null or p_date < app.school_today()) then
      raise exception 'change_reason_required' using errcode = 'P0001';
    end if;
    -- A document already uploaded for these dates is attached to an excused entry.
    insert into public.attendance_entries (register_id, student_id, status, excuse_reason, document_id, change_reason, updated_by)
    values (v_register, e.student, e.status, case when e.status = 'excused' then e.reason end,
            case when e.status = 'excused' then (
              select d.id from public.absence_documents d
              where d.academic_year_id = p_year and d.student_id = e.student and p_date between d.covers_from and d.covers_to
              order by d.uploaded_at desc limit 1) end,
            case when v_rules.v_reason_needed then v_reason end, app.current_staff_id())
    on conflict (register_id, student_id) do update
      set status = excluded.status, excuse_reason = excluded.excuse_reason, document_id = excluded.document_id,
          change_reason = excluded.change_reason, updated_at = now(), updated_by = excluded.updated_by;
    v_changed := v_changed + 1;
  end loop;
  return v_changed;
end $$;

-- Save a class register; p_complete marks it taken (everyone not marked is Present).
create or replace function app.save_register(p_class text, p_date date, p_entries jsonb, p_complete boolean, p_change_reason text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_year     uuid := app.current_year_id();
  v_register uuid;
  v_at       timestamptz;
begin
  if v_year is null then raise exception 'no_year' using errcode = 'P0001'; end if;
  perform app.write_entries(v_year, upper(p_class), p_date, p_entries, p_change_reason);
  v_register := app.register_for(v_year, upper(p_class), p_date);
  if p_complete then
    if p_date < app.school_today() and nullif(trim(p_change_reason), '') is null
      and exists (select 1 from public.attendance_registers where id = v_register and completed_at is null) then
      raise exception 'change_reason_required' using errcode = 'P0001';
    end if;
    insert into public.attendance_entries (register_id, student_id, status, updated_by)
    select v_register, se.student_id, 'present', app.current_staff_id()
    from public.student_enrolments se
    where se.academic_year_id = v_year and se.class_code = upper(p_class)
      and (se.status = 'enrolled' or se.left_on > p_date)
    on conflict (register_id, student_id) do nothing;
    update public.attendance_registers set completed_at = now(), completed_by = app.current_staff_id()
    where id = v_register and completed_at is null;
  end if;
  select completed_at into v_at from public.attendance_registers where id = v_register;
  return v_at;
end $$;

-- Bus students first (task 20): marks for the building's bus students (today only), then "complete".
create or replace function app.save_bus_check(p_building text, p_entries jsonb, p_complete boolean)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
  c       record;
  v_at    timestamptz;
begin
  if v_year is null then raise exception 'no_year' using errcode = 'P0001'; end if;
  if not app.can('attendance.take', p_building) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not exists (select 1 from public.buildings where academic_year_id = v_year and code = p_building and has_bus) then
    raise exception 'no_bus_students' using errcode = 'P0001';
  end if;
  -- Only bus students of this building.
  if exists (
    select 1 from jsonb_to_recordset(coalesce(p_entries, '[]')) as x(student uuid)
    where not exists (
      select 1 from public.student_enrolments se
      join public.classes cl on cl.academic_year_id = se.academic_year_id and cl.code = se.class_code
      where se.academic_year_id = v_year and se.student_id = x.student and se.bus and se.status = 'enrolled'
        and cl.building_code = p_building)
  ) then
    raise exception 'not_a_bus_student' using errcode = 'P0001';
  end if;
  for c in
    select se.class_code, jsonb_agg(x.e) as entries
    from jsonb_array_elements(coalesce(p_entries, '[]')) as x(e)
    join public.student_enrolments se on se.academic_year_id = v_year and se.student_id = (x.e->>'student')::uuid
    group by se.class_code
  loop
    perform app.write_entries(v_year, c.class_code, v_today, c.entries, null);
  end loop;
  insert into public.bus_checks (academic_year_id, on_date, building_code) values (v_year, v_today, p_building)
  on conflict (academic_year_id, on_date, building_code) do nothing;
  if p_complete then
    -- Every bus student must have a mark first.
    if exists (
      select 1 from public.student_enrolments se
      join public.classes cl on cl.academic_year_id = se.academic_year_id and cl.code = se.class_code
      where se.academic_year_id = v_year and se.bus and se.status = 'enrolled' and cl.building_code = p_building
        and not exists (
          select 1 from public.attendance_entries ae
          join public.attendance_registers r on r.id = ae.register_id
          where ae.student_id = se.student_id and r.academic_year_id = v_year and r.on_date = v_today)
    ) then
      raise exception 'bus_students_unmarked' using errcode = 'P0001';
    end if;
    update public.bus_checks set completed_at = now(), completed_by = app.current_staff_id()
    where academic_year_id = v_year and on_date = v_today and building_code = p_building and completed_at is null;
  end if;
  select completed_at into v_at from public.bus_checks
  where academic_year_id = v_year and on_date = v_today and building_code = p_building;
  return v_at;
end $$;

create or replace function app.confirm_bus_roster(p_building text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  if not app.can('bus.confirm') then raise exception 'not_authorised' using errcode = '42501'; end if;
  update public.bus_checks set confirmed_at = coalesce(confirmed_at, now()), confirmed_by = coalesce(confirmed_by, app.current_staff_id())
  where academic_year_id = app.current_year_id() and on_date = app.school_today() and building_code = p_building
    and completed_at is not null
  returning confirmed_at into v_at;
  if v_at is null then raise exception 'bus_check_open' using errcode = 'P0001'; end if;
  return v_at;
end $$;

-- ---------------------------------------------------------------------------
-- Late arrivals (today only); the register shows Late with the time
-- ---------------------------------------------------------------------------
create or replace function app.record_late_arrival(p_student uuid, p_arrived time, p_reason text, p_reason_text text,
  p_brought_by text, p_parent_informed boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year     uuid := app.current_year_id();
  v_today    date := app.school_today();
  v_class    text;
  v_schedule text;
  v_start    time;
  v_register uuid;
  v_prev     text;
  v_id       uuid;
begin
  if v_year is null then raise exception 'no_year' using errcode = 'P0001'; end if;
  if not app.late_recorder(p_student) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select se.class_code, cl.schedule into v_class, v_schedule
  from public.student_enrolments se
  join public.classes cl on cl.academic_year_id = se.academic_year_id and cl.code = se.class_code
  where se.academic_year_id = v_year and se.student_id = p_student and se.status = 'enrolled';
  if v_class is null then raise exception 'student_not_enrolled' using errcode = 'P0001'; end if;
  if not app.is_school_day(v_year, v_today) then raise exception 'not_school_day' using errcode = 'P0001'; end if;
  v_start := app.bell_time(v_year, 'ASM_START', v_schedule);
  if p_arrived is null or p_arrived > app.school_now() then raise exception 'time_invalid' using errcode = 'P0001'; end if;
  if v_start is not null and p_arrived <= v_start then raise exception 'not_late' using errcode = 'P0001'; end if;
  if coalesce(trim(p_brought_by), '') = '' then raise exception 'brought_by_required' using errcode = 'P0001'; end if;
  if p_reason = 'OTHER' and coalesce(trim(p_reason_text), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.late_arrivals where student_id = p_student and on_date = v_today and cancelled_at is null) then
    raise exception 'already_recorded' using errcode = 'P0001';
  end if;

  v_register := app.register_for(v_year, v_class, v_today);
  select status into v_prev from public.attendance_entries where register_id = v_register and student_id = p_student;
  insert into public.late_arrivals (academic_year_id, on_date, student_id, arrived_at, reason_code, reason_text, brought_by,
    parent_informed, previous_status, recorded_by)
  values (v_year, v_today, p_student, date_trunc('minute', p_arrived::interval)::time, p_reason, nullif(trim(p_reason_text), ''),
    trim(p_brought_by), coalesce(p_parent_informed, false), v_prev, app.current_staff_id())
  returning id into v_id;
  insert into public.attendance_entries (register_id, student_id, status, late_arrival_id, updated_by)
  values (v_register, p_student, 'late', v_id, app.current_staff_id())
  on conflict (register_id, student_id) do update
    set status = 'late', late_arrival_id = v_id, -- excuse and document stay, in case the late arrival is cancelled
        updated_at = now(), updated_by = excluded.updated_by;
  return v_id;
end $$;

-- Cancel a late arrival recorded by mistake (today, with a reason): the entry goes back to what it was.
create or replace function app.cancel_late_arrival(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.late_arrivals;
begin
  select * into l from public.late_arrivals where id = p_id and cancelled_at is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not (app.late_recorder(l.student_id) or app.can('attendance.check')) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if l.on_date <> app.school_today() then raise exception 'date_passed' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  update public.late_arrivals set cancelled_at = now(), cancelled_by = app.current_staff_id(), cancel_reason = trim(p_reason)
  where id = p_id;
  if l.previous_status is null then
    delete from public.attendance_entries where late_arrival_id = p_id;
  else
    update public.attendance_entries set status = l.previous_status, late_arrival_id = null,
      change_reason = trim(p_reason), updated_at = now(), updated_by = app.current_staff_id()
    where late_arrival_id = p_id;
  end if;
end $$;

-- Guardians' names for the "who brought the student" list (no phone numbers).
create or replace function app.late_guardians(p_student uuid)
returns table (guardian_no smallint, name text, relation text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.late_recorder(p_student) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select sg.position, g.name, sg.relation from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id
    where sg.student_id = p_student order by sg.position;
end $$;

-- ---------------------------------------------------------------------------
-- Excused absence documents
-- ---------------------------------------------------------------------------
-- Record an uploaded file and attach it to the student's excused entries in the dates it covers.
create or replace function app.add_absence_document(p_student uuid, p_from date, p_to date, p_type text, p_path text,
  p_file_name text, p_content_type text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_id   uuid;
begin
  if not (app.can('attendance.check') or app.can('attendance.take', app.student_building(p_student))) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if app.document_student(p_path) is distinct from p_student or split_part(p_path, '/', 1) <> v_year::text then
    raise exception 'path_invalid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'absence-documents' and name = p_path) then
    raise exception 'file_missing' using errcode = 'P0001';
  end if;
  if p_to < p_from or not exists (select 1 from public.academic_years y where y.id = v_year and p_from >= y.first_day and p_to <= y.last_day) then raise exception 'dates_invalid' using errcode = 'P0001'; end if;
  insert into public.absence_documents (academic_year_id, student_id, covers_from, covers_to, doc_type, storage_path,
    file_name, content_type, uploaded_by)
  values (v_year, p_student, p_from, p_to, p_type, p_path, left(p_file_name, 200), p_content_type, app.current_staff_id())
  returning id into v_id;
  update public.attendance_entries ae set document_id = v_id, updated_at = now(), updated_by = app.current_staff_id()
  from public.attendance_registers r
  where r.id = ae.register_id and r.academic_year_id = v_year and ae.student_id = p_student
    and ae.status = 'excused' and r.on_date between p_from and p_to;
  return v_id;
end $$;

-- Every opening of a document is logged (the signed link is made after this succeeds).
create or replace function app.log_document_view(p_document uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  d public.absence_documents;
begin
  select * into d from public.absence_documents where id = p_document;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not app.can('absencedocs.read', app.student_building(d.student_id)) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_staff_id, action, entity, entity_id)
  values (app.current_staff_id(), 'view', 'absence_documents', p_document::text);
  return d.storage_path;
end $$;

-- ---------------------------------------------------------------------------
-- Attendance checker: progress per building, and the report to the Head of Office
-- ---------------------------------------------------------------------------
-- Counts only (no names), for the control engine and the checker's dashboard; active staff.
create or replace function app.attendance_progress(p_date date)
returns table (building_code text, classes int, completed int, last_completed_at timestamptz,
  bus_students int, bus_completed_at timestamptz, bus_confirmed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    with cls as (
      select c.building_code, c.code from public.classes c
      where c.academic_year_id = v_year
        and exists (select 1 from public.student_enrolments se where se.academic_year_id = v_year and se.class_code = c.code
                    and (se.status = 'enrolled' or se.left_on > p_date))
    )
    select b.code,
      (select count(*)::int from cls where cls.building_code = b.code),
      (select count(*)::int from cls join public.attendance_registers r on r.academic_year_id = v_year and r.class_code = cls.code
         and r.on_date = p_date and r.completed_at is not null where cls.building_code = b.code),
      (select max(r.completed_at) from cls join public.attendance_registers r on r.academic_year_id = v_year and r.class_code = cls.code
         and r.on_date = p_date where cls.building_code = b.code),
      (select count(*)::int from public.student_enrolments se join public.classes c on c.academic_year_id = se.academic_year_id
         and c.code = se.class_code where se.academic_year_id = v_year and se.bus and se.status = 'enrolled' and c.building_code = b.code),
      bc.completed_at, bc.confirmed_at
    from public.buildings b
    left join public.bus_checks bc on bc.academic_year_id = v_year and bc.building_code = b.code and bc.on_date = p_date
    where b.academic_year_id = v_year
    order by b.code;
end $$;

create or replace function app.report_attendance() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  if not app.can('attendance.check') then raise exception 'not_authorised' using errcode = '42501'; end if;
  insert into public.attendance_reports (academic_year_id, on_date, reported_by)
  values (app.current_year_id(), app.school_today(), app.current_staff_id())
  on conflict (academic_year_id, on_date) do nothing;
  select reported_at into v_at from public.attendance_reports
  where academic_year_id = app.current_year_id() and on_date = app.school_today();
  return v_at;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.apply_duties(), app.on_duty(text), app.bell_time(uuid, text, text), app.school_now(),
  app.is_school_day(uuid, date), app.student_building(uuid), app.late_recorder(uuid), app.register_building(uuid),
  app.document_student(text), app.document_recorded(text), app.register_for(uuid, text, date), app.register_rules(uuid, text, date),
  app.write_entries(uuid, text, date, jsonb, text), app.save_register(text, date, jsonb, boolean, text),
  app.save_bus_check(text, jsonb, boolean), app.confirm_bus_roster(text),
  app.record_late_arrival(uuid, time, text, text, text, boolean), app.cancel_late_arrival(uuid, text),
  app.late_guardians(uuid), app.add_absence_document(uuid, date, date, text, text, text, text),
  app.log_document_view(uuid), app.attendance_progress(date), app.report_attendance() from public, anon;
-- Used inside access rules.
grant execute on function app.on_duty(text), app.student_building(uuid), app.late_recorder(uuid),
  app.register_building(uuid), app.document_student(text), app.document_recorded(text) to authenticated;
-- Called through the public wrappers below.
grant execute on function app.save_register(text, date, jsonb, boolean, text), app.save_bus_check(text, jsonb, boolean),
  app.confirm_bus_roster(text), app.record_late_arrival(uuid, time, text, text, text, boolean),
  app.cancel_late_arrival(uuid, text), app.late_guardians(uuid),
  app.add_absence_document(uuid, date, date, text, text, text, text), app.log_document_view(uuid),
  app.attendance_progress(date), app.report_attendance() to authenticated;

create or replace function public.save_register(p_class text, p_date date, p_entries jsonb, p_complete boolean, p_change_reason text)
returns timestamptz language sql security invoker set search_path = '' as $$
  select app.save_register(p_class, p_date, p_entries, p_complete, p_change_reason) $$;
create or replace function public.save_bus_check(p_building text, p_entries jsonb, p_complete boolean)
returns timestamptz language sql security invoker set search_path = '' as $$
  select app.save_bus_check(p_building, p_entries, p_complete) $$;
create or replace function public.confirm_bus_roster(p_building text)
returns timestamptz language sql security invoker set search_path = '' as $$ select app.confirm_bus_roster(p_building) $$;
create or replace function public.record_late_arrival(p_student uuid, p_arrived time, p_reason text, p_reason_text text,
  p_brought_by text, p_parent_informed boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select app.record_late_arrival(p_student, p_arrived, p_reason, p_reason_text, p_brought_by, p_parent_informed) $$;
create or replace function public.cancel_late_arrival(p_id uuid, p_reason text)
returns void language sql security invoker set search_path = '' as $$ select app.cancel_late_arrival(p_id, p_reason) $$;
create or replace function public.late_guardians(p_student uuid)
returns table (guardian_no smallint, name text, relation text) language sql security invoker set search_path = '' as $$
  select * from app.late_guardians(p_student) $$;
create or replace function public.add_absence_document(p_student uuid, p_from date, p_to date, p_type text, p_path text,
  p_file_name text, p_content_type text)
returns uuid language sql security invoker set search_path = '' as $$
  select app.add_absence_document(p_student, p_from, p_to, p_type, p_path, p_file_name, p_content_type) $$;
create or replace function public.log_document_view(p_document uuid)
returns text language sql security invoker set search_path = '' as $$ select app.log_document_view(p_document) $$;
create or replace function public.attendance_progress(p_date date)
returns table (building_code text, classes int, completed int, last_completed_at timestamptz,
  bus_students int, bus_completed_at timestamptz, bus_confirmed_at timestamptz)
language sql security invoker set search_path = '' as $$ select * from app.attendance_progress(p_date) $$;
create or replace function public.report_attendance()
returns timestamptz language sql security invoker set search_path = '' as $$ select app.report_attendance() $$;

revoke all on function public.save_register(text, date, jsonb, boolean, text), public.save_bus_check(text, jsonb, boolean),
  public.confirm_bus_roster(text), public.record_late_arrival(uuid, time, text, text, text, boolean),
  public.cancel_late_arrival(uuid, text), public.late_guardians(uuid),
  public.add_absence_document(uuid, date, date, text, text, text, text), public.log_document_view(uuid),
  public.attendance_progress(date), public.report_attendance() from public, anon;
grant execute on function public.save_register(text, date, jsonb, boolean, text), public.save_bus_check(text, jsonb, boolean),
  public.confirm_bus_roster(text), public.record_late_arrival(uuid, time, text, text, text, boolean),
  public.cancel_late_arrival(uuid, text), public.late_guardians(uuid),
  public.add_absence_document(uuid, date, date, text, text, text, text), public.log_document_view(uuid),
  public.attendance_progress(date), public.report_attendance() to authenticated;

-- Today's absent bus students by building and route, for the bus roster collector (names and
-- classes only: no reasons, no documents).
create or replace function app.bus_absentees()
returns table (building_code text, student_no text, name_en text, name_ar text, class_code text, route_code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.can('bus.confirm') or app.can('attendance.check') or app.can('attendance.read')) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  return query
    select c.building_code, s.student_no, s.name_en, s.name_ar, se.class_code, se.route_code
    from public.attendance_entries ae
    join public.attendance_registers r on r.id = ae.register_id
    join public.student_enrolments se on se.academic_year_id = r.academic_year_id and se.student_id = ae.student_id
    join public.classes c on c.academic_year_id = se.academic_year_id and c.code = se.class_code
    join public.students s on s.id = ae.student_id
    where r.academic_year_id = app.current_year_id() and r.on_date = app.school_today()
      and ae.status in ('absent', 'excused') and se.bus and se.status = 'enrolled'
    order by c.building_code, se.route_code, se.class_code, s.name_en;
end $$;
revoke all on function app.bus_absentees() from public, anon;
grant execute on function app.bus_absentees() to authenticated;
create or replace function public.bus_absentees()
returns table (building_code text, student_no text, name_en text, name_ar text, class_code text, route_code text)
language sql stable security invoker set search_path = '' as $$ select * from app.bus_absentees() $$;
revoke all on function public.bus_absentees() from public, anon;
grant execute on function public.bus_absentees() to authenticated;
