-- NVS Counselling App: students, guardians and bus routes, build step 5.
-- The student record is school-wide (every department will use it). Loaded and kept up to date
-- from 00-FRM-06 NVS Student, Guardian and Bus Import Workbook (src/lib/students/) and in the
-- app. Student numbers are made by the app; no ID (CPR) numbers are kept.

-- ---------------------------------------------------------------------------
-- Permissions (generated list: supabase/reference/roles.sql)
-- ---------------------------------------------------------------------------
insert into public.role_actions (role_code, action) values
  ('REGISTRATION', 'students.manage'), ('REGISTRATION', 'students.read'), ('REGISTRATION', 'guardians.read'),
  ('CLASSERA_ADMIN', 'students.manage'), ('CLASSERA_ADMIN', 'students.read'), ('CLASSERA_ADMIN', 'guardians.read'),
  ('PRINCIPAL', 'students.read'), ('PRINCIPAL', 'guardians.read'),
  ('HEAD_SCO', 'students.read'), ('HEAD_SCO', 'guardians.read'),
  ('BUILDING_SUPERVISOR', 'students.read'), ('BUILDING_SUPERVISOR', 'guardians.read'),
  ('COVER_1', 'students.read'), ('COVER_1', 'guardians.read'),
  ('COVER_2', 'students.read'), ('COVER_2', 'guardians.read'),
  ('COVER_3', 'students.read'), ('COVER_3', 'guardians.read'),
  ('SOCIAL_COUNSELLOR', 'students.read'), ('SOCIAL_COUNSELLOR', 'guardians.read'),
  ('RECEPTION', 'students.read'), ('RECEPTION', 'guardians.read')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create sequence public.student_no_seq;

create table public.students (
  id         uuid primary key default gen_random_uuid(),
  student_no text not null unique default ('S' || lpad(nextval('public.student_no_seq')::text, 5, '0'))
             check (student_no ~ '^S[0-9]{5,}$'),
  name_en    text not null check (length(name_en) between 1 and 120 and name_en !~ '[0-9]{9}'),
  name_ar    text not null check (length(name_ar) between 1 and 120 and name_ar !~ '[0-9]{9}'),
  created_at timestamptz not null default now(),
  created_by uuid references public.staff (id) on delete set null default app.current_staff_id(),
  updated_at timestamptz not null default now()
);
create index students_created_by_idx on public.students (created_by);

create table public.bus_routes (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  code             text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{0,11}$'),
  name_en          text not null check (length(name_en) between 1 and 120),
  name_ar          text not null check (length(name_ar) between 1 and 120),
  notes            text check (length(notes) <= 500),
  unique (academic_year_id, code)
);

-- One per student per year: the class, bus and status that year.
create table public.student_enrolments (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  student_id       uuid not null references public.students (id) on delete cascade,
  class_code       text not null,
  bus              boolean not null default false,
  route_code       text,
  status           text not null default 'enrolled' check (status in ('enrolled', 'left')),
  left_on          date,
  updated_at       timestamptz not null default now(),
  unique (academic_year_id, student_id),
  check ((status = 'left') = (left_on is not null)),
  check (not bus or route_code is not null),
  -- A class with students cannot be removed (see app.class_keeps_students below).
  foreign key (academic_year_id, class_code) references public.classes (academic_year_id, code) on update cascade,
  foreign key (academic_year_id, route_code) references public.bus_routes (academic_year_id, code) on update cascade
);
create index student_enrolments_student_idx on public.student_enrolments (student_id);
create index student_enrolments_class_idx on public.student_enrolments (academic_year_id, class_code);
create index student_enrolments_route_idx on public.student_enrolments (academic_year_id, route_code);

-- A guardian is one person (name and phone); siblings share them.
create table public.guardians (
  id    uuid primary key default gen_random_uuid(),
  name  text not null check (length(name) between 1 and 120 and name !~ '[0-9]{9}'),
  phone text not null check (phone ~ '^\+[0-9]{8,15}$')
);
create unique index guardians_person_idx on public.guardians ((lower(name)), phone);

