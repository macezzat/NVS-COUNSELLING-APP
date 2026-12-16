-- DEVELOPMENT PROJECT ONLY. Never run this on the pilot: it is not a migration.
-- Lets the automated tests and a demo create past weeks of lesson follow-up for the INVENTED staff and
-- pupils, and clear them again. Every function works only for a signed-in @nvs-dev.test account.

create or replace function app.dev_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where id = app.current_staff_id() and active and email like '%@nvs-dev.test')
    or exists (select 1 from public.staff where active and email not like '%@%.test') then
    raise exception 'development_project_only' using errcode = '42501';
  end if;
end $$;

-- A week in which a teacher did not record p_lessons lessons of a class; then the week is closed as the job does.
create or replace function public.dev_missed_week(p_teacher text, p_week date, p_lessons int, p_class text, p_subject text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_id   uuid;
begin
  perform app.dev_only();
  for i in 0..p_lessons - 1 loop
    insert into public.missed_lessons (academic_year_id, on_date, class_code, grade, building_code, period, subject_code, department_code, kind)
    select v_year, p_week + i % 5, c.code, c.grade, c.building_code, 1 + i / 5, j.code, j.department_code, 'missed'
    from public.classes c, public.subjects j
    where c.academic_year_id = v_year and c.code = p_class and j.academic_year_id = v_year and j.code = p_subject
    returning id into strict v_id;
    insert into public.missed_lesson_staff (missed_id, staff_id) select v_id, id from public.staff where email = p_teacher;
  end loop;
  perform app.close_lesson_week(v_year, p_week);
end $$;

-- A pupil late to p_count lessons of a subject on the school days up to p_until.
create or replace function public.dev_lates(p_student_no text, p_subject text, p_until date, p_count int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_reg  uuid;
  r      record;
  d      date;
begin
  perform app.dev_only();
  select se.student_id, se.class_code into strict r from public.student_enrolments se join public.students s on s.id = se.student_id
  where se.academic_year_id = v_year and s.student_no = p_student_no;
  for d in select g::date from generate_series(p_until - 60, p_until, interval '1 day') g where app.is_school_day(v_year, g::date) order by g desc limit p_count loop
    insert into public.lesson_registers (academic_year_id, on_date, class_code, period, group_code, subject_code, is_cover, saved_at)
    values (v_year, d, r.class_code, 1, 'DEV_' || p_subject, p_subject, false, (d + time '08:00') at time zone 'Asia/Bahrain')
    on conflict (academic_year_id, on_date, class_code, period, group_code) do update set is_cover = false
    returning id into v_reg;
    insert into public.lesson_entries (register_id, student_id, status, minutes_late) values (v_reg, r.student_id, 'late', 4)
    on conflict (register_id, student_id) do update set status = 'late', minutes_late = 4, reason = null;
  end loop;
end $$;

-- Clears lessons not recorded, warnings, notices and teacher absences (all invented).
create or replace function public.dev_clear_follow_up() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  delete from public.missed_lessons where true;
  delete from public.duty_warnings where true;
  delete from public.staff_notices where true;
  delete from public.teacher_absences where true;
end $$;

revoke all on function app.dev_only(), public.dev_missed_week(text, date, int, text, text), public.dev_lates(text, text, date, int),
  public.dev_clear_follow_up() from public, anon;
grant execute on function public.dev_missed_week(text, date, int, text, text), public.dev_lates(text, text, date, int),
  public.dev_clear_follow_up() to authenticated;
