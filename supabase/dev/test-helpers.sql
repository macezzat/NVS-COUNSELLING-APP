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
  -- HR cases point to the warnings and are kept as evidence: lift the guard for the invented ones only here.
  alter table public.hr_case_steps disable trigger hr_case_steps_keep;
  alter table public.hr_cases disable trigger hr_cases_keep;
  delete from public.hr_case_steps where true;
  delete from public.hr_cases where true;
  alter table public.hr_case_steps enable trigger hr_case_steps_keep;
  alter table public.hr_cases enable trigger hr_cases_keep;
  delete from public.duty_warnings where true;
  delete from public.staff_notices where true;
  delete from public.teacher_absences where true;
end $$;

-- Takes the signature of an invented person away, for the test of the first sign-in: the pictures go to the closed
-- account "signatures.old@nvs-dev.test", because signed entries still point to them.
create or replace function public.dev_reset_signature(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old uuid;
begin
  perform app.dev_only();
  insert into public.staff (email, name_en, active) values ('signatures.old@nvs-dev.test', 'Test Old Signatures', false) on conflict (email) do nothing;
  select id into v_old from public.staff where email = 'signatures.old@nvs-dev.test';
  alter table public.staff_signatures disable trigger staff_signatures_keep;
  alter table public.acknowledgements disable trigger acknowledgements_keep;
  update public.staff_signatures set staff_id = v_old where staff_id = (select id from public.staff where email = p_email and email like '%@nvs-dev.test');
  delete from public.acknowledgements where staff_id = (select id from public.staff where email = p_email and email like '%@nvs-dev.test') and ref_id is null;
  alter table public.staff_signatures enable trigger staff_signatures_keep;
  alter table public.acknowledgements enable trigger acknowledgements_keep;
end $$;

-- Changes one sealed entry of the log, checks the seals, and takes everything back. Returns what the check said before and after.
create or replace function public.dev_tamper_test() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  perform app.dev_only();
  begin
    perform app.seal_audit();
    v_out := jsonb_build_object('before', (select broken_at is null and checked > 0 from app.check_seals(3)));
    begin
      update public.audit_log set reason = 'changed' where id = (select last_id from public.audit_seals order by id desc limit 1);
    exception when insufficient_privilege then
      v_out := v_out || '{"blocked": true}';
    end;
    alter table public.audit_log disable trigger audit_log_keep;
    update public.audit_log set reason = 'changed' where id = (select last_id from public.audit_seals order by id desc limit 1);
    v_out := v_out || jsonb_build_object('after', (select broken_at is null from app.check_seals(3)));
    raise exception 'undo' using errcode = 'P0099', detail = v_out::text;
  exception when sqlstate 'P0099' then
    get stacked diagnostics v_out = pg_exception_detail;
  end;
  return v_out;
end $$;

revoke all on function app.dev_only(), public.dev_missed_week(text, date, int, text, text), public.dev_lates(text, text, date, int),
  public.dev_clear_follow_up(), public.dev_reset_signature(text), public.dev_tamper_test() from public, anon;
grant execute on function public.dev_missed_week(text, date, int, text, text), public.dev_lates(text, text, date, int),
  public.dev_clear_follow_up(), public.dev_reset_signature(text), public.dev_tamper_test() to authenticated;

-- ---------------------------------------------------------------------------
-- Meetings and calendars (step 8D)
-- ---------------------------------------------------------------------------
create or replace function public.dev_clear_meetings() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  delete from public.meetings where true;
  delete from public.busy_times where true;
  delete from public.staff_notices where kind like 'meeting\_%';
end $$;
-- Moves the clock of a meeting: its answer deadline has passed ('due'), it starts now ('over'), or it was confirmed yesterday ('yesterday').
create or replace function public.dev_age_meeting(p_id uuid, p_what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  if p_what = 'due' then update public.meetings set sent_at = now() - interval '2 days', reply_due_at = now() - interval '1 minute' where id = p_id; end if;
  if p_what = 'over' then update public.meetings set starts_at = now() - interval '1 minute', ends_at = now() + interval '29 minutes' where id = p_id; end if;
  if p_what = 'yesterday' then update public.meetings set confirmed_at = now() - interval '1 day' where id = p_id; end if;
end $$;
create or replace function public.dev_run_meetings() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  perform app.run_meetings();
end $$;
-- The answer deadline of the database, for comparison with replyDue() in src/lib/meetings/rules.ts.
create or replace function public.dev_reply_due(p_sent timestamptz, p_start timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.dev_only();
  return app.reply_due(app.current_year_id(), p_sent, p_start);
end $$;
revoke all on function public.dev_clear_meetings(), public.dev_age_meeting(uuid, text), public.dev_run_meetings(), public.dev_reply_due(timestamptz, timestamptz) from public, anon;
grant execute on function public.dev_clear_meetings(), public.dev_age_meeting(uuid, text), public.dev_run_meetings(), public.dev_reply_due(timestamptz, timestamptz) to authenticated;

-- Step 8C-2 (HR record). Makes an escalation or an HR case older, to test the six months and the lifting.
create or replace function public.dev_age_warning(p_id uuid, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  update public.duty_warnings set issued_at = issued_at - make_interval(days => p_days) where id = p_id;
end $$;

create or replace function public.dev_age_case(p_id uuid, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.dev_only();
  alter table public.hr_case_steps disable trigger hr_case_steps_keep;
  update public.hr_cases set known_on = known_on - p_days where id = p_id;
  update public.hr_case_steps set on_date = on_date - p_days where case_id = p_id;
  alter table public.hr_case_steps enable trigger hr_case_steps_keep;
end $$;

-- The levels the nightly job gives a past day of a building with these confirmations
-- ([{"task": 18, "slot": "", "at": 441}], minutes after midnight). Nothing is kept: the block is rolled back.
create or replace function public.dev_duty_day(p_date date, p_building text, p_conf jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform app.dev_only();
  begin
    delete from public.task_confirmations where on_date = p_date and building_code = p_building;
    insert into public.task_confirmations (academic_year_id, on_date, building_code, task_no, slot, confirmed_at, staff_id)
    select app.current_year_id(), p_date, p_building, (c ->> 'task')::smallint, c ->> 'slot',
      app.bahrain(p_date, time '00:00') + make_interval(mins => (c ->> 'at')::int), app.current_staff_id()
    from jsonb_array_elements(p_conf) c;
    select coalesce(jsonb_agg(jsonb_build_object('taskNo', d.task_no, 'slot', d.slot, 'dueMinutes', d.due_minutes, 'doneMinutes', d.done_minutes, 'level', d.level)
      order by d.task_no, d.slot), '[]') into v
    from app.duty_day(app.current_year_id(), p_date, p_building) d;
    raise exception 'dev_rollback';
  exception when raise_exception then
    if sqlerrm <> 'dev_rollback' then raise; end if;
  end;
  return v;
end $$;

revoke all on function public.dev_age_warning(uuid, int), public.dev_age_case(uuid, int), public.dev_duty_day(date, text, jsonb) from public, anon;
grant execute on function public.dev_age_warning(uuid, int), public.dev_age_case(uuid, int), public.dev_duty_day(date, text, jsonb) to authenticated;
