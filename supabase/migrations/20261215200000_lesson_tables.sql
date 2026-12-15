-- NVS Counselling App: departments, class timetable, lesson attendance and the students missing from a
-- lesson (build step 8, part A): tables and access rules. Functions: 20261215201000_lesson_functions.sql.
-- Decided by the Principal, 15 Dec 2026 (docs/DECISIONS.md). The morning register stays the official
-- record: nothing here writes to it. Every table: RLS on, closed to anon, written only through app.* functions.

-- ---------------------------------------------------------------------------
-- Roles and permissions (generated reference: supabase/reference/roles.sql)
-- ---------------------------------------------------------------------------
insert into public.roles (code, name_en, name_ar) values
  ('HOD', 'Head of department', 'رئيس القسم'),
  ('VICE_PRINCIPAL', 'Vice Principal', 'نائب المدير')
on conflict (code) do update set name_en = excluded.name_en, name_ar = excluded.name_ar;

insert into public.role_actions (role_code, action) values
  ('TEACHER', 'lessons.take'),
  ('PRINCIPAL', 'lessons.read'),
  ('HEAD_SCO', 'lessons.read'), ('HEAD_SCO', 'lessons.check'), ('HEAD_SCO', 'timetable.manage'),
  ('BUILDING_SUPERVISOR', 'lessons.read'), ('BUILDING_SUPERVISOR', 'lessons.check'),
  ('COVER_1', 'lessons.read'), ('COVER_1', 'lessons.check'),
  ('COVER_2', 'lessons.read'), ('COVER_2', 'lessons.check'),
  ('COVER_3', 'lessons.read'), ('COVER_3', 'lessons.check'),
  ('SOCIAL_COUNSELLOR', 'lessons.read'), ('SOCIAL_COUNSELLOR', 'lessons.check'),
  ('CLASSERA_ADMIN', 'timetable.manage'), ('TIMETABLER', 'timetable.manage')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Departments, teachers and subjects (sheets of the Annual Setup Workbook v0.5)
-- ---------------------------------------------------------------------------
create table public.departments (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  code             text not null check (code ~ '^[A-Z0-9_]{2,12}$'),
  name_en          text not null,
  name_ar          text not null default '',
  senior_staff_id  uuid references public.staff (id) on delete set null,
  primary key (academic_year_id, code)
);
create index departments_senior_idx on public.departments (senior_staff_id);

create table public.department_heads (
  academic_year_id uuid not null,
  department_code  text not null,
  staff_id         uuid not null references public.staff (id) on delete cascade,
  grades           smallint[] not null default '{}',   -- empty = all grades
  primary key (academic_year_id, department_code, staff_id),
  foreign key (academic_year_id, department_code) references public.departments (academic_year_id, code) on delete cascade
);
create index department_heads_staff_idx on public.department_heads (staff_id);

create table public.subjects (
  academic_year_id uuid not null,
  code             text not null check (code ~ '^[A-Z0-9_]{2,12}$'),
  name_en          text not null,
  name_ar          text not null default '',
  department_code  text not null,
  timetable_names  text[] not null default '{}',
  primary key (academic_year_id, code),
  foreign key (academic_year_id, department_code) references public.departments (academic_year_id, code)
);
create index subjects_department_idx on public.subjects (academic_year_id, department_code);

create table public.teachers (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  staff_id         uuid not null references public.staff (id) on delete cascade,
  departments      text[] not null default '{}',
  timetable_name   text not null default '',
  primary key (academic_year_id, staff_id)
);
create index teachers_staff_idx on public.teachers (staff_id);

-- ---------------------------------------------------------------------------
-- The class timetable: one per start date; the latest one that has started applies
-- ---------------------------------------------------------------------------
create table public.timetables (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  valid_from       date not null,
  source           text not null check (source in ('asc', 'workbook')),
  file_name        text not null check (length(file_name) <= 200),
  applied_at       timestamptz not null default now(),
  applied_by       uuid references public.staff (id) on delete set null,
  unique (academic_year_id, valid_from)
);
create index timetables_applied_by_idx on public.timetables (applied_by);