create table public.student_guardians (
  student_id  uuid not null references public.students (id) on delete cascade,
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  position    smallint not null check (position between 1 and 3),
  relation    text not null check (relation in ('Father', 'Mother', 'Other relative', 'Other guardian')),
  may_collect boolean not null default false,
  primary key (student_id, position),
  unique (student_id, guardian_id)
);
create index student_guardians_guardian_idx on public.student_guardians (guardian_id);

-- Uploaded files, checked (preview) then applied. The file itself is not kept.
create table public.student_import_batches (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  created_by       uuid references public.staff (id) on delete set null default app.current_staff_id(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  file_name        text not null check (length(file_name) <= 200),
  file_sha256      text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  status           text not null default 'preview' check (status in ('preview', 'applied')),
  has_errors       boolean not null,
  issues           jsonb not null default '[]',
  data             jsonb,
  -- The students' state when the file was checked (last audit entry); apply refuses if it moved.
  stamp            bigint,
  applied_at       timestamptz,
  applied_by       uuid references public.staff (id) on delete set null,
  summary          jsonb
);
create index student_import_batches_created_idx on public.student_import_batches (created_at desc);
create index student_import_batches_year_idx on public.student_import_batches (academic_year_id);
create index student_import_batches_by_idx on public.student_import_batches (created_by);
create index student_import_batches_applied_by_idx on public.student_import_batches (applied_by);

-- ---------------------------------------------------------------------------
-- Helpers for the access rules
-- ---------------------------------------------------------------------------
-- The student is in the current year in a building where the person may do the action.
create or replace function app.student_visible(p_student uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_enrolments e
    join public.classes c on c.academic_year_id = e.academic_year_id and c.code = e.class_code
    where e.student_id = p_student and e.academic_year_id = app.current_year_id()
      and app.can(p_action, c.building_code)
  )
$$;

create or replace function app.class_building(p_year uuid, p_class text) returns text
language sql stable security definer set search_path = '' as $$
  select building_code from public.classes where academic_year_id = p_year and code = p_class
$$;

create or replace function app.student_data_stamp() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(max(id), 0) from public.audit_log
  where entity in ('students', 'student_enrolments', 'guardians', 'student_guardians', 'bus_routes')
$$;
create index if not exists audit_log_entity_idx on public.audit_log (entity, id);

alter table public.student_import_batches alter column stamp set default app.student_data_stamp();

-- ---------------------------------------------------------------------------
-- Access rules: reads by policy; every write goes through the functions below.
-- ---------------------------------------------------------------------------
alter table public.students               enable row level security;
alter table public.bus_routes             enable row level security;
alter table public.student_enrolments     enable row level security;
alter table public.guardians              enable row level security;
alter table public.student_guardians      enable row level security;
alter table public.student_import_batches enable row level security;
revoke all on public.students, public.bus_routes, public.student_enrolments, public.guardians,
  public.student_guardians, public.student_import_batches from anon, authenticated;
revoke all on sequence public.student_no_seq from anon, authenticated;
grant select on public.students, public.bus_routes, public.student_enrolments, public.guardians,
  public.student_guardians, public.student_import_batches to authenticated;
grant insert on public.student_import_batches to authenticated;

create policy "student managers, and staff of the student's building, read students" on public.students
  for select to authenticated
  using ((select app.can('students.manage')) or app.student_visible(id, 'students.read'));
create policy "student managers, and staff of the class's building, read enrolments" on public.student_enrolments
  for select to authenticated
  using (
    (select app.can('students.manage'))
    or (academic_year_id = (select app.current_year_id())
        and app.can('students.read', app.class_building(academic_year_id, class_code)))
  );
create policy "active staff read bus routes" on public.bus_routes
  for select to authenticated using ((select app.is_active_staff()));
create policy "student managers, and staff allowed guardian details, read guardian links" on public.student_guardians
  for select to authenticated
  using ((select app.can('students.manage')) or app.student_visible(student_id, 'guardians.read'));
create policy "student managers, and staff allowed guardian details, read guardians" on public.guardians
  for select to authenticated
  using (
    (select app.can('students.manage'))
    or exists (select 1 from public.student_guardians sg
               where sg.guardian_id = guardians.id and app.student_visible(sg.student_id, 'guardians.read'))
  );
create policy "student managers read uploads" on public.student_import_batches
  for select to authenticated using ((select app.can('students.manage')));
create policy "student managers add checked uploads" on public.student_import_batches
  for insert to authenticated
  with check (
    (select app.can('students.manage'))
    and academic_year_id = (select app.current_year_id())
    and status = 'preview' and applied_at is null and applied_by is null and summary is null
    and created_by = (select app.current_staff_id())
    and stamp = (select app.student_data_stamp())
  );

create trigger students_audit after insert or update or delete on public.students
  for each row execute function app.audit_change();
create trigger bus_routes_audit after insert or update or delete on public.bus_routes
  for each row execute function app.audit_change();
create trigger student_enrolments_audit after insert or update or delete on public.student_enrolments
  for each row execute function app.audit_change();
create trigger guardians_audit after insert or update or delete on public.guardians
  for each row execute function app.audit_change();

-- student_guardians has no id column: its audit entry names the student and position.
create or replace function app.audit_student_guardian() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_staff_id, action, entity, entity_id, before, after)
  values (
    app.current_staff_id(), lower(tg_op), tg_table_name,
    coalesce(new.student_id, old.student_id)::text || ':' || coalesce(new.position, old.position)::text,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;
create trigger student_guardians_audit after insert or update or delete on public.student_guardians
  for each row execute function app.audit_student_guardian();

-- A year import must not remove a class that still has students (clear message instead of a
-- foreign key error; also covers a removed building, whose classes go with it).
create or replace function app.class_keeps_students() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.student_enrolments
             where academic_year_id = old.academic_year_id and class_code = old.code) then
    raise exception 'class_has_students' using errcode = 'P0001', detail = old.code;
  end if;
  return old;
