-- NVS Counselling App: lessons not recorded, warnings, teacher absences, notices and lateness marks
-- (build step 8, part B): tables and access rules. Functions: 20261216081000_lesson_follow_up_functions.sql.
-- Decided by the Principal, 15 Dec 2026 (docs/DECISIONS.md). Every table: RLS on, closed to anon,
-- written only through app.* functions and the scheduled job.

insert into public.role_actions (role_code, action) values
  ('HOD', 'department.read'), ('VICE_PRINCIPAL', 'department.read'),
  ('PRINCIPAL', 'warnings.read'), ('HEAD_SCO', 'warnings.read'),
  ('HR_HEAD', 'warnings.hr')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Teacher absences (the substitutions officer): that day's lessons are excused
-- ---------------------------------------------------------------------------
create table public.teacher_absences (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  staff_id         uuid not null references public.staff (id) on delete cascade,
  on_date          date not null,
  reason           text not null check (length(reason) between 1 and 300),
  recorded_by      uuid references public.staff (id) on delete set null,
  recorded_at      timestamptz not null default now(),
  unique (staff_id, on_date)
);
create index teacher_absences_day_idx on public.teacher_absences (academic_year_id, on_date);
create index teacher_absences_recorded_by_idx on public.teacher_absences (recorded_by);

-- ---------------------------------------------------------------------------
-- Days and weeks the job has closed, and the lessons nobody recorded
-- ---------------------------------------------------------------------------
create table public.lesson_days_closed (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  closed_at        timestamptz not null default now(),
  week_closed_at   timestamptz,   -- on the last school day of a week: weekly lists and warnings sent
  primary key (academic_year_id, on_date)
);

-- Kept as they were on the day: a later timetable or class change does not alter them.
create table public.missed_lessons (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  class_code       text not null,
  grade            smallint not null,
  building_code    text not null,
  period           smallint not null,
  group_code       text not null default '',
  subject_code     text not null,
  department_code  text not null,
  -- missed: a teacher was there to record it; uncovered: every teacher absent, or no teacher named.
  kind             text not null check (kind in ('missed', 'uncovered')),
  created_at       timestamptz not null default now(),
  unique (academic_year_id, on_date, class_code, period, group_code)
);
create index missed_lessons_date_idx on public.missed_lessons (on_date);