create table public.timetable_lessons (
  id               uuid primary key default gen_random_uuid(),
  timetable_id     uuid not null references public.timetables (id) on delete cascade,
  academic_year_id uuid not null,
  class_code       text not null,
  weekday          smallint not null check (weekday between 0 and 6),
  period           smallint not null check (period between 1 and 12),
  group_code       text not null default '' check (length(group_code) <= 30),
  subject_code     text not null,
  room             text check (length(room) <= 100),
  unique (timetable_id, class_code, weekday, period, group_code),
  foreign key (academic_year_id, class_code) references public.classes (academic_year_id, code) on update cascade on delete cascade,
  foreign key (academic_year_id, subject_code) references public.subjects (academic_year_id, code) on update cascade
);
create index timetable_lessons_day_idx on public.timetable_lessons (timetable_id, weekday);
create index timetable_lessons_class_idx on public.timetable_lessons (academic_year_id, class_code);
create index timetable_lessons_subject_idx on public.timetable_lessons (academic_year_id, subject_code);

create table public.timetable_lesson_teachers (
  lesson_id uuid not null references public.timetable_lessons (id) on delete cascade,
  staff_id  uuid not null references public.staff (id) on delete cascade,
  primary key (lesson_id, staff_id)
);
create index timetable_lesson_teachers_staff_idx on public.timetable_lesson_teachers (staff_id);