end $$;
create trigger classes_keep_students before delete on public.classes
  for each row execute function app.class_keeps_students();

-- For the Year setup check: classes of a year that have students.
create or replace function app.classes_with_students(p_year uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.can('setup.import') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  return array(select distinct class_code from public.student_enrolments where academic_year_id = p_year order by 1);
end $$;

-- ---------------------------------------------------------------------------
-- Writing one student (shared by the upload and the student page)
-- r: {nameEn, nameAr, classCode, bus, routeCode, status, leftOn, guardians: [{name, relation, phone, mayCollect}]}
-- Rows are only touched when something changes, so the audit log shows real changes only.
-- ---------------------------------------------------------------------------
create or replace function app.write_student(p_year uuid, p_student uuid, r jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid := p_student;
  v_name_en text := nullif(trim(r->>'nameEn'), '');
  v_name_ar text := nullif(trim(r->>'nameAr'), '');
  v_class  text := upper(nullif(trim(r->>'classCode'), ''));
  v_bus    boolean := coalesce((r->>'bus')::boolean, false);
  v_route  text := upper(nullif(trim(r->>'routeCode'), ''));
  v_status text := coalesce(r->>'status', 'enrolled');
  v_wanted jsonb;
  v_left   date := case when coalesce(r->>'status', 'enrolled') = 'left' then (r->>'leftOn')::date end;
begin
  if v_name_en is null or v_name_ar is null then raise exception 'name_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.classes where academic_year_id = p_year and code = v_class) then
    raise exception 'class_unknown' using errcode = 'P0001';
  end if;
  if v_bus and v_route is null then raise exception 'route_required' using errcode = 'P0001'; end if;
  if v_route is not null and not exists (select 1 from public.bus_routes where academic_year_id = p_year and code = v_route) then
    raise exception 'route_unknown' using errcode = 'P0001';
  end if;
  if v_status = 'left' and v_left is null then raise exception 'date_required' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_to_recordset(coalesce(r->'guardians', '[]')) as g(name text, phone text)
             where nullif(trim(g.name), '') is null or nullif(trim(g.phone), '') is null) then
    raise exception 'guardian_incomplete' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_to_recordset(coalesce(r->'guardians', '[]')) as g(phone text) where g.phone !~ '^\+[0-9]{8,15}$') then
    raise exception 'phone_invalid' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.students (name_en, name_ar) values (v_name_en, v_name_ar) returning id into v_id;
  else
    update public.students set name_en = v_name_en, name_ar = v_name_ar, updated_at = now()
    where id = v_id and (name_en, name_ar) is distinct from (v_name_en, v_name_ar);
  end if;

  insert into public.student_enrolments (academic_year_id, student_id, class_code, bus, route_code, status, left_on)
  values (p_year, v_id, v_class, v_bus, v_route, v_status, v_left)
  on conflict (academic_year_id, student_id) do update
    set class_code = excluded.class_code, bus = excluded.bus, route_code = excluded.route_code,
        status = excluded.status, left_on = excluded.left_on, updated_at = now()
    where (public.student_enrolments.class_code, public.student_enrolments.bus, public.student_enrolments.route_code,
           public.student_enrolments.status, public.student_enrolments.left_on)
      is distinct from (excluded.class_code, excluded.bus, excluded.route_code, excluded.status, excluded.left_on);

  -- Guardians: the same name and phone is the same person.
  insert into public.guardians (name, phone)
  select trim(g.name), g.phone from jsonb_to_recordset(coalesce(r->'guardians', '[]')) as g(name text, phone text)
  on conflict ((lower(name)), phone) do nothing;

  -- The links wanted, with guardian ids: [{position, guardianId, relation, mayCollect}]
  select coalesce(jsonb_agg(jsonb_build_object('position', g.pos, 'guardianId', gd.id, 'relation', g.relation,
           'mayCollect', coalesce(g."mayCollect", false))), '[]')
  into v_wanted
  from rows from (jsonb_to_recordset(coalesce(r->'guardians', '[]'))
                  as (name text, relation text, phone text, "mayCollect" boolean)) with ordinality
       as g(name, relation, phone, "mayCollect", pos)
  join public.guardians gd on lower(gd.name) = lower(trim(g.name)) and gd.phone = g.phone
  where g.pos <= 3;

  delete from public.student_guardians sg
  where sg.student_id = v_id
    and not exists (select 1 from jsonb_to_recordset(v_wanted)
                      as w(position smallint, "guardianId" uuid, relation text, "mayCollect" boolean)
                    where w.position = sg.position and w."guardianId" = sg.guardian_id
                      and w.relation = sg.relation and w."mayCollect" = sg.may_collect);
  insert into public.student_guardians (student_id, guardian_id, position, relation, may_collect)
  select v_id, w."guardianId", w.position, w.relation, w."mayCollect"
  from jsonb_to_recordset(v_wanted) as w(position smallint, "guardianId" uuid, relation text, "mayCollect" boolean)
  where not exists (select 1 from public.student_guardians sg where sg.student_id = v_id and sg.position = w.position);

  delete from public.guardians gd where not exists (select 1 from public.student_guardians sg where sg.guardian_id = gd.id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Apply an upload (one transaction: all or nothing)
-- ---------------------------------------------------------------------------
create or replace function app.apply_student_import(p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b       public.student_import_batches;
  r       jsonb;
  v_id    uuid;
  v_added int := 0;
  v_rows  int := 0;
  v_summary jsonb;
begin
  if not app.can('students.manage') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  select * into b from public.student_import_batches where id = p_batch for update;
  if not found then raise exception 'batch_not_found' using errcode = 'P0002'; end if;
  if b.status <> 'preview' then raise exception 'batch_already_applied' using errcode = 'P0001'; end if;
  if b.has_errors or b.data is null then raise exception 'batch_has_errors' using errcode = 'P0001'; end if;
  if b.stamp is distinct from app.student_data_stamp() or b.academic_year_id is distinct from app.current_year_id() then
    raise exception 'batch_stale' using errcode = 'P0001';
  end if;

  insert into public.bus_routes (academic_year_id, code, name_en, name_ar, notes)
  select b.academic_year_id, upper(x.code), x."nameEn", x."nameAr", x.notes
  from jsonb_to_recordset(b.data->'routes') as x(code text, "nameEn" text, "nameAr" text, notes text)
  on conflict (academic_year_id, code) do update
    set name_en = excluded.name_en, name_ar = excluded.name_ar, notes = excluded.notes
    where (public.bus_routes.name_en, public.bus_routes.name_ar, public.bus_routes.notes)
      is distinct from (excluded.name_en, excluded.name_ar, excluded.notes);

  for r in select * from jsonb_array_elements(b.data->'students') loop
    v_rows := v_rows + 1;
    v_id := null;
    if nullif(r->>'no', '') is not null then
      select id into v_id from public.students where student_no = r->>'no';
      if v_id is null then raise exception 'batch_stale' using errcode = 'P0001'; end if;
    else
      v_added := v_added + 1;
    end if;
    perform app.write_student(b.academic_year_id, v_id, r);
  end loop;

  -- Routes left out of the file go, unless a student still uses them.
  delete from public.bus_routes br
  where br.academic_year_id = b.academic_year_id
    and not exists (select 1 from jsonb_array_elements(b.data->'routes') e where upper(e->>'code') = br.code)
    and not exists (select 1 from public.student_enrolments se where se.academic_year_id = br.academic_year_id and se.route_code = br.code);

  v_summary := jsonb_build_object('added', v_added, 'students', v_rows, 'routes', jsonb_array_length(b.data->'routes'));
  update public.student_import_batches
  set status = 'applied', applied_at = now(), applied_by = app.current_staff_id(), summary = v_summary
  where id = p_batch;
  insert into public.audit_log (actor_staff_id, action, entity, entity_id, after)
  values (app.current_staff_id(), 'apply_import', 'student_import_batch', p_batch::text, v_summary);
  return v_summary;
end $$;

-- A new admission (p_student_no null) or a change made on the student page.
create or replace function app.save_student(p_student_no text, p_data jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_id   uuid;
begin
  if not app.can('students.manage') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if v_year is null then raise exception 'no_year' using errcode = 'P0001'; end if;
  if p_student_no is not null then
    select id into v_id from public.students where student_no = p_student_no;
    if v_id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  end if;
  v_id := app.write_student(v_year, v_id, p_data);
  return (select student_no from public.students where id = v_id);
end $$;

revoke all on function app.student_visible(uuid, text), app.class_building(uuid, text), app.student_data_stamp(),
  app.classes_with_students(uuid), app.write_student(uuid, uuid, jsonb), app.apply_student_import(uuid),
  app.save_student(text, jsonb), app.audit_student_guardian(), app.class_keeps_students() from public, anon;
grant execute on function app.student_visible(uuid, text), app.class_building(uuid, text), app.student_data_stamp(),
  app.classes_with_students(uuid), app.apply_student_import(uuid), app.save_student(text, jsonb) to authenticated;
-- write_student has no permission check of its own: only the two functions above call it.
revoke all on function app.write_student(uuid, uuid, jsonb) from authenticated;

-- Entry points for the app (the Data API publishes the public schema); the checks are in app.*.
create or replace function public.apply_student_import(p_batch uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app.apply_student_import(p_batch) $$;
create or replace function public.save_student(p_student_no text, p_data jsonb) returns text
language sql security invoker set search_path = '' as $$ select app.save_student(p_student_no, p_data) $$;
create or replace function public.classes_with_students(p_year uuid) returns text[]
language sql security invoker set search_path = '' as $$ select app.classes_with_students(p_year) $$;
revoke all on function public.apply_student_import(uuid), public.save_student(text, jsonb),
  public.classes_with_students(uuid) from public, anon;
grant execute on function public.apply_student_import(uuid), public.save_student(text, jsonb),
  public.classes_with_students(uuid) to authenticated;