create table public.duty_warnings (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  staff_id         uuid not null references public.staff (id) on delete cascade,
  week_start       date not null,
  lessons          smallint not null check (lessons > 0),
  level            smallint not null check (level between 1 and 4),
  department_code  text not null,
  grade            smallint,
  issuer_role      text not null check (issuer_role in ('HOD', 'VICE_PRINCIPAL', 'PRINCIPAL', 'HR_HEAD')),
  issuer_id        uuid references public.staff (id) on delete set null,
  issued_at        timestamptz not null default now(),
  -- The teacher's explanation (level 1), corrective plan (level 2) or comments.
  reply            text check (length(reply) <= 2000),
  reply_at         timestamptz,
  outcome          text check (outcome in ('reviewed', 'follow_up', 'written_warning', 'hr_referral')),
  outcome_text     text check (length(outcome_text) <= 2000),
  outcome_at       timestamptz,
  outcome_by       uuid references public.staff (id) on delete set null,
  hr_text          text check (length(hr_text) <= 2000),
  hr_at            timestamptz,
  hr_by            uuid references public.staff (id) on delete set null,
  cancelled_at     timestamptz,
  cancelled_by     uuid references public.staff (id) on delete set null,
  cancel_reason    text check (length(cancel_reason) <= 300),
  unique (staff_id, academic_year_id, week_start),
  check ((outcome is null) = (outcome_at is null)),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create index duty_warnings_year_idx on public.duty_warnings (academic_year_id);
create index duty_warnings_issuer_idx on public.duty_warnings (issuer_id);
create index duty_warnings_outcome_by_idx on public.duty_warnings (outcome_by);
create index duty_warnings_hr_by_idx on public.duty_warnings (hr_by);
create index duty_warnings_cancelled_by_idx on public.duty_warnings (cancelled_by);

-- The people who should have recorded the lesson: its teachers, or whoever opened it as cover.
create table public.missed_lesson_staff (
  missed_id  uuid not null references public.missed_lessons (id) on delete cascade,
  staff_id   uuid not null references public.staff (id) on delete cascade,
  excused    boolean not null default false,
  warning_id uuid references public.duty_warnings (id) on delete set null,
  primary key (missed_id, staff_id)
);
create index missed_lesson_staff_staff_idx on public.missed_lesson_staff (staff_id);
create index missed_lesson_staff_warning_idx on public.missed_lesson_staff (warning_id);

-- ---------------------------------------------------------------------------
-- Notices to one person, shown in the app until acknowledged. No student data in them.
-- ---------------------------------------------------------------------------
create table public.staff_notices (
  id              uuid primary key default gen_random_uuid(),
  staff_id        uuid not null references public.staff (id) on delete cascade,
  kind            text not null check (kind in ('missed_teacher', 'missed_building', 'uncovered', 'week_department', 'week_school',
                    'deductions', 'warning', 'warning_issued', 'warning_copy', 'warning_reply', 'warning_outcome', 'warning_hr', 'warning_cancelled')),
  -- What it is about, so running the job twice sends nothing twice.
  ref             text not null check (length(ref) <= 100),
  data            jsonb not null default '{}',
  created_at      timestamptz not null default now(),
  seen_at         timestamptz,
  acknowledged_at timestamptz,
  unique (staff_id, kind, ref)
);
create index staff_notices_open_idx on public.staff_notices (staff_id) where acknowledged_at is null;

-- ---------------------------------------------------------------------------
-- Marks for lateness to lessons: one row for each unexcused lateness from the third in a subject and term
-- ---------------------------------------------------------------------------
create table public.mark_deductions (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  student_id       uuid not null references public.students (id) on delete cascade,
  subject_code     text not null,
  term             smallint not null check (term in (1, 2)),
  number           smallint not null check (number > 0),
  marks            numeric(5, 2) not null check (marks > 0),
  proposed_at      timestamptz not null default now(),
  -- A lateness was excused or corrected, so there are fewer than `number` now.
  withdrawn_at     timestamptz,
  head_ok          boolean,
  head_by          uuid references public.staff (id) on delete set null,
  head_at          timestamptz,
  senior_ok        boolean,
  senior_by        uuid references public.staff (id) on delete set null,
  senior_at        timestamptz,
  reject_reason    text check (length(reject_reason) <= 300),
  unique (academic_year_id, student_id, subject_code, term, number),
  check ((head_ok is null) = (head_at is null)),
  check ((senior_ok is null) = (senior_at is null))
);
create index mark_deductions_student_idx on public.mark_deductions (student_id);
create index mark_deductions_head_by_idx on public.mark_deductions (head_by);
create index mark_deductions_senior_by_idx on public.mark_deductions (senior_by);

-- ---------------------------------------------------------------------------
-- Helpers for the access rules
-- ---------------------------------------------------------------------------
-- Head of the department (for that grade), or its senior leader (vice principal).
create or replace function app.heads_department(p_year uuid, p_department text, p_grade int) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can('department.read') and exists (
    select 1 from public.department_heads h
    where h.academic_year_id = p_year and h.department_code = p_department and h.staff_id = app.current_staff_id()
      and (p_grade is null or h.grades = '{}' or p_grade = any (h.grades)))
$$;
create or replace function app.leads_department(p_year uuid, p_department text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can('department.read') and exists (
    select 1 from public.departments d
    where d.academic_year_id = p_year and d.code = p_department and d.senior_staff_id = app.current_staff_id())
$$;

create or replace function app.missed_visible(p_missed uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and exists (
    select 1 from public.missed_lessons m where m.id = p_missed and (
      app.can('lessons.read', m.building_code)
      or app.heads_department(m.academic_year_id, m.department_code, m.grade)
      or app.leads_department(m.academic_year_id, m.department_code)
      or (m.kind = 'uncovered' and app.can('cover.manage'))
      or exists (select 1 from public.missed_lesson_staff s where s.missed_id = m.id and s.staff_id = app.current_staff_id())))
$$;

-- Own warnings; those of the department; everything for the Principal and Head of Office; HR from level 3.
create or replace function app.warning_visible(p_warning uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and exists (
    select 1 from public.duty_warnings w where w.id = p_warning and (
      w.staff_id = app.current_staff_id() or w.issuer_id = app.current_staff_id()
      or app.can('warnings.read')
      or (w.level >= 3 and app.can('warnings.hr'))
      or app.heads_department(w.academic_year_id, w.department_code, w.grade)
      or app.leads_department(w.academic_year_id, w.department_code)))
$$;

revoke all on function app.heads_department(uuid, text, int), app.leads_department(uuid, text), app.missed_visible(uuid),
  app.warning_visible(uuid) from public, anon;
grant execute on function app.heads_department(uuid, text, int), app.leads_department(uuid, text), app.missed_visible(uuid),
  app.warning_visible(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['teacher_absences', 'lesson_days_closed', 'missed_lessons', 'missed_lesson_staff', 'duty_warnings', 'staff_notices', 'mark_deductions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy "cover officers, heads and the teacher read absences" on public.teacher_absences
  for select to authenticated
  using (staff_id = (select app.current_staff_id()) or (select app.can('cover.manage')) or (select app.can('warnings.read')));
create policy "active staff read closed days" on public.lesson_days_closed
  for select to authenticated using ((select app.is_active_staff()));
create policy "people concerned read lessons not recorded" on public.missed_lessons
  for select to authenticated using (app.missed_visible(id));
create policy "people concerned read who should have recorded" on public.missed_lesson_staff
  for select to authenticated using (app.missed_visible(missed_id));
create policy "people concerned read warnings" on public.duty_warnings
  for select to authenticated using (app.warning_visible(id));
create policy "own notices" on public.staff_notices
  for select to authenticated using (staff_id = (select app.current_staff_id()));
-- Heads and senior leaders read their department's deductions through app.deduction_list (with the names).
create policy "Principal and Head of Office read deductions" on public.mark_deductions
  for select to authenticated using ((select app.can('warnings.read')));

create trigger teacher_absences_audit after insert or update or delete on public.teacher_absences
  for each row execute function app.audit_change();
create trigger missed_lessons_audit after insert or update or delete on public.missed_lessons
  for each row execute function app.audit_change();
create trigger duty_warnings_audit after insert or update or delete on public.duty_warnings
  for each row execute function app.audit_change();
create trigger staff_notices_audit after insert or update or delete on public.staff_notices
  for each row execute function app.audit_change();
create trigger mark_deductions_audit after insert or update or delete on public.mark_deductions
  for each row execute function app.audit_change();