create table public.timetable_import_batches (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  created_by       uuid references public.staff (id) on delete set null default app.current_staff_id(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  file_name        text not null check (length(file_name) <= 200),
  file_sha256      text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  source           text not null check (source in ('asc', 'workbook')),
  valid_from       date not null,
  status           text not null default 'preview' check (status in ('preview', 'applied')),
  has_errors       boolean not null,
  issues           jsonb not null default '[]',
  data             jsonb,
  applied_at       timestamptz,
  applied_by       uuid references public.staff (id) on delete set null,
  summary          jsonb
);
create index timetable_import_batches_created_idx on public.timetable_import_batches (created_at desc);
create index timetable_import_batches_year_idx on public.timetable_import_batches (academic_year_id);
create index timetable_import_batches_by_idx on public.timetable_import_batches (created_by);
create index timetable_import_batches_applied_by_idx on public.timetable_import_batches (applied_by);

-- Students of a class split into groups (by subject and group, so a new timetable keeps them).
create table public.lesson_group_members (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null,
  class_code       text not null,
  subject_code     text not null,
  group_code       text not null check (length(group_code) between 1 and 30),
  student_id       uuid not null references public.students (id) on delete cascade,
  unique (academic_year_id, class_code, subject_code, group_code, student_id),
  foreign key (academic_year_id, class_code) references public.classes (academic_year_id, code) on update cascade on delete cascade,
  foreign key (academic_year_id, subject_code) references public.subjects (academic_year_id, code) on update cascade on delete cascade
);
create index lesson_group_members_student_idx on public.lesson_group_members (student_id);
create index lesson_group_members_subject_idx on public.lesson_group_members (academic_year_id, subject_code);

-- ---------------------------------------------------------------------------
-- Lesson attendance. A register is kept by class, date, period and group, so a new timetable
-- never changes what was recorded. A student without an entry was present.
-- ---------------------------------------------------------------------------
create table public.lesson_covers (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  class_code       text not null,
  period           smallint not null,
  group_code       text not null default '',
  staff_id         uuid not null references public.staff (id) on delete cascade,
  started_at       timestamptz not null default now(),
  unique (academic_year_id, on_date, class_code, period, group_code, staff_id)
);
create index lesson_covers_staff_idx on public.lesson_covers (staff_id);

create table public.lesson_registers (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null,
  on_date          date not null,
  class_code       text not null,
  period           smallint not null,
  group_code       text not null default '',
  subject_code     text not null,
  taken_by         uuid references public.staff (id) on delete set null,
  is_cover         boolean not null,
  saved_at         timestamptz not null default now(),
  -- Reason when first saved after the end of the lesson.
  late_reason      text check (length(late_reason) <= 300),
  change_reason    text check (length(change_reason) <= 300),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.staff (id) on delete set null,
  unique (academic_year_id, on_date, class_code, period, group_code),
  foreign key (academic_year_id, class_code) references public.classes (academic_year_id, code) on update cascade,
  foreign key (academic_year_id, subject_code) references public.subjects (academic_year_id, code) on update cascade
);
create index lesson_registers_date_idx on public.lesson_registers (on_date);
create index lesson_registers_class_idx on public.lesson_registers (academic_year_id, class_code);
create index lesson_registers_subject_idx on public.lesson_registers (academic_year_id, subject_code);
create index lesson_registers_taken_by_idx on public.lesson_registers (taken_by);
create index lesson_registers_updated_by_idx on public.lesson_registers (updated_by);

create table public.lesson_entries (
  id           uuid primary key default gen_random_uuid(),
  register_id  uuid not null references public.lesson_registers (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  status       text not null check (status in ('present', 'absent', 'late')),
  minutes_late smallint check (minutes_late between 1 and 240),
  -- A reason that excuses the lateness.
  reason       text check (length(reason) <= 300),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.staff (id) on delete set null,
  unique (register_id, student_id),
  check ((status = 'late') = (minutes_late is not null)),
  check (status = 'late' or reason is null)
);
create index lesson_entries_student_idx on public.lesson_entries (student_id);
create index lesson_entries_updated_by_idx on public.lesson_entries (updated_by);

-- A student about whom the lesson and the morning register disagree.
create table public.lesson_checks (
  id           uuid primary key default gen_random_uuid(),
  register_id  uuid not null references public.lesson_registers (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  kind         text not null check (kind in ('missing', 'register')),
  opened_at    timestamptz not null default now(),
  -- The disagreement went away by itself (a mark was corrected) before anyone recorded a result.
  withdrawn_at timestamptz,
  result       text check (result in ('in_class', 'clinic', 'counsellor', 'activity', 'left', 'skipped', 'not_found', 'lesson_wrong')),
  result_note  text check (length(result_note) <= 300),
  result_at    timestamptz,
  result_by    uuid references public.staff (id) on delete set null,
  unique (register_id, student_id, kind),
  check ((result is null) = (result_at is null)),
  check (result is null or withdrawn_at is null),
  check (result is null or (kind = 'register') = (result = 'lesson_wrong'))
);
create index lesson_checks_student_idx on public.lesson_checks (student_id);
create index lesson_checks_result_by_idx on public.lesson_checks (result_by);

-- ---------------------------------------------------------------------------
-- Helpers for the access rules
-- ---------------------------------------------------------------------------
create or replace function app.timetable_on(p_year uuid, p_date date) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.timetables where academic_year_id = p_year and valid_from <= p_date
  order by valid_from desc limit 1
$$;

-- The signed-in teacher's lesson: on the timetable that day, or a lesson being covered today.
create or replace function app.is_my_lesson(p_year uuid, p_date date, p_class text, p_period int, p_group text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can('lessons.take') and (
    exists (
      select 1 from public.timetable_lessons l
      join public.timetable_lesson_teachers t on t.lesson_id = l.id and t.staff_id = app.current_staff_id()
      where l.timetable_id = app.timetable_on(p_year, p_date) and l.weekday = extract(dow from p_date)::int
        and l.class_code = p_class and l.period = p_period and l.group_code = p_group
    ) or (p_date = app.school_today() and exists (
      select 1 from public.lesson_covers c
      where c.academic_year_id = p_year and c.on_date = p_date and c.class_code = p_class and c.period = p_period
        and c.group_code = p_group and c.staff_id = app.current_staff_id()
    ))
  )
$$;

create or replace function app.lesson_visible(p_register uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lesson_registers r where r.id = p_register
      and (app.can('lessons.read', app.class_building(r.academic_year_id, r.class_code))
           or app.is_my_lesson(r.academic_year_id, r.on_date, r.class_code, r.period, r.group_code))
  )
$$;

create or replace function app.lesson_check_building(p_register uuid) returns text
language sql stable security definer set search_path = '' as $$
  select app.class_building(academic_year_id, class_code) from public.lesson_registers where id = p_register
$$;

revoke all on function app.timetable_on(uuid, date), app.is_my_lesson(uuid, date, text, int, text), app.lesson_visible(uuid),
  app.lesson_check_building(uuid) from public, anon;
grant execute on function app.is_my_lesson(uuid, date, text, int, text), app.lesson_visible(uuid), app.lesson_check_building(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['departments', 'department_heads', 'subjects', 'teachers', 'timetables', 'timetable_lessons',
    'timetable_lesson_teachers', 'timetable_import_batches', 'lesson_group_members', 'lesson_covers', 'lesson_registers',
    'lesson_entries', 'lesson_checks']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert on public.timetable_import_batches to authenticated;

-- The organisation and the timetable hold no student data.
create policy "active staff read departments" on public.departments
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read department heads" on public.department_heads
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read subjects" on public.subjects
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read teachers" on public.teachers
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read timetables" on public.timetables
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read timetable lessons" on public.timetable_lessons
  for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read lesson teachers" on public.timetable_lesson_teachers
  for select to authenticated using ((select app.is_active_staff()));

create policy "timetable managers read uploads" on public.timetable_import_batches
  for select to authenticated using ((select app.can('timetable.manage')));
create policy "timetable managers add checked uploads" on public.timetable_import_batches
  for insert to authenticated
  with check (
    (select app.can('timetable.manage'))
    and academic_year_id = (select app.current_year_id())
    and status = 'preview' and applied_at is null and applied_by is null and summary is null
    and created_by = (select app.current_staff_id())
  );

create policy "staff of the building read lesson groups" on public.lesson_group_members
  for select to authenticated using (app.can('lessons.read', app.class_building(academic_year_id, class_code)));
create policy "the covering teacher and staff of the building read covers" on public.lesson_covers
  for select to authenticated
  using (staff_id = (select app.current_staff_id()) or app.can('lessons.read', app.class_building(academic_year_id, class_code)));
create policy "lesson teachers and staff of the building read registers" on public.lesson_registers
  for select to authenticated
  using (app.can('lessons.read', app.class_building(academic_year_id, class_code))
         or app.is_my_lesson(academic_year_id, on_date, class_code, period, group_code));
create policy "lesson teachers and staff of the building read entries" on public.lesson_entries
  for select to authenticated using (app.lesson_visible(register_id));
-- What was found out about a student is for the supervisor, the counsellor and the heads, not the teacher.
create policy "staff of the building read missing-student checks" on public.lesson_checks
  for select to authenticated using (app.can('lessons.read', app.lesson_check_building(register_id)));

create trigger timetables_audit after insert or update or delete on public.timetables
  for each row execute function app.audit_change();
create trigger lesson_group_members_audit after insert or update or delete on public.lesson_group_members
  for each row execute function app.audit_change();
create trigger lesson_covers_audit after insert or update or delete on public.lesson_covers
  for each row execute function app.audit_change();
create trigger lesson_registers_audit after insert or update or delete on public.lesson_registers
  for each row execute function app.audit_change();
create trigger lesson_entries_audit after insert or update or delete on public.lesson_entries
  for each row execute function app.audit_change();
create trigger lesson_checks_audit after insert or update or delete on public.lesson_checks
  for each row execute function app.audit_change();
