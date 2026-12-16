-- NVS Counselling App: lessons not recorded, warnings, absence per subject and lateness marks
-- (build step 8, part B): functions and the scheduled job.
-- The counting rules are also in src/lib/lessons/follow-up.ts: change both together.

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
-- First day of the school week: the first day after the weekend (weekStart() in follow-up.ts).
create or replace function app.week_start(p_year uuid, p_date date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select max(d)::date from public.academic_years y, generate_series(p_date - 6, p_date, interval '1 day') d
     where y.id = p_year and not (extract(dow from d)::smallint = any (y.weekend_days))
       and extract(dow from d - interval '1 day')::smallint = any (y.weekend_days)),
    p_date - extract(dow from p_date)::int)
$$;

create or replace function app.target_number(p_year uuid, p_code text) returns numeric
language sql stable security definer set search_path = '' as $$
  select value_number from public.targets where academic_year_id = p_year and code = p_code and value_number > 0
$$;

-- Active holders of a school-wide role on a day.
create or replace function app.role_holders(p_year uuid, p_role text, p_date date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct ra.staff_id from public.role_assignments ra
  join public.staff s on s.id = ra.staff_id and s.active
  where ra.academic_year_id = p_year and ra.role_code = p_role and ra.building_code is null
    and ra.starts_on <= p_date and (ra.ends_on is null or ra.ends_on >= p_date)
$$;

create or replace function app.notify(p_staff uuid, p_kind text, p_ref text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.staff_notices (staff_id, kind, ref, data)
  select s.id, p_kind, p_ref, p_data from public.staff s where s.id = p_staff and s.active
  on conflict (staff_id, kind, ref) do nothing
$$;

-- ---------------------------------------------------------------------------
-- Closing a day: which lessons nobody recorded
-- ---------------------------------------------------------------------------
-- Only lessons that began after the timetable was loaded: nobody could have recorded earlier ones.
create or replace function app.close_lesson_day(p_year uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if not app.is_school_day(p_year, p_date) then return; end if;

  with lesson as (
    select l.*, c.grade, c.building_code, j.department_code,
      (p_date + app.bell_time(p_year, 'P' || l.period || '_END', c.schedule)) at time zone 'Asia/Bahrain' + interval '1 minute' as ends
    from public.timetable_lessons l
    join public.timetables t on t.id = l.timetable_id
    join public.classes c on c.academic_year_id = l.academic_year_id and c.code = l.class_code
    join public.subjects j on j.academic_year_id = l.academic_year_id and j.code = l.subject_code
    where l.timetable_id = app.timetable_on(p_year, p_date) and l.weekday = extract(dow from p_date)::int
      and (p_date + app.bell_time(p_year, 'P' || l.period || '_START', c.schedule)) at time zone 'Asia/Bahrain' >= t.applied_at
      and exists (select 1 from public.student_enrolments se where se.academic_year_id = p_year and se.class_code = l.class_code
                  and (se.status = 'enrolled' or se.left_on > p_date))
  ), missed as (
    select x.* from lesson x
    where x.ends <= now() and not exists (
      select 1 from public.lesson_registers g where g.academic_year_id = p_year and g.on_date = p_date and g.class_code = x.class_code
        and g.period = x.period and g.group_code = x.group_code and g.saved_at < x.ends)
  ), people as (
    -- Whoever opened the lesson as cover took it over from its teachers.
    select x.id, k.staff_id from missed x
    join public.lesson_covers k on k.academic_year_id = p_year and k.on_date = p_date and k.class_code = x.class_code
      and k.period = x.period and k.group_code = x.group_code
    union
    select x.id, t.staff_id from missed x
    join public.timetable_lesson_teachers t on t.lesson_id = x.id
    where not exists (select 1 from public.lesson_covers k where k.academic_year_id = p_year and k.on_date = p_date
                      and k.class_code = x.class_code and k.period = x.period and k.group_code = x.group_code)
  ), judged as (
    select p.id, p.staff_id, exists (select 1 from public.teacher_absences a where a.staff_id = p.staff_id and a.on_date = p_date) as excused
    from people p
  ), added as (
    insert into public.missed_lessons (academic_year_id, on_date, class_code, grade, building_code, period, group_code, subject_code, department_code, kind)
    select p_year, p_date, x.class_code, x.grade, x.building_code, x.period, x.group_code, x.subject_code, x.department_code,
      case when exists (select 1 from judged j where j.id = x.id and not j.excused) then 'missed' else 'uncovered' end
    from missed x
    on conflict (academic_year_id, on_date, class_code, period, group_code) do nothing
    returning id, class_code, period, group_code
  )
  insert into public.missed_lesson_staff (missed_id, staff_id, excused)
  select a.id, j.staff_id, j.excused from added a
  join missed x on x.class_code = a.class_code and x.period = a.period and x.group_code = a.group_code
  join judged j on j.id = x.id;

  -- Daily notices: each teacher, the building's supervisor (and the day's cover), and the substitutions officer.
  for r in
    select s.staff_id, count(*) as n from public.missed_lessons m join public.missed_lesson_staff s on s.missed_id = m.id and not s.excused
    where m.academic_year_id = p_year and m.on_date = p_date group by s.staff_id
  loop
    perform app.notify(r.staff_id, 'missed_teacher', p_date::text, jsonb_build_object('date', p_date, 'lessons', r.n));
  end loop;
  for r in
    select m.building_code, ra.staff_id, count(*) filter (where m.kind = 'missed') as missed, count(*) filter (where m.kind = 'uncovered') as uncovered
    from public.missed_lessons m
    join (select distinct staff_id, building_code from public.role_assignments where academic_year_id = p_year
          and role_code in ('BUILDING_SUPERVISOR', 'COVER_1', 'COVER_2', 'COVER_3') and starts_on <= p_date and (ends_on is null or ends_on >= p_date)) ra
      on ra.building_code = m.building_code
    where m.academic_year_id = p_year and m.on_date = p_date group by m.building_code, ra.staff_id
  loop
    perform app.notify(r.staff_id, 'missed_building', p_date || ' ' || r.building_code,
      jsonb_build_object('date', p_date, 'building', r.building_code, 'lessons', r.missed, 'uncovered', r.uncovered));
  end loop;
  perform app.notify(h, 'uncovered', p_date::text, jsonb_build_object('date', p_date, 'lessons', u.n))
  from (select count(*) as n from public.missed_lessons where academic_year_id = p_year and on_date = p_date and kind = 'uncovered') u,
    app.role_holders(p_year, 'SUBSTITUTIONS', p_date) h
  where u.n > 0;
end $$;

-- ---------------------------------------------------------------------------
-- Closing a week: warnings and weekly lists
-- ---------------------------------------------------------------------------
-- One warning a week for a teacher, one level up from the warnings of the year that were not cancelled.
create or replace function app.issue_warning(p_year uuid, p_staff uuid, p_week date, p_lessons int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_level  int;
  v_dept   text;
  v_grade  int;
  v_role   text;
  v_issuer uuid;
  v_senior uuid;
  v_id     uuid;
  v_day    date := p_week + 6;
  v_data   jsonb;
begin
  if exists (select 1 from public.duty_warnings where academic_year_id = p_year and staff_id = p_staff and week_start = p_week) then return; end if;
  select least(4, count(*) + 1) into v_level from public.duty_warnings
  where academic_year_id = p_year and staff_id = p_staff and cancelled_at is null;

  -- The department (and grade) with most of the lessons.
  select m.department_code, m.grade into v_dept, v_grade
  from public.missed_lessons m join public.missed_lesson_staff s on s.missed_id = m.id and s.staff_id = p_staff and not s.excused
  where m.academic_year_id = p_year and m.on_date between p_week and v_day
  group by m.department_code, m.grade
  order by sum(count(*)) over (partition by m.department_code) desc, m.department_code, count(*) desc, m.grade limit 1;

  select s.id into v_senior from public.departments d join public.staff s on s.id = d.senior_staff_id and s.active
  where d.academic_year_id = p_year and d.code = v_dept and d.senior_staff_id <> p_staff;

  -- The post of the level issues it. Level 1 of a head of department goes to the vice principal; an empty
  -- post, or the teacher's own, passes it one level up.
  if v_level = 1 and not exists (select 1 from public.department_heads h where h.academic_year_id = p_year and h.staff_id = p_staff) then
    select h.staff_id into v_issuer from public.department_heads h join public.staff s on s.id = h.staff_id and s.active
    where h.academic_year_id = p_year and h.department_code = v_dept and (h.grades = '{}' or v_grade = any (h.grades))
    order by cardinality(h.grades) = 0, h.staff_id limit 1;
    if v_issuer is not null then v_role := 'HOD'; end if;
  end if;
  if v_role is null and v_level <= 2 and v_senior is not null then
    v_role := 'VICE_PRINCIPAL'; v_issuer := v_senior;
  end if;
  if v_role is null and v_level <= 3 then
    select h into v_issuer from app.role_holders(p_year, 'PRINCIPAL', app.school_today()) h where h <> p_staff limit 1;
    if v_issuer is not null then v_role := 'PRINCIPAL'; end if;
  end if;
  if v_role is null then
    v_role := 'HR_HEAD';
    select h into v_issuer from app.role_holders(p_year, 'HR_HEAD', app.school_today()) h where h <> p_staff limit 1;
  end if;

  insert into public.duty_warnings (academic_year_id, staff_id, week_start, lessons, level, department_code, grade, issuer_role, issuer_id)
  values (p_year, p_staff, p_week, p_lessons, v_level, v_dept, v_grade, v_role, v_issuer)
  on conflict (staff_id, academic_year_id, week_start) do nothing
  returning id into v_id;
  if v_id is null then return; end if;
  update public.missed_lesson_staff s set warning_id = v_id from public.missed_lessons m
  where m.id = s.missed_id and s.staff_id = p_staff and not s.excused and m.academic_year_id = p_year and m.on_date between p_week and v_day;

  v_data := jsonb_build_object('warning', v_id, 'level', v_level, 'week', p_week,
    'nameEn', (select name_en from public.staff where id = p_staff), 'nameAr', (select name_ar from public.staff where id = p_staff));
  perform app.notify(p_staff, 'warning', v_id::text, v_data);
  perform app.notify(v_issuer, 'warning_issued', v_id::text, v_data);
  if v_level = 1 and v_senior is distinct from v_issuer then perform app.notify(v_senior, 'warning_copy', v_id::text, v_data); end if;
end $$;

create or replace function app.close_lesson_week(p_year uuid, p_week date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_limit numeric := app.target_number(p_year, 'LESSON_MISS_WEEK');
  r       record;
begin
  if v_limit is not null then
    -- Two classes taught together in one period are one lesson (countedLessons() in follow-up.ts).
    for r in
      select s.staff_id, count(distinct (m.on_date, m.period))::int as n
      from public.missed_lessons m join public.missed_lesson_staff s on s.missed_id = m.id and not s.excused
      join public.staff p on p.id = s.staff_id and p.active
      where m.academic_year_id = p_year and m.on_date between p_week and p_week + 6
      group by s.staff_id having count(distinct (m.on_date, m.period)) >= v_limit
    loop
      perform app.issue_warning(p_year, r.staff_id, p_week, r.n);
    end loop;
  end if;

  -- Weekly lists: heads of department (their grades), senior leaders, Head of Office.
  for r in
    select x.staff_id, count(distinct x.id) filter (where x.kind = 'missed') as missed, count(distinct x.id) filter (where x.kind = 'uncovered') as uncovered
    from (
      select h.staff_id, m.id, m.kind from public.missed_lessons m join public.department_heads h on h.academic_year_id = p_year
        and h.department_code = m.department_code and (h.grades = '{}' or m.grade = any (h.grades))
      where m.academic_year_id = p_year and m.on_date between p_week and p_week + 6
      union all
      select d.senior_staff_id, m.id, m.kind from public.missed_lessons m join public.departments d on d.academic_year_id = p_year and d.code = m.department_code
      where m.academic_year_id = p_year and m.on_date between p_week and p_week + 6 and d.senior_staff_id is not null
    ) x group by x.staff_id
  loop
    perform app.notify(r.staff_id, 'week_department', p_week::text, jsonb_build_object('week', p_week, 'lessons', r.missed, 'uncovered', r.uncovered));
  end loop;
  perform app.notify(h, 'week_school', p_week::text, jsonb_build_object('week', p_week, 'lessons', m.missed, 'uncovered', m.uncovered))
  from (select count(*) filter (where kind = 'missed') as missed, count(*) filter (where kind = 'uncovered') as uncovered
        from public.missed_lessons where academic_year_id = p_year and on_date between p_week and p_week + 6) m,
    app.role_holders(p_year, 'HEAD_SCO', app.school_today()) h
  where m.missed + m.uncovered > 0;

  -- Lateness marks still waiting for this person's approval.
  for r in
    select x.staff_id, count(distinct x.id) as n from (
      select h.staff_id, d.id from public.mark_deductions d
      join public.subjects j on j.academic_year_id = p_year and j.code = d.subject_code
      join public.student_enrolments se on se.academic_year_id = p_year and se.student_id = d.student_id
      join public.classes c on c.academic_year_id = p_year and c.code = se.class_code
      join public.department_heads h on h.academic_year_id = p_year and h.department_code = j.department_code and (h.grades = '{}' or c.grade = any (h.grades))
      where d.academic_year_id = p_year and d.withdrawn_at is null and d.head_ok is null and d.senior_ok is distinct from false
      union all
      select p.senior_staff_id, d.id from public.mark_deductions d
      join public.subjects j on j.academic_year_id = p_year and j.code = d.subject_code
      join public.departments p on p.academic_year_id = p_year and p.code = j.department_code and p.senior_staff_id is not null
      where d.academic_year_id = p_year and d.withdrawn_at is null and d.senior_ok is null and d.head_ok is distinct from false
    ) x group by x.staff_id
  loop
    perform app.notify(r.staff_id, 'deductions', p_week::text, jsonb_build_object('week', p_week, 'lessons', r.n));
  end loop;
end $$;

-- The scheduled job. Closes every school day since the first timetable whose last lesson has ended and that is
-- still open (also days it could not run on), and the week after its last school day. Running it again changes nothing.
create or replace function app.close_lessons() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
  v_end   time;
  v_week  date;
  d       date;
begin
  if v_year is null or not pg_try_advisory_xact_lock(hashtext('app.close_lessons')) then return; end if;
  for d in
    select g::date
    from (select min(greatest(valid_from, (applied_at at time zone 'Asia/Bahrain')::date)) as first from public.timetables where academic_year_id = v_year) f,
      generate_series(f.first, v_today, interval '1 day') g
    where app.is_school_day(v_year, g::date)
      and not exists (select 1 from public.lesson_days_closed c where c.academic_year_id = v_year and c.on_date = g::date)
    order by g
  loop
    if d = v_today then
      select max(app.bell_time(v_year, 'P' || l.period || '_END', c.schedule)) into v_end
      from public.timetable_lessons l join public.classes c on c.academic_year_id = l.academic_year_id and c.code = l.class_code
      where l.timetable_id = app.timetable_on(v_year, d) and l.weekday = extract(dow from d)::int;
      -- No lessons or bell times yet: a timetable may still be loaded, so the day is closed after midnight.
      if v_end is null or app.school_now() < v_end + interval '1 minute' then return; end if;
    end if;
    perform app.close_lesson_day(v_year, d);
    v_week := app.week_start(v_year, d);
    if exists (select 1 from generate_series(d + 1, v_week + 6, interval '1 day') g where app.is_school_day(v_year, g::date)) then
      insert into public.lesson_days_closed (academic_year_id, on_date) values (v_year, d);
    else
      perform app.close_lesson_week(v_year, v_week);
      insert into public.lesson_days_closed (academic_year_id, on_date, week_closed_at) values (v_year, d, now());
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Teacher absences
-- ---------------------------------------------------------------------------
-- Excuses (or no longer excuses) the lessons of a teacher on a day that was already closed.
create or replace function app.excuse_lessons(p_year uuid, p_staff uuid, p_date date, p_excused boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.missed_lesson_staff s set excused = p_excused from public.missed_lessons m
  where m.id = s.missed_id and s.staff_id = p_staff and m.academic_year_id = p_year and m.on_date = p_date;
  update public.missed_lessons m
  set kind = case when exists (select 1 from public.missed_lesson_staff s where s.missed_id = m.id and not s.excused) then 'missed' else 'uncovered' end
  where m.academic_year_id = p_year and m.on_date = p_date
    and exists (select 1 from public.missed_lesson_staff s where s.missed_id = m.id and s.staff_id = p_staff);
end $$;

-- One row for each school day of the absence; days already recorded stay. Returns the days added.
create or replace function app.record_teacher_absence(p_staff uuid, p_from date, p_to date, p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_days int := 0;
  d      date;
begin
  if not app.can('cover.manage') then raise exception 'not_authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 120 then raise exception 'dates_invalid' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.teachers t join public.staff s on s.id = t.staff_id and s.active where t.academic_year_id = v_year and t.staff_id = p_staff) then
    raise exception 'not_a_teacher' using errcode = 'P0001';
  end if;
  for d in select g::date from generate_series(p_from, p_to, interval '1 day') g where app.is_school_day(v_year, g::date) loop
    insert into public.teacher_absences (academic_year_id, staff_id, on_date, reason, recorded_by)
    values (v_year, p_staff, d, left(trim(p_reason), 300), app.current_staff_id())
    on conflict (staff_id, on_date) do nothing;
    if found then
      v_days := v_days + 1;
      perform app.excuse_lessons(v_year, p_staff, d, true);
    end if;
  end loop;
  if v_days = 0 then raise exception 'no_days' using errcode = 'P0001'; end if;
  return v_days;
end $$;

create or replace function app.remove_teacher_absence(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.teacher_absences;
begin
  if not app.can('cover.manage') then raise exception 'not_authorised' using errcode = '42501'; end if;
  delete from public.teacher_absences where id = p_id returning * into a;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform app.excuse_lessons(a.academic_year_id, a.staff_id, a.on_date, false);
end $$;

-- The teachers of the year, for the absence form.
create or replace function app.teacher_list()
returns table (staff_id uuid, name_en text, name_ar text, departments text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.can('cover.manage') then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select s.id, s.name_en, s.name_ar, t.departments from public.teachers t join public.staff s on s.id = t.staff_id and s.active
    where t.academic_year_id = app.current_year_id() order by s.name_en;
end $$;

-- Lessons of a day whose teachers are all absent, or that have no teacher, and who covers them.
create or replace function app.lessons_to_cover(p_date date)
returns table (class_code text, building_code text, period smallint, group_code text, subject_en text, subject_ar text, room text,
  teachers_en text[], teachers_ar text[], covers_en text[], covers_ar text[], recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_all  boolean := app.can('cover.manage');
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not app.is_school_day(v_year, p_date) then return; end if;
  return query
    select l.class_code, c.building_code, l.period, l.group_code, j.name_en, j.name_ar, l.room,
      coalesce(te.en, '{}'), coalesce(te.ar, '{}'), coalesce(co.en, '{}'), coalesce(co.ar, '{}'),
      exists (select 1 from public.lesson_registers r where r.academic_year_id = v_year and r.on_date = p_date and r.class_code = l.class_code
              and r.period = l.period and r.group_code = l.group_code)
    from public.timetable_lessons l
    join public.classes c on c.academic_year_id = v_year and c.code = l.class_code
    join public.subjects j on j.academic_year_id = v_year and j.code = l.subject_code
    left join lateral (
      select array_agg(s.name_en order by s.name_en) as en, array_agg(s.name_ar order by s.name_en) as ar
      from public.timetable_lesson_teachers t join public.staff s on s.id = t.staff_id where t.lesson_id = l.id) te on true
    left join lateral (
      select array_agg(s.name_en order by k.started_at) as en, array_agg(s.name_ar order by k.started_at) as ar
      from public.lesson_covers k join public.staff s on s.id = k.staff_id
      where k.academic_year_id = v_year and k.on_date = p_date and k.class_code = l.class_code and k.period = l.period and k.group_code = l.group_code) co on true
    where l.timetable_id = app.timetable_on(v_year, p_date) and l.weekday = extract(dow from p_date)::int
      and not exists (select 1 from public.timetable_lesson_teachers t where t.lesson_id = l.id
        and not exists (select 1 from public.teacher_absences a where a.staff_id = t.staff_id and a.on_date = p_date))
      and (v_all or app.can('lessons.read', c.building_code))
    order by l.period, l.class_code, l.group_code;
end $$;

-- ---------------------------------------------------------------------------
-- Reading lessons not recorded and warnings, with the names
-- ---------------------------------------------------------------------------
create or replace function app.missed_list(p_from date, p_to date)
returns table (id uuid, on_date date, class_code text, grade smallint, building_code text, period smallint, group_code text,
  subject_en text, subject_ar text, department_code text, kind text, filled_at timestamptz, late_reason text,
  staff_ids uuid[], staff_en text[], staff_ar text[], excused boolean[], mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select m.id, m.on_date, m.class_code, m.grade, m.building_code, m.period, m.group_code,
      coalesce(j.name_en, m.subject_code), coalesce(j.name_ar, ''), m.department_code, m.kind, r.saved_at, r.late_reason,
      coalesce(p.ids, '{}'), coalesce(p.en, '{}'), coalesce(p.ar, '{}'), coalesce(p.ex, '{}'), coalesce(app.current_staff_id() = any (p.ids), false)
    from public.missed_lessons m
    left join public.subjects j on j.academic_year_id = m.academic_year_id and j.code = m.subject_code
    left join public.lesson_registers r on r.academic_year_id = m.academic_year_id and r.on_date = m.on_date and r.class_code = m.class_code
      and r.period = m.period and r.group_code = m.group_code
    left join lateral (
      select array_agg(s.id order by s.name_en) as ids, array_agg(s.name_en order by s.name_en) as en, array_agg(s.name_ar order by s.name_en) as ar,
        array_agg(x.excused order by s.name_en) as ex
      from public.missed_lesson_staff x join public.staff s on s.id = x.staff_id where x.missed_id = m.id) p on true
    where m.academic_year_id = app.current_year_id() and m.on_date between p_from and p_to and app.missed_visible(m.id)
    order by m.on_date, m.period, m.class_code, m.group_code;
end $$;

-- Who acts on a warning now: the person it names, or whoever holds the post today. Never the teacher.
create or replace function app.issues_warning(w public.duty_warnings) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and w.staff_id <> app.current_staff_id() and case w.issuer_role
    when 'HOD' then w.issuer_id = app.current_staff_id() or app.heads_department(w.academic_year_id, w.department_code, w.grade)
    when 'VICE_PRINCIPAL' then w.issuer_id = app.current_staff_id() or app.leads_department(w.academic_year_id, w.department_code)
    when 'PRINCIPAL' then app.current_staff_id() in (select app.role_holders(w.academic_year_id, 'PRINCIPAL', app.school_today()))
    else app.can('warnings.hr') end
$$;

create or replace function app.warning_list(p_id uuid)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, department_code text, department_en text, department_ar text,
  level smallint, week_start date, lessons smallint, issued_at timestamptz, issuer_role text, issuer_en text, issuer_ar text,
  acts boolean, acts_hr boolean, cancels boolean, reply text, reply_at timestamptz,
  outcome text, outcome_text text, outcome_at timestamptz, outcome_en text, outcome_ar text, hr_text text, hr_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, cancelled_en text, cancelled_ar text, earlier int, now_excused int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select w.id, w.staff_id, s.name_en, s.name_ar, w.staff_id = app.current_staff_id(), w.department_code, coalesce(d.name_en, w.department_code), coalesce(d.name_ar, ''),
      w.level, w.week_start, w.lessons, w.issued_at, w.issuer_role, i.name_en, i.name_ar,
      coalesce(app.issues_warning(w), false) and w.issuer_role <> 'HR_HEAD',
      w.staff_id <> app.current_staff_id() and app.can('warnings.hr') and (w.issuer_role = 'HR_HEAD' or w.outcome is not distinct from 'hr_referral'),
      w.staff_id <> app.current_staff_id() and (app.can('warnings.read') or coalesce(app.issues_warning(w), false)),
      w.reply, w.reply_at, w.outcome, w.outcome_text, w.outcome_at, o.name_en, o.name_ar, w.hr_text, w.hr_at,
      w.cancelled_at, w.cancel_reason, c.name_en, c.name_ar,
      (select count(*)::int from public.duty_warnings e where e.academic_year_id = w.academic_year_id and e.staff_id = w.staff_id
         and e.week_start < w.week_start and e.cancelled_at is null),
      (select count(distinct (m.on_date, m.period))::int from public.missed_lesson_staff x join public.missed_lessons m on m.id = x.missed_id
         where x.warning_id = w.id and x.excused)
    from public.duty_warnings w
    join public.staff s on s.id = w.staff_id
    left join public.departments d on d.academic_year_id = w.academic_year_id and d.code = w.department_code
    left join public.staff i on i.id = w.issuer_id
    left join public.staff o on o.id = w.outcome_by
    left join public.staff c on c.id = w.cancelled_by
    where w.academic_year_id = app.current_year_id() and (p_id is null or w.id = p_id) and app.warning_visible(w.id)
    order by w.week_start desc, w.level desc, s.name_en;
end $$;

-- The lessons of one warning, for everyone who may read the warning (HR too).
create or replace function app.warning_lessons(p_id uuid)
returns table (on_date date, class_code text, period smallint, group_code text, subject_en text, subject_ar text, filled_at timestamptz, late_reason text, excused boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.warning_visible(p_id) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select m.on_date, m.class_code, m.period, m.group_code, coalesce(j.name_en, m.subject_code), coalesce(j.name_ar, ''), r.saved_at, r.late_reason, x.excused
    from public.missed_lesson_staff x join public.missed_lessons m on m.id = x.missed_id
    left join public.subjects j on j.academic_year_id = m.academic_year_id and j.code = m.subject_code
    left join public.lesson_registers r on r.academic_year_id = m.academic_year_id and r.on_date = m.on_date and r.class_code = m.class_code
      and r.period = m.period and r.group_code = m.group_code
    where x.warning_id = p_id order by m.on_date, m.period, m.class_code;
end $$;

-- ---------------------------------------------------------------------------
-- Acting on a warning
-- ---------------------------------------------------------------------------
create or replace function app.warning_data(w public.duty_warnings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('warning', w.id, 'level', w.level, 'week', w.week_start, 'nameEn', s.name_en, 'nameAr', s.name_ar)
  from public.staff s where s.id = w.staff_id
$$;

create or replace function app.reply_warning(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.duty_warnings;
begin
  select * into w from public.duty_warnings where id = p_id for update;
  if not found or not app.is_active_staff() or w.staff_id is distinct from app.current_staff_id() then raise exception 'not_authorised' using errcode = '42501'; end if;
  if w.cancelled_at is not null then raise exception 'warning_cancelled' using errcode = 'P0001'; end if;
  if w.outcome is not null or w.hr_text is not null then raise exception 'warning_closed' using errcode = 'P0001'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'text_required' using errcode = 'P0001'; end if;
  update public.duty_warnings set reply = left(trim(p_text), 2000), reply_at = now() where id = p_id;
  perform app.notify(w.issuer_id, 'warning_reply', p_id::text, app.warning_data(w));
end $$;

-- Level 1: explanation reviewed. Level 2: the extra follow-up. Level 3: minutes of the meeting and its decision.
create or replace function app.record_warning_outcome(p_id uuid, p_outcome text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.duty_warnings;
begin
  select * into w from public.duty_warnings where id = p_id for update;
  if not found or w.issuer_role = 'HR_HEAD' or app.issues_warning(w) is not true then raise exception 'not_authorised' using errcode = '42501'; end if;
  if w.cancelled_at is not null then raise exception 'warning_cancelled' using errcode = 'P0001'; end if;
  if w.hr_text is not null then raise exception 'warning_closed' using errcode = 'P0001'; end if;
  if not (coalesce(p_outcome, '') = any (case w.level when 1 then array['reviewed'] when 2 then array['follow_up'] else array['written_warning', 'hr_referral'] end)) then
    raise exception 'outcome_invalid' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'text_required' using errcode = 'P0001'; end if;
  if w.level < 3 and w.reply is null then raise exception 'reply_missing' using errcode = 'P0001'; end if;
  update public.duty_warnings set outcome = p_outcome, outcome_text = left(trim(p_text), 2000), outcome_at = now(), outcome_by = app.current_staff_id()
  where id = p_id;
  perform app.notify(w.staff_id, 'warning_outcome', p_id::text, app.warning_data(w));
  if p_outcome = 'hr_referral' then
    perform app.notify(h, 'warning_hr', p_id::text, app.warning_data(w)) from app.role_holders(w.academic_year_id, 'HR_HEAD', app.school_today()) h;
  end if;
end $$;

create or replace function app.record_hr_action(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.duty_warnings;
begin
  select * into w from public.duty_warnings where id = p_id for update;
  if not found or not app.can('warnings.hr') or w.staff_id = app.current_staff_id()
    or not (w.issuer_role = 'HR_HEAD' or w.outcome is not distinct from 'hr_referral') then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if w.cancelled_at is not null then raise exception 'warning_cancelled' using errcode = 'P0001'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'text_required' using errcode = 'P0001'; end if;
  update public.duty_warnings set hr_text = left(trim(p_text), 2000), hr_at = now(), hr_by = app.current_staff_id() where id = p_id;
  perform app.notify(w.staff_id, 'warning_outcome', p_id || ' HR', app.warning_data(w));
end $$;

-- A cancelled warning stays visible and no longer counts towards the next level.
create or replace function app.cancel_warning(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.duty_warnings;
begin
  select * into w from public.duty_warnings where id = p_id for update;
  if not found or w.staff_id = app.current_staff_id() or (app.can('warnings.read') or app.issues_warning(w)) is not true then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if w.cancelled_at is not null then raise exception 'warning_cancelled' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  update public.duty_warnings set cancelled_at = now(), cancelled_by = app.current_staff_id(), cancel_reason = left(trim(p_reason), 300) where id = p_id;
  perform app.notify(w.staff_id, 'warning_cancelled', p_id::text, app.warning_data(w));
  if w.issuer_id is distinct from app.current_staff_id() then perform app.notify(w.issuer_id, 'warning_cancelled', p_id::text, app.warning_data(w)); end if;
end $$;

-- ---------------------------------------------------------------------------
-- Notices
-- ---------------------------------------------------------------------------
create or replace function app.see_notices() returns void
language sql security definer set search_path = '' as $$
  update public.staff_notices set seen_at = now() where staff_id = app.current_staff_id() and seen_at is null
$$;
create or replace function app.acknowledge_notice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff_notices set acknowledged_at = coalesce(acknowledged_at, now()), seen_at = coalesce(seen_at, now())
  where id = p_id and staff_id = app.current_staff_id();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Absence per subject (subjectAbsence() in follow-up.ts). Counted on reading; nothing is stored.
-- ---------------------------------------------------------------------------
create or replace function app.subject_absence(p_morning text, p_lesson text, p_result text, p_left boolean) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_morning = 'absent' then 'unexcused'
    when p_morning = 'excused' then 'excused'
    when p_lesson is distinct from 'absent' then null
    when p_morning = 'left_early' or p_left then 'excused'
    when p_result in ('in_class', 'clinic', 'counsellor', 'activity') then null
    else 'unexcused'
  end
$$;

create or replace function app.subject_attendance(p_building text, p_class text, p_student text)
returns table (student_no text, name_en text, name_ar text, class_code text, subject_code text, subject_en text, subject_ar text,
  weekly int, unexcused int, excused int, late int, late_unexcused_1 int, late_unexcused_2 int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_t2   date := (select t2_start from public.academic_years where id = v_year);
begin
  if not app.can('lessons.read', p_building) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    with pupil as (
      select s.id, s.student_no as no, s.name_en as en, s.name_ar as ar, se.class_code as class
      from public.student_enrolments se join public.students s on s.id = se.student_id
      join public.classes c on c.academic_year_id = v_year and c.code = se.class_code
      where se.academic_year_id = v_year and c.building_code = p_building and (p_class is null or se.class_code = p_class)
        and (p_student is null or s.student_no = p_student) and (se.status = 'enrolled' or p_student is not null)
    ), morning as (
      select distinct on (e.student_id, r.on_date) e.student_id, r.on_date, r.class_code as class, e.status
      from pupil p join public.attendance_entries e on e.student_id = p.id
      join public.attendance_registers r on r.id = e.register_id and r.completed_at is not null and r.academic_year_id = v_year
      order by e.student_id, r.on_date, e.updated_at desc
    ), away as (
      -- A day's absence: every lesson of the student that day, from the timetable of that date.
      select m.student_id, l.subject_code as subject, app.subject_absence(m.status, null, null, false) as kind
      from morning m
      join public.timetable_lessons l on l.timetable_id = app.timetable_on(v_year, m.on_date) and l.weekday = extract(dow from m.on_date)::int and l.class_code = m.class
      where m.status in ('absent', 'excused') and (l.group_code = '' or exists (
        select 1 from public.lesson_group_members g where g.academic_year_id = v_year and g.class_code = l.class_code
          and g.subject_code = l.subject_code and g.group_code = l.group_code and g.student_id = m.student_id))
    ), marks as (
      select e.student_id, r.subject_code as subject, r.on_date, e.status, e.reason, m.status as morning, k.result,
        exists (select 1 from public.lesson_checks lk join public.lesson_registers lr on lr.id = lk.register_id
                where lk.student_id = e.student_id and lr.on_date = r.on_date and lr.academic_year_id = v_year and lr.period <= r.period and lk.result = 'left') as left_school
      from pupil p join public.lesson_entries e on e.student_id = p.id
      join public.lesson_registers r on r.id = e.register_id and r.academic_year_id = v_year
      left join morning m on m.student_id = e.student_id and m.on_date = r.on_date
      left join public.lesson_checks k on k.register_id = r.id and k.student_id = e.student_id and k.kind = 'missing' and k.withdrawn_at is null
    ), counted as (
      select a.student_id, a.subject, a.kind, 0 as late, 0 as l1, 0 as l2 from away a
      union all
      select m.student_id, m.subject,
        case when m.status = 'absent' and coalesce(m.morning, '') not in ('absent', 'excused') then app.subject_absence(m.morning, m.status, m.result, m.left_school) end,
        (m.status = 'late')::int,
        (m.status = 'late' and m.reason is null and (v_t2 is null or m.on_date < v_t2))::int,
        (m.status = 'late' and m.reason is null and m.on_date >= v_t2)::int
      from marks m
    ), total as (
      select c.student_id, c.subject, count(*) filter (where c.kind = 'unexcused')::int as un, count(*) filter (where c.kind = 'excused')::int as ex,
        sum(c.late)::int as late, sum(c.l1)::int as l1, sum(coalesce(c.l2, 0))::int as l2
      from counted c group by c.student_id, c.subject
    )
    select p.no, p.en, p.ar, p.class, t.subject, coalesce(j.name_en, t.subject), coalesce(j.name_ar, ''),
      (select count(*)::int from public.timetable_lessons l where l.timetable_id = app.timetable_on(v_year, app.school_today()) and l.class_code = p.class
         and l.subject_code = t.subject and (l.group_code = '' or exists (
           select 1 from public.lesson_group_members g where g.academic_year_id = v_year and g.class_code = l.class_code
             and g.subject_code = l.subject_code and g.group_code = l.group_code and g.student_id = p.id))),
      t.un, t.ex, t.late, t.l1, t.l2
    from total t join pupil p on p.id = t.student_id
    left join public.subjects j on j.academic_year_id = v_year and j.code = t.subject
    where t.un + t.ex + t.late > 0
    order by p.class, p.en, p.no, j.name_en;
end $$;

-- ---------------------------------------------------------------------------
-- Lateness marks: proposed automatically, counted only after two approvals
-- ---------------------------------------------------------------------------
create or replace function app.sync_deductions(p_year uuid, p_students uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from  int := app.target_number(p_year, 'LESSON_LATE')::int;
  v_marks numeric := app.target_number(p_year, 'LESSON_LATE_MARK');
begin
  if v_from is null or v_marks is null then return; end if;
  with lates as (
    select e.student_id, r.subject_code, case when r.on_date >= y.t2_start then 2 else 1 end as term, count(*)::int as n
    from public.lesson_entries e join public.lesson_registers r on r.id = e.register_id
    join public.academic_years y on y.id = r.academic_year_id
    where r.academic_year_id = p_year and e.student_id = any (p_students) and e.status = 'late' and e.reason is null
    group by 1, 2, 3
  )
  update public.mark_deductions d set withdrawn_at = now()
  where d.academic_year_id = p_year and d.student_id = any (p_students) and d.withdrawn_at is null
    and d.number > coalesce((select l.n from lates l where l.student_id = d.student_id and l.subject_code = d.subject_code and l.term = d.term), 0);
  -- A lateness that comes back is a new one: both decide again.
  insert into public.mark_deductions (academic_year_id, student_id, subject_code, term, number, marks)
  select p_year, l.student_id, l.subject_code, l.term, g, v_marks
  from (
    select e.student_id, r.subject_code, case when r.on_date >= y.t2_start then 2 else 1 end as term, count(*)::int as n
    from public.lesson_entries e join public.lesson_registers r on r.id = e.register_id
    join public.academic_years y on y.id = r.academic_year_id
    where r.academic_year_id = p_year and e.student_id = any (p_students) and e.status = 'late' and e.reason is null
    group by 1, 2, 3
  ) l, generate_series(v_from, l.n) g
  on conflict (academic_year_id, student_id, subject_code, term, number) do update
    set withdrawn_at = null, proposed_at = now(), marks = excluded.marks, head_ok = null, head_by = null, head_at = null,
      senior_ok = null, senior_by = null, senior_at = null, reject_reason = null
    where public.mark_deductions.withdrawn_at is not null;
end $$;

create or replace function app.lates_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select x.academic_year_id as year, array_agg(distinct c.student_id) as students from changed c
    join public.lesson_registers x on x.id = c.register_id group by x.academic_year_id
  loop
    perform app.sync_deductions(r.year, r.students);
  end loop;
  return null;
end $$;
create trigger lesson_entries_lates_insert after insert on public.lesson_entries
  referencing new table as changed for each statement execute function app.lates_changed();
create trigger lesson_entries_lates_update after update on public.lesson_entries
  referencing new table as changed for each statement execute function app.lates_changed();
create trigger lesson_entries_lates_delete after delete on public.lesson_entries
  referencing old table as changed for each statement execute function app.lates_changed();

create or replace function app.deduction_list()
returns table (id uuid, student_no text, name_en text, name_ar text, class_code text, subject_en text, subject_ar text,
  department_code text, term smallint, number smallint, marks numeric, late_on date, minutes smallint, proposed_at timestamptz,
  head_ok boolean, head_en text, head_ar text, head_at timestamptz, senior_ok boolean, senior_en text, senior_ar text, senior_at timestamptz,
  reject_reason text, as_head boolean, as_senior boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
begin
  if not (app.can('department.read') or app.can('warnings.read')) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    with row_of as (
      select d.*, j.name_en as s_en, j.name_ar as s_ar, j.department_code as dept, se.class_code as class,
        app.heads_department(v_year, j.department_code, c.grade) as is_head, app.leads_department(v_year, j.department_code) as is_senior
      from public.mark_deductions d
      join public.subjects j on j.academic_year_id = v_year and j.code = d.subject_code
      join public.student_enrolments se on se.academic_year_id = v_year and se.student_id = d.student_id
      join public.classes c on c.academic_year_id = v_year and c.code = se.class_code
      where d.academic_year_id = v_year and d.withdrawn_at is null
    )
    select x.id, s.student_no, s.name_en, s.name_ar, x.class, x.s_en, x.s_ar, x.dept, x.term, x.number, x.marks, n.on_date, n.minutes_late, x.proposed_at,
      x.head_ok, h.name_en, h.name_ar, x.head_at, x.senior_ok, v.name_en, v.name_ar, x.senior_at, x.reject_reason, x.is_head, x.is_senior
    from row_of x
    join public.students s on s.id = x.student_id
    left join public.staff h on h.id = x.head_by
    left join public.staff v on v.id = x.senior_by
    left join lateral (
      select r.on_date, e.minutes_late from public.lesson_entries e join public.lesson_registers r on r.id = e.register_id
      join public.academic_years y on y.id = r.academic_year_id
      where r.academic_year_id = v_year and e.student_id = x.student_id and r.subject_code = x.subject_code and e.status = 'late' and e.reason is null
        and (case when r.on_date >= y.t2_start then 2 else 1 end) = x.term
      order by r.on_date, r.period offset x.number - 1 limit 1) n on true
    where x.is_head or x.is_senior or app.can('warnings.read')
    order by x.dept, x.class, s.name_en, s.student_no, x.s_en, x.term, x.number;
end $$;

-- A decision as head of department or as senior leader; two different people. It can be changed until the
-- other person has decided.
create or replace function app.decide_deductions(p_ids uuid[], p_approve boolean, p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := app.current_staff_id();
  v_reason text := nullif(left(trim(p_reason), 300), '');
  v_dept   text;
  v_grade  int;
  v_done   int := 0;
  d        public.mark_deductions;
begin
  if coalesce(cardinality(p_ids), 0) = 0 or p_approve is null then raise exception 'none_chosen' using errcode = 'P0001'; end if;
  if not p_approve and v_reason is null then raise exception 'reason_required' using errcode = 'P0001'; end if;
  for d in select * from public.mark_deductions where id = any (p_ids) order by id for update loop
    select j.department_code, c.grade into v_dept, v_grade
    from public.subjects j, public.student_enrolments se join public.classes c on c.academic_year_id = se.academic_year_id and c.code = se.class_code
    where j.academic_year_id = d.academic_year_id and j.code = d.subject_code and se.academic_year_id = d.academic_year_id and se.student_id = d.student_id;
    if app.heads_department(d.academic_year_id, v_dept, v_grade) and d.senior_by is distinct from v_me then
      if d.withdrawn_at is not null then raise exception 'deduction_withdrawn' using errcode = 'P0001'; end if;
      if d.senior_ok is not null and d.head_ok is not null then raise exception 'already_decided' using errcode = 'P0001'; end if;
      update public.mark_deductions set head_ok = p_approve, head_by = v_me, head_at = now(),
        reject_reason = case when p_approve then case when senior_ok = false then reject_reason end else v_reason end where id = d.id;
    elsif app.leads_department(d.academic_year_id, v_dept) and d.head_by is distinct from v_me then
      if d.withdrawn_at is not null then raise exception 'deduction_withdrawn' using errcode = 'P0001'; end if;
      if d.senior_ok is not null and d.head_ok is not null then raise exception 'already_decided' using errcode = 'P0001'; end if;
      update public.mark_deductions set senior_ok = p_approve, senior_by = v_me, senior_at = now(),
        reject_reason = case when p_approve then case when head_ok = false then reject_reason end else v_reason end where id = d.id;
    else
      raise exception 'not_authorised' using errcode = '42501';
    end if;
    v_done := v_done + 1;
  end loop;
  if v_done = 0 then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v_done;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.week_start(uuid, date), app.target_number(uuid, text), app.role_holders(uuid, text, date), app.notify(uuid, text, text, jsonb),
  app.close_lesson_day(uuid, date), app.issue_warning(uuid, uuid, date, int), app.close_lesson_week(uuid, date), app.close_lessons(),
  app.excuse_lessons(uuid, uuid, date, boolean), app.record_teacher_absence(uuid, date, date, text), app.remove_teacher_absence(uuid), app.teacher_list(),
  app.lessons_to_cover(date), app.missed_list(date, date), app.issues_warning(public.duty_warnings), app.warning_list(uuid), app.warning_lessons(uuid),
  app.warning_data(public.duty_warnings), app.reply_warning(uuid, text), app.record_warning_outcome(uuid, text, text), app.record_hr_action(uuid, text),
  app.cancel_warning(uuid, text), app.see_notices(), app.acknowledge_notice(uuid), app.subject_absence(text, text, text, boolean),
  app.subject_attendance(text, text, text), app.sync_deductions(uuid, uuid[]), app.lates_changed(), app.deduction_list(),
  app.decide_deductions(uuid[], boolean, text) from public, anon, authenticated;
grant execute on function app.record_teacher_absence(uuid, date, date, text), app.remove_teacher_absence(uuid), app.teacher_list(), app.lessons_to_cover(date),
  app.missed_list(date, date), app.warning_list(uuid), app.warning_lessons(uuid), app.reply_warning(uuid, text),
  app.record_warning_outcome(uuid, text, text), app.record_hr_action(uuid, text), app.cancel_warning(uuid, text), app.see_notices(),
  app.acknowledge_notice(uuid), app.subject_absence(text, text, text, boolean), app.subject_attendance(text, text, text), app.deduction_list(),
  app.decide_deductions(uuid[], boolean, text) to authenticated;

create or replace function public.record_teacher_absence(p_staff uuid, p_from date, p_to date, p_reason text) returns int
language sql security invoker set search_path = '' as $$ select app.record_teacher_absence(p_staff, p_from, p_to, p_reason) $$;
create or replace function public.remove_teacher_absence(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select app.remove_teacher_absence(p_id) $$;
create or replace function public.teacher_list()
returns table (staff_id uuid, name_en text, name_ar text, departments text[])
language sql stable security invoker set search_path = '' as $$ select * from app.teacher_list() $$;
create or replace function public.lessons_to_cover(p_date date)
returns table (class_code text, building_code text, period smallint, group_code text, subject_en text, subject_ar text, room text,
  teachers_en text[], teachers_ar text[], covers_en text[], covers_ar text[], recorded boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.lessons_to_cover(p_date) $$;
create or replace function public.missed_list(p_from date, p_to date)
returns table (id uuid, on_date date, class_code text, grade smallint, building_code text, period smallint, group_code text,
  subject_en text, subject_ar text, department_code text, kind text, filled_at timestamptz, late_reason text,
  staff_ids uuid[], staff_en text[], staff_ar text[], excused boolean[], mine boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.missed_list(p_from, p_to) $$;
create or replace function public.warning_list(p_id uuid default null)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, department_code text, department_en text, department_ar text,
  level smallint, week_start date, lessons smallint, issued_at timestamptz, issuer_role text, issuer_en text, issuer_ar text,
  acts boolean, acts_hr boolean, cancels boolean, reply text, reply_at timestamptz,
  outcome text, outcome_text text, outcome_at timestamptz, outcome_en text, outcome_ar text, hr_text text, hr_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, cancelled_en text, cancelled_ar text, earlier int, now_excused int)
language sql stable security invoker set search_path = '' as $$ select * from app.warning_list(p_id) $$;
create or replace function public.warning_lessons(p_id uuid)
returns table (on_date date, class_code text, period smallint, group_code text, subject_en text, subject_ar text, filled_at timestamptz, late_reason text, excused boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.warning_lessons(p_id) $$;
create or replace function public.reply_warning(p_id uuid, p_text text) returns void
language sql security invoker set search_path = '' as $$ select app.reply_warning(p_id, p_text) $$;
create or replace function public.record_warning_outcome(p_id uuid, p_outcome text, p_text text) returns void
language sql security invoker set search_path = '' as $$ select app.record_warning_outcome(p_id, p_outcome, p_text) $$;
create or replace function public.record_hr_action(p_id uuid, p_text text) returns void
language sql security invoker set search_path = '' as $$ select app.record_hr_action(p_id, p_text) $$;
create or replace function public.cancel_warning(p_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select app.cancel_warning(p_id, p_reason) $$;
create or replace function public.see_notices() returns void
language sql security invoker set search_path = '' as $$ select app.see_notices() $$;
create or replace function public.acknowledge_notice(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select app.acknowledge_notice(p_id) $$;
create or replace function public.subject_attendance(p_building text, p_class text default null, p_student text default null)
returns table (student_no text, name_en text, name_ar text, class_code text, subject_code text, subject_en text, subject_ar text,
  weekly int, unexcused int, excused int, late int, late_unexcused_1 int, late_unexcused_2 int)
language sql stable security invoker set search_path = '' as $$ select * from app.subject_attendance(p_building, p_class, p_student) $$;
create or replace function public.deduction_list()
returns table (id uuid, student_no text, name_en text, name_ar text, class_code text, subject_en text, subject_ar text,
  department_code text, term smallint, number smallint, marks numeric, late_on date, minutes smallint, proposed_at timestamptz,
  head_ok boolean, head_en text, head_ar text, head_at timestamptz, senior_ok boolean, senior_en text, senior_ar text, senior_at timestamptz,
  reject_reason text, as_head boolean, as_senior boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.deduction_list() $$;
create or replace function public.decide_deductions(p_ids uuid[], p_approve boolean, p_reason text default null) returns int
language sql security invoker set search_path = '' as $$ select app.decide_deductions(p_ids, p_approve, p_reason) $$;
-- The counting rule itself, so a test can check it against the app's copy.
create or replace function public.subject_absence(p_morning text, p_lesson text, p_result text, p_left boolean) returns text
language sql immutable security invoker set search_path = '' as $$ select app.subject_absence(p_morning, p_lesson, p_result, p_left) $$;

revoke all on function public.record_teacher_absence(uuid, date, date, text), public.remove_teacher_absence(uuid), public.teacher_list(), public.lessons_to_cover(date),
  public.missed_list(date, date), public.warning_list(uuid), public.warning_lessons(uuid), public.reply_warning(uuid, text),
  public.record_warning_outcome(uuid, text, text), public.record_hr_action(uuid, text), public.cancel_warning(uuid, text), public.see_notices(),
  public.acknowledge_notice(uuid), public.subject_attendance(text, text, text), public.deduction_list(),
  public.decide_deductions(uuid[], boolean, text), public.subject_absence(text, text, text, boolean) from public, anon;
grant execute on function public.record_teacher_absence(uuid, date, date, text), public.remove_teacher_absence(uuid), public.teacher_list(), public.lessons_to_cover(date),
  public.missed_list(date, date), public.warning_list(uuid), public.warning_lessons(uuid), public.reply_warning(uuid, text),
  public.record_warning_outcome(uuid, text, text), public.record_hr_action(uuid, text), public.cancel_warning(uuid, text), public.see_notices(),
  public.acknowledge_notice(uuid), public.subject_attendance(text, text, text), public.deduction_list(),
  public.decide_deductions(uuid[], boolean, text), public.subject_absence(text, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- The scheduled job (pg_cron, part of Supabase): every 15 minutes; it acts only after a day's last lesson.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('nvs-close-lessons', '*/15 * * * *', 'select app.close_lessons()');
