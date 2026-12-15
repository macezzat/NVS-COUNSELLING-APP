-- NVS Counselling App: class timetable and lesson attendance (build step 8, part A): functions.
-- The time and comparison rules are also in src/lib/lessons/rules.ts: change both together.

-- ---------------------------------------------------------------------------
-- Departments, teachers and subjects come with the year import. A workbook without these sheets
-- (before v0.5) leaves them as they are.
-- ---------------------------------------------------------------------------
create or replace function app.apply_departments() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid;
  s      jsonb := new.setup;
begin
  if not (new.status = 'applied' and old.status = 'preview') or jsonb_array_length(coalesce(s->'departments', '[]')) = 0 then
    return null;
  end if;
  select id into v_year from public.academic_years where name = s->'year'->>'name';

  if exists (
    select 1 from public.subjects x
    where x.academic_year_id = v_year and not exists (select 1 from jsonb_array_elements(s->'subjects') e where e->>'code' = x.code)
      and (exists (select 1 from public.timetable_lessons l where l.academic_year_id = v_year and l.subject_code = x.code)
           or exists (select 1 from public.lesson_registers r where r.academic_year_id = v_year and r.subject_code = x.code))
  ) then
    raise exception 'subject_in_use' using errcode = 'P0001';
  end if;

  insert into public.departments (academic_year_id, code, name_en, name_ar, senior_staff_id)
  select v_year, x.code, x."nameEn", x."nameAr", st.id
  from jsonb_to_recordset(s->'departments') as x(code text, "nameEn" text, "nameAr" text, "seniorEmail" text)
  left join public.staff st on st.email = lower(x."seniorEmail")
  on conflict (academic_year_id, code) do update
    set name_en = excluded.name_en, name_ar = excluded.name_ar, senior_staff_id = excluded.senior_staff_id;

  insert into public.subjects (academic_year_id, code, name_en, name_ar, department_code, timetable_names)
  select v_year, x.code, x."nameEn", x."nameAr", x."departmentCode", array(select jsonb_array_elements_text(x."timetableNames"))
  from jsonb_to_recordset(s->'subjects') as x(code text, "nameEn" text, "nameAr" text, "departmentCode" text, "timetableNames" jsonb)
  on conflict (academic_year_id, code) do update
    set name_en = excluded.name_en, name_ar = excluded.name_ar, department_code = excluded.department_code, timetable_names = excluded.timetable_names;
  delete from public.subjects x where x.academic_year_id = v_year
    and not exists (select 1 from jsonb_array_elements(s->'subjects') e where e->>'code' = x.code);
  delete from public.departments d where d.academic_year_id = v_year
    and not exists (select 1 from jsonb_array_elements(s->'departments') e where e->>'code' = d.code);

  delete from public.department_heads where academic_year_id = v_year;
  insert into public.department_heads (academic_year_id, department_code, staff_id, grades)
  select v_year, d.value->>'code', st.id, array(select jsonb_array_elements_text(h.value->'grades')::smallint)
  from jsonb_array_elements(s->'departments') d
  cross join lateral jsonb_array_elements(d.value->'heads') h
  join public.staff st on st.email = lower(h.value->>'email');

  delete from public.teachers where academic_year_id = v_year;
  insert into public.teachers (academic_year_id, staff_id, departments, timetable_name)
  select v_year, st.id, array(select jsonb_array_elements_text(x.departments)), coalesce(x."timetableName", '')
  from jsonb_to_recordset(s->'teachers') as x(email text, departments jsonb, "timetableName" text)
  join public.staff st on st.email = lower(x.email);

  -- The year import only knows English names: add the Arabic ones where they are missing.
  update public.staff st set name_ar = x."nameAr", updated_at = now()
  from jsonb_to_recordset(s->'teachers') as x(email text, "nameAr" text)
  where st.email = lower(x.email) and st.name_ar = '' and coalesce(x."nameAr", '') <> '';
  return null;
end $$;
create trigger import_batches_apply_departments after update on public.import_batches
  for each row execute function app.apply_departments();

-- ---------------------------------------------------------------------------
-- Timetable import
-- ---------------------------------------------------------------------------
-- Teachers' names and emails for matching the timetable file.
create or replace function app.teacher_directory() returns table (staff_id uuid, email text, name_en text, name_ar text, timetable_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.can('timetable.manage') then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select st.id, st.email, st.name_en, st.name_ar, t.timetable_name from public.teachers t
    join public.staff st on st.id = t.staff_id and st.active
    where t.academic_year_id = app.current_year_id() order by st.name_en;
end $$;

create or replace function app.apply_timetable(p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b         public.timetable_import_batches;
  v_id      uuid;
  v_summary jsonb;
begin
  if not app.can('timetable.manage') then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into b from public.timetable_import_batches where id = p_batch for update;
  if not found then raise exception 'batch_not_found' using errcode = 'P0002'; end if;
  if b.status <> 'preview' then raise exception 'batch_already_applied' using errcode = 'P0001'; end if;
  if b.has_errors or b.data is null then raise exception 'batch_has_errors' using errcode = 'P0001'; end if;
  if b.academic_year_id <> app.current_year_id() then raise exception 'batch_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.academic_years y where y.id = b.academic_year_id and b.valid_from between y.staff_return and y.last_day) then
    raise exception 'date_outside_year' using errcode = 'P0001';
  end if;
  -- Lessons already recorded keep the timetable they were taken with.
  if b.valid_from < app.school_today()
    and exists (select 1 from public.lesson_registers where academic_year_id = b.academic_year_id and on_date >= b.valid_from) then
    raise exception 'date_has_lessons' using errcode = 'P0001';
  end if;

  insert into public.timetables (academic_year_id, valid_from, source, file_name, applied_by)
  values (b.academic_year_id, b.valid_from, b.source, b.file_name, app.current_staff_id())
  on conflict (academic_year_id, valid_from) do update
    set source = excluded.source, file_name = excluded.file_name, applied_at = now(), applied_by = excluded.applied_by
  returning id into v_id;
  delete from public.timetable_lessons where timetable_id = v_id;

  insert into public.timetable_lessons (timetable_id, academic_year_id, class_code, weekday, period, group_code, subject_code, room)
  select v_id, b.academic_year_id, x."classCode", x.weekday, x.period, x."group", x."subjectCode", x.room
  from jsonb_to_recordset(b.data) as x("classCode" text, weekday smallint, period smallint, "group" text, "subjectCode" text, room text);
  insert into public.timetable_lesson_teachers (lesson_id, staff_id)
  select distinct l.id, st.id
  from jsonb_to_recordset(b.data) as x("classCode" text, weekday smallint, period smallint, "group" text, teachers jsonb)
  cross join lateral jsonb_array_elements_text(x.teachers) as m(email)
  join public.staff st on st.email = lower(m.email)
  join public.timetable_lessons l on l.timetable_id = v_id and l.class_code = x."classCode" and l.weekday = x.weekday
    and l.period = x.period and l.group_code = x."group";

  select jsonb_build_object(
    'lessons', (select count(*) from public.timetable_lessons where timetable_id = v_id),
    'classes', (select count(distinct class_code) from public.timetable_lessons where timetable_id = v_id),
    'teachers', (select count(distinct t.staff_id) from public.timetable_lesson_teachers t
                 join public.timetable_lessons l on l.id = t.lesson_id where l.timetable_id = v_id)) into v_summary;
  update public.timetable_import_batches set status = 'applied', applied_at = now(), applied_by = app.current_staff_id(), summary = v_summary
  where id = p_batch;
  return v_summary;
end $$;

-- ---------------------------------------------------------------------------
-- Reading: the day's lessons, and the students of one lesson
-- ---------------------------------------------------------------------------
-- Every lesson of a school day for active staff (a teacher finds the lesson to cover here). What was
-- recorded, and who covered, only for the lesson's teachers and the staff of the building.
create or replace function app.lessons_on(p_date date)
returns table (class_code text, building_code text, schedule text, period smallint, group_code text,
  subject_code text, subject_en text, subject_ar text, room text,
  teacher_ids uuid[], teachers_en text[], teachers_ar text[], covers_en text[], covers_ar text[],
  mine boolean, covering boolean, visible boolean,
  register_id uuid, saved_at timestamptz, late_reason text, absent int, late int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_me   uuid := app.current_staff_id();
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not app.is_school_day(v_year, p_date) then return; end if;
  return query
    with allowed as (
      select b.code, app.can('lessons.read', b.code) as reads from public.buildings b where b.academic_year_id = v_year
    ), lesson as (
      select l.*, c.building_code as building, c.schedule as bell,
        exists (select 1 from public.timetable_lesson_teachers t where t.lesson_id = l.id and t.staff_id = v_me) as is_mine,
        p_date = app.school_today() and exists (
          select 1 from public.lesson_covers k where k.academic_year_id = v_year and k.on_date = p_date and k.class_code = l.class_code
            and k.period = l.period and k.group_code = l.group_code and k.staff_id = v_me) as is_cover
      from public.timetable_lessons l
      join public.classes c on c.academic_year_id = l.academic_year_id and c.code = l.class_code
      where l.timetable_id = app.timetable_on(v_year, p_date) and l.weekday = extract(dow from p_date)::int
    ), shown as (
      select x.*, (x.is_mine or x.is_cover or a.reads) as may_read from lesson x join allowed a on a.code = x.building
    )
    select s.class_code, s.building, s.bell, s.period, s.group_code, s.subject_code, j.name_en, j.name_ar, s.room,
      coalesce(te.ids, '{}'), coalesce(te.en, '{}'), coalesce(te.ar, '{}'), coalesce(co.en, '{}'), coalesce(co.ar, '{}'),
      s.is_mine, s.is_cover, s.may_read, r.id, r.saved_at, r.late_reason,
      (select count(*)::int from public.lesson_entries e where e.register_id = r.id and e.status = 'absent'),
      (select count(*)::int from public.lesson_entries e where e.register_id = r.id and e.status = 'late')
    from shown s
    join public.subjects j on j.academic_year_id = v_year and j.code = s.subject_code
    left join lateral (
      select array_agg(st.id order by st.name_en) as ids, array_agg(st.name_en order by st.name_en) as en, array_agg(st.name_ar order by st.name_en) as ar
      from public.timetable_lesson_teachers t join public.staff st on st.id = t.staff_id where t.lesson_id = s.id
    ) te on true
    left join lateral (
      select array_agg(st.name_en order by k.started_at) as en, array_agg(st.name_ar order by k.started_at) as ar
      from public.lesson_covers k join public.staff st on st.id = k.staff_id
      where s.may_read and k.academic_year_id = v_year and k.on_date = p_date and k.class_code = s.class_code and k.period = s.period and k.group_code = s.group_code
    ) co on true
    left join public.lesson_registers r on s.may_read and r.academic_year_id = v_year and r.on_date = p_date
      and r.class_code = s.class_code and r.period = s.period and r.group_code = s.group_code
    order by s.class_code, s.period, s.group_code;
end $$;

-- The class list of one lesson: names and marks only (no guardians, phones, reasons or documents).
create or replace function app.lesson_roster(p_date date, p_class text, p_period int, p_group text)
returns table (student_id uuid, student_no text, name_en text, name_ar text, in_group boolean, other_group text,
  morning text, arrived_at time, left_earlier boolean, status text, minutes_late smallint, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  l       public.timetable_lessons;
begin
  if not (app.is_my_lesson(v_year, p_date, p_class, p_period, p_group)
          or app.can('lessons.read', app.class_building(v_year, p_class))) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  select * into l from public.timetable_lessons x
  where x.timetable_id = app.timetable_on(v_year, p_date) and x.weekday = extract(dow from p_date)::int
    and x.class_code = p_class and x.period = p_period and x.group_code = p_group;
  if not found then raise exception 'lesson_unknown' using errcode = 'P0001'; end if;
  return query
    select s.id, s.student_no, s.name_en, s.name_ar,
      p_group = '' or exists (select 1 from public.lesson_group_members m where m.academic_year_id = v_year and m.class_code = p_class
        and m.subject_code = l.subject_code and m.group_code = p_group and m.student_id = s.id),
      (select string_agg(distinct m.group_code, ', ') from public.lesson_group_members m
       join public.timetable_lessons o on o.timetable_id = l.timetable_id and o.class_code = p_class and o.weekday = l.weekday
         and o.period = l.period and o.id <> l.id and o.subject_code = m.subject_code and o.group_code = m.group_code
       where m.academic_year_id = v_year and m.class_code = p_class and m.student_id = s.id),
      case when ae.status is not null then ae.status when ar.completed_at is not null then 'present' end,
      la.arrived_at,
      exists (select 1 from public.lesson_checks k join public.lesson_registers kr on kr.id = k.register_id
              where k.student_id = s.id and kr.on_date = p_date and kr.period < p_period and k.result = 'left'),
      e.status, e.minutes_late, e.reason
    from public.student_enrolments se
    join public.students s on s.id = se.student_id
    left join public.attendance_registers ar on ar.academic_year_id = v_year and ar.on_date = p_date and ar.class_code = p_class
    left join public.attendance_entries ae on ae.register_id = ar.id and ae.student_id = s.id
    left join public.late_arrivals la on la.id = ae.late_arrival_id
    left join public.lesson_registers lr on lr.academic_year_id = v_year and lr.on_date = p_date and lr.class_code = p_class
      and lr.period = p_period and lr.group_code = p_group
    left join public.lesson_entries e on e.register_id = lr.id and e.student_id = s.id
    where se.academic_year_id = v_year and se.class_code = p_class and (se.status = 'enrolled' or se.left_on > p_date)
    order by s.name_en, s.student_no;
end $$;

-- ---------------------------------------------------------------------------
-- Comparing lessons with the morning register
-- ---------------------------------------------------------------------------
-- Whether a lesson and the morning register disagree; the same rule as checkKind() in src/lib/lessons/rules.ts.
create or replace function app.lesson_check_kind(p_complete boolean, p_morning text, p_arrived time, p_lesson text, p_start time, p_left boolean)
returns text
language sql immutable set search_path = '' as $$
  select case
    when not p_complete or p_left or coalesce(p_morning, 'present') = 'left_early' then null
    when p_lesson <> 'absent' then case when p_morning in ('absent', 'excused') then 'register' end
    when coalesce(p_morning, 'present') in ('absent', 'excused') then null
    when p_morning = 'late' and p_arrived > p_start then null
    else 'missing'
  end
$$;

-- Opens a check for every disagreement of a class today, and withdraws those that no longer hold.
-- Correcting the register of an earlier day only withdraws: nobody can look for a student afterwards.
create or replace function app.sync_lesson_checks(p_year uuid, p_date date, p_class text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lesson_registers where academic_year_id = p_year and on_date = p_date and class_code = p_class) then
    return;
  end if;
  with found as (
    select lr.id as register_id, se.student_id,
      app.lesson_check_kind(
        ar.completed_at is not null, ae.status, la.arrived_at, coalesce(e.status, 'present'),
        app.bell_time(p_year, 'P' || lr.period || '_START', c.schedule),
        exists (select 1 from public.lesson_checks k join public.lesson_registers kr on kr.id = k.register_id
                where k.student_id = se.student_id and kr.on_date = p_date and kr.period < lr.period and k.result = 'left')) as kind
    from public.lesson_registers lr
    join public.classes c on c.academic_year_id = p_year and c.code = p_class
    join public.student_enrolments se on se.academic_year_id = p_year and se.class_code = p_class and (se.status = 'enrolled' or se.left_on > p_date)
    left join public.attendance_registers ar on ar.academic_year_id = p_year and ar.on_date = p_date and ar.class_code = p_class
    left join public.attendance_entries ae on ae.register_id = ar.id and ae.student_id = se.student_id
    left join public.late_arrivals la on la.id = ae.late_arrival_id
    left join public.lesson_entries e on e.register_id = lr.id and e.student_id = se.student_id
    where lr.academic_year_id = p_year and lr.on_date = p_date and lr.class_code = p_class
      and (lr.group_code = '' or exists (
        select 1 from public.lesson_group_members m where m.academic_year_id = p_year and m.class_code = p_class
          and m.subject_code = lr.subject_code and m.group_code = lr.group_code and m.student_id = se.student_id))
  ), gone as (
    update public.lesson_checks k set withdrawn_at = now()
    from public.lesson_registers lr
    where lr.id = k.register_id and lr.academic_year_id = p_year and lr.on_date = p_date and lr.class_code = p_class
      and k.result is null and k.withdrawn_at is null
      and not exists (select 1 from found f where f.register_id = k.register_id and f.student_id = k.student_id and f.kind = k.kind)
  )
  insert into public.lesson_checks (register_id, student_id, kind)
  select f.register_id, f.student_id, f.kind from found f where f.kind is not null and p_date = app.school_today()
  on conflict (register_id, student_id, kind) do update set withdrawn_at = null, opened_at = now()
    where public.lesson_checks.withdrawn_at is not null;
end $$;

-- The morning register was completed or corrected, or a late arrival was recorded.
create or replace function app.morning_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_table_name = 'attendance_registers' then
    for r in select distinct c.academic_year_id, c.on_date, c.class_code from changed c where c.completed_at is not null loop
      perform app.sync_lesson_checks(r.academic_year_id, r.on_date, r.class_code);
    end loop;
  else
    for r in
      select distinct ar.academic_year_id, ar.on_date, ar.class_code from (select distinct x.register_id from changed x) c
      join public.attendance_registers ar on ar.id = c.register_id
    loop
      perform app.sync_lesson_checks(r.academic_year_id, r.on_date, r.class_code);
    end loop;
  end if;
  return null;
end $$;
create trigger attendance_registers_lessons after update on public.attendance_registers
  referencing new table as changed for each statement execute function app.morning_changed();
create trigger attendance_entries_lessons_insert after insert on public.attendance_entries
  referencing new table as changed for each statement execute function app.morning_changed();
create trigger attendance_entries_lessons_update after update on public.attendance_entries
  referencing new table as changed for each statement execute function app.morning_changed();
create trigger attendance_entries_lessons_delete after delete on public.attendance_entries
  referencing old table as changed for each statement execute function app.morning_changed();

-- ---------------------------------------------------------------------------
-- Covering a lesson, choosing a group
-- ---------------------------------------------------------------------------
create or replace function app.start_cover(p_class text, p_period int, p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
begin
  if not app.can('lessons.take') then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not app.is_school_day(v_year, v_today) then raise exception 'not_school_day' using errcode = 'P0001'; end if;
  if not exists (
    select 1 from public.timetable_lessons l where l.timetable_id = app.timetable_on(v_year, v_today)
      and l.weekday = extract(dow from v_today)::int and l.class_code = p_class and l.period = p_period and l.group_code = p_group
  ) then
    raise exception 'lesson_unknown' using errcode = 'P0001';
  end if;
  if app.is_my_lesson(v_year, v_today, p_class, p_period, p_group) then return; end if;
  insert into public.lesson_covers (academic_year_id, on_date, class_code, period, group_code, staff_id)
  values (v_year, v_today, p_class, p_period, p_group, app.current_staff_id())
  on conflict do nothing;
end $$;

-- A cover opened by mistake, while the person has saved nothing in that lesson.
create or replace function app.cancel_cover(p_class text, p_period int, p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app.current_staff_id();
begin
  if not app.can('lessons.take') then raise exception 'not_authorised' using errcode = '42501'; end if;
  if exists (select 1 from public.lesson_registers r where r.academic_year_id = app.current_year_id() and r.on_date = app.school_today()
             and r.class_code = p_class and r.period = p_period and r.group_code = p_group and v_me in (r.taken_by, r.updated_by)) then
    raise exception 'lesson_saved' using errcode = 'P0001';
  end if;
  delete from public.lesson_covers where academic_year_id = app.current_year_id() and on_date = app.school_today()
    and class_code = p_class and period = p_period and group_code = p_group and staff_id = v_me;
end $$;

-- The students of a group, chosen by a teacher of the group (not by a covering teacher). A student in
-- a parallel group of the same lesson moves here.
create or replace function app.save_lesson_group(p_class text, p_period int, p_group text, p_students uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
  l       public.timetable_lessons;
begin
  select * into l from public.timetable_lessons x
  where x.timetable_id = app.timetable_on(v_year, v_today) and x.weekday = extract(dow from v_today)::int
    and x.class_code = p_class and x.period = p_period and x.group_code = p_group;
  if not found or p_group = '' then raise exception 'lesson_unknown' using errcode = 'P0001'; end if;
  if not (app.can('lessons.take') and exists (
    select 1 from public.timetable_lesson_teachers t where t.lesson_id = l.id and t.staff_id = app.current_staff_id()
  )) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'group_empty' using errcode = 'P0001'; end if;
  if exists (
    select 1 from unnest(p_students) as x(id) where not exists (
      select 1 from public.student_enrolments se where se.academic_year_id = v_year and se.class_code = p_class
        and se.student_id = x.id and se.status = 'enrolled')
  ) then
    raise exception 'student_not_in_class' using errcode = 'P0001';
  end if;
  delete from public.lesson_group_members m where m.academic_year_id = v_year and m.class_code = p_class
    and m.subject_code = l.subject_code and m.group_code = p_group and not (m.student_id = any (p_students));
  delete from public.lesson_group_members m using public.timetable_lessons o
  where o.timetable_id = l.timetable_id and o.class_code = p_class and o.weekday = l.weekday and o.period = l.period and o.id <> l.id
    and m.academic_year_id = v_year and m.class_code = p_class and m.subject_code = o.subject_code and m.group_code = o.group_code
    and m.student_id = any (p_students);
  insert into public.lesson_group_members (academic_year_id, class_code, subject_code, group_code, student_id)
  select distinct v_year, p_class, l.subject_code, p_group, x.id from unnest(p_students) as x(id)
  on conflict do nothing;
  perform app.sync_lesson_checks(v_year, v_today, p_class);
  return cardinality(p_students);
end $$;

-- ---------------------------------------------------------------------------
-- Saving a lesson (today only)
-- ---------------------------------------------------------------------------
-- p_entries: [{student, status, minutes, reason}]; students left out keep their mark, or start as in
-- the morning register (absent) or present.
create or replace function app.save_lesson(p_class text, p_period int, p_group text, p_entries jsonb, p_reason text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_year     uuid := app.current_year_id();
  v_today    date := app.school_today();
  v_me       uuid := app.current_staff_id();
  v_reason   text := nullif(trim(p_reason), '');
  v_schedule text;
  v_start    time;
  v_end      time;
  v_after    boolean;
  v_new      boolean;
  v_max      int;
  l          public.timetable_lessons;
  r          public.lesson_registers;
  e          record;
  o          public.lesson_entries;
  v_minutes  int;
begin
  if v_year is null or not app.is_my_lesson(v_year, v_today, p_class, p_period, p_group) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if not app.is_school_day(v_year, v_today) then raise exception 'not_school_day' using errcode = 'P0001'; end if;
  select * into l from public.timetable_lessons x
  where x.timetable_id = app.timetable_on(v_year, v_today) and x.weekday = extract(dow from v_today)::int
    and x.class_code = p_class and x.period = p_period and x.group_code = p_group;
  if not found then raise exception 'lesson_unknown' using errcode = 'P0001'; end if;
  select schedule into v_schedule from public.classes where academic_year_id = v_year and code = p_class;
  v_start := app.bell_time(v_year, 'P' || p_period || '_START', v_schedule);
  v_end := app.bell_time(v_year, 'P' || p_period || '_END', v_schedule);
  if v_start is null or v_end is null then raise exception 'lesson_unknown' using errcode = 'P0001'; end if;
  if app.school_now() < v_start then raise exception 'lesson_not_started' using errcode = 'P0001'; end if;
  -- The whole last minute still counts as in the lesson, as in the app.
  v_after := app.school_now() >= v_end + interval '1 minute';
  if v_after and v_reason is null then raise exception 'lesson_reason_required' using errcode = 'P0001'; end if;
  if p_group <> '' and not exists (
    select 1 from public.lesson_group_members m where m.academic_year_id = v_year and m.class_code = p_class
      and m.subject_code = l.subject_code and m.group_code = p_group
  ) then
    raise exception 'group_empty' using errcode = 'P0001';
  end if;
  v_max := greatest(1, floor(extract(epoch from least(app.school_now(), v_end) - v_start) / 60)::int);

  -- Made here, so two teachers saving the same lesson at once end up in one register.
  insert into public.lesson_registers (academic_year_id, on_date, class_code, period, group_code, subject_code, taken_by, is_cover, late_reason, updated_by)
  values (v_year, v_today, p_class, p_period, p_group, l.subject_code, v_me,
    not exists (select 1 from public.timetable_lesson_teachers t where t.lesson_id = l.id and t.staff_id = v_me),
    case when v_after then v_reason end, v_me)
  on conflict (academic_year_id, on_date, class_code, period, group_code) do nothing
  returning * into r;
  v_new := found;
  if not v_new then
    select * into r from public.lesson_registers x
    where x.academic_year_id = v_year and x.on_date = v_today and x.class_code = p_class and x.period = p_period and x.group_code = p_group
    for update;
  end if;

  for e in
    select x.student, x.status, x.minutes, nullif(trim(x.reason), '') as reason
    from jsonb_to_recordset(coalesce(p_entries, '[]')) as x(student uuid, status text, minutes int, reason text)
  loop
    if e.status is null or e.status not in ('present', 'absent', 'late') then raise exception 'status_invalid' using errcode = 'P0001'; end if;
    if not exists (
      select 1 from public.student_enrolments se where se.academic_year_id = v_year and se.student_id = e.student and se.class_code = p_class
        and (se.status = 'enrolled' or se.left_on > v_today)
    ) or (p_group <> '' and not exists (
      select 1 from public.lesson_group_members m where m.academic_year_id = v_year and m.class_code = p_class
        and m.subject_code = l.subject_code and m.group_code = p_group and m.student_id = e.student
    )) then
      raise exception 'student_not_in_class' using errcode = 'P0001';
    end if;
    v_minutes := null;
    if e.status = 'late' then
      -- A changed reason keeps the minutes already recorded.
      select * into o from public.lesson_entries where register_id = r.id and student_id = e.student;
      -- Never more than the lesson so far (the app's clock may be a moment ahead of the database).
      v_minutes := case when e.minutes is null then o.minutes_late else least(e.minutes, v_max) end;
      if v_minutes is null or v_minutes < 1 then
        raise exception 'minutes_invalid' using errcode = 'P0001';
      end if;
    end if;
    insert into public.lesson_entries (register_id, student_id, status, minutes_late, reason, updated_by)
    values (r.id, e.student, e.status, v_minutes, case when e.status = 'late' then e.reason end, v_me)
    on conflict (register_id, student_id) do update
      set status = excluded.status, minutes_late = excluded.minutes_late, reason = excluded.reason, updated_at = now(), updated_by = excluded.updated_by;
  end loop;

  if v_new then
    -- Absent in the morning and not marked otherwise: absent from the lesson too.
    insert into public.lesson_entries (register_id, student_id, status, updated_by)
    select r.id, x.student_id, 'absent', v_me from app.lesson_roster(v_today, p_class, p_period, p_group) x
    where x.in_group and (x.morning in ('absent', 'excused') or x.left_earlier)
    on conflict (register_id, student_id) do nothing;
  else
    update public.lesson_registers set updated_at = now(), updated_by = v_me, change_reason = case when v_after then v_reason else change_reason end
    where id = r.id;
  end if;
  perform app.sync_lesson_checks(v_year, v_today, p_class);
  return r.saved_at;
end $$;

-- What the supervisor or counsellor found out. A result can be corrected (every version is in the audit log).
create or replace function app.record_lesson_check(p_check uuid, p_result text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k public.lesson_checks;
  r public.lesson_registers;
begin
  select * into k from public.lesson_checks where id = p_check for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into r from public.lesson_registers where id = k.register_id;
  if not app.can('lessons.check', app.class_building(r.academic_year_id, r.class_code)) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if k.withdrawn_at is not null then raise exception 'check_withdrawn' using errcode = 'P0001'; end if;
  if coalesce(p_result, '') not in ('in_class', 'clinic', 'counsellor', 'activity', 'left', 'skipped', 'not_found', 'lesson_wrong')
    or (k.kind = 'register') <> (p_result = 'lesson_wrong') then
    raise exception 'result_invalid' using errcode = 'P0001';
  end if;
  update public.lesson_checks set result = p_result, result_note = nullif(trim(p_note), ''), result_at = now(), result_by = app.current_staff_id()
  where id = p_check;
  if 'left' in (p_result, coalesce(k.result, '')) then
    perform app.sync_lesson_checks(r.academic_year_id, r.on_date, r.class_code);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.lesson_check_kind(boolean, text, time, text, time, boolean), app.apply_departments(),
  app.teacher_directory(), app.apply_timetable(uuid), app.lessons_on(date), app.lesson_roster(date, text, int, text),
  app.start_cover(text, int, text), app.cancel_cover(text, int, text), app.save_lesson_group(text, int, text, uuid[]),
  app.sync_lesson_checks(uuid, date, text), app.morning_changed(), app.save_lesson(text, int, text, jsonb, text),
  app.record_lesson_check(uuid, text, text) from public, anon;
grant execute on function app.lesson_check_kind(boolean, text, time, text, time, boolean), app.teacher_directory(), app.apply_timetable(uuid),
  app.lessons_on(date), app.lesson_roster(date, text, int, text), app.start_cover(text, int, text), app.cancel_cover(text, int, text),
  app.save_lesson_group(text, int, text, uuid[]), app.save_lesson(text, int, text, jsonb, text), app.record_lesson_check(uuid, text, text) to authenticated;

create or replace function public.teacher_directory() returns table (staff_id uuid, email text, name_en text, name_ar text, timetable_name text)
language sql stable security invoker set search_path = '' as $$ select * from app.teacher_directory() $$;
create or replace function public.apply_timetable(p_batch uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app.apply_timetable(p_batch) $$;
create or replace function public.lessons_on(p_date date)
returns table (class_code text, building_code text, schedule text, period smallint, group_code text,
  subject_code text, subject_en text, subject_ar text, room text,
  teacher_ids uuid[], teachers_en text[], teachers_ar text[], covers_en text[], covers_ar text[],
  mine boolean, covering boolean, visible boolean,
  register_id uuid, saved_at timestamptz, late_reason text, absent int, late int)
language sql stable security invoker set search_path = '' as $$ select * from app.lessons_on(p_date) $$;
create or replace function public.lesson_roster(p_date date, p_class text, p_period int, p_group text)
returns table (student_id uuid, student_no text, name_en text, name_ar text, in_group boolean, other_group text,
  morning text, arrived_at time, left_earlier boolean, status text, minutes_late smallint, reason text)
language sql stable security invoker set search_path = '' as $$ select * from app.lesson_roster(p_date, p_class, p_period, p_group) $$;
create or replace function public.start_cover(p_class text, p_period int, p_group text) returns void
language sql security invoker set search_path = '' as $$ select app.start_cover(p_class, p_period, p_group) $$;
create or replace function public.cancel_cover(p_class text, p_period int, p_group text) returns void
language sql security invoker set search_path = '' as $$ select app.cancel_cover(p_class, p_period, p_group) $$;
create or replace function public.save_lesson_group(p_class text, p_period int, p_group text, p_students uuid[]) returns int
language sql security invoker set search_path = '' as $$ select app.save_lesson_group(p_class, p_period, p_group, p_students) $$;
create or replace function public.save_lesson(p_class text, p_period int, p_group text, p_entries jsonb, p_reason text) returns timestamptz
language sql security invoker set search_path = '' as $$ select app.save_lesson(p_class, p_period, p_group, p_entries, p_reason) $$;
create or replace function public.record_lesson_check(p_check uuid, p_result text, p_note text) returns void
language sql security invoker set search_path = '' as $$ select app.record_lesson_check(p_check, p_result, p_note) $$;
-- The comparison rule itself, so a test can check it against the app's copy.
create or replace function public.lesson_check_kind(p_complete boolean, p_morning text, p_arrived time, p_lesson text, p_start time, p_left boolean) returns text
language sql immutable security invoker set search_path = '' as $$ select app.lesson_check_kind(p_complete, p_morning, p_arrived, p_lesson, p_start, p_left) $$;

revoke all on function public.teacher_directory(), public.apply_timetable(uuid), public.lessons_on(date), public.lesson_roster(date, text, int, text),
  public.start_cover(text, int, text), public.cancel_cover(text, int, text), public.save_lesson_group(text, int, text, uuid[]),
  public.save_lesson(text, int, text, jsonb, text), public.record_lesson_check(uuid, text, text),
  public.lesson_check_kind(boolean, text, time, text, time, boolean) from public, anon;
grant execute on function public.teacher_directory(), public.apply_timetable(uuid), public.lessons_on(date), public.lesson_roster(date, text, int, text),
  public.start_cover(text, int, text), public.cancel_cover(text, int, text), public.save_lesson_group(text, int, text, uuid[]),
  public.save_lesson(text, int, text, jsonb, text), public.record_lesson_check(uuid, text, text),
  public.lesson_check_kind(boolean, text, time, text, time, boolean) to authenticated;
