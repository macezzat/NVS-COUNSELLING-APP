-- Step 8D: meetings and calendars. Every change of a meeting and every look at a calendar goes through here.
-- The same rules as src/lib/meetings/rules.ts (answer deadline, clashes, confirmation): change both together.
-- Times arrive as Bahrain clock times and are stored as timestamps.

create or replace function app.bahrain(p_date date, p_time time) returns timestamptz
language sql stable set search_path = '' as $$ select (p_date + p_time) at time zone 'Asia/Bahrain' $$;

-- ---------------------------------------------------------------------------
-- Signing: what only follows for somebody else is not signed, and opening a request is only reading
-- ---------------------------------------------------------------------------
create or replace function app.sign_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.signature_id := null;
  if new.actor_staff_id is not null and pg_trigger_depth() <= 2
    and new.action not in ('view', 'sign_in', 'sign_out')
    and not (new.entity = 'duty_warnings' and new.action = 'insert')
    and not (new.entity in ('alert_receipts', 'staff_notices') and new.after ->> 'acknowledged_at' is not distinct from new.before ->> 'acknowledged_at')
    -- Another person's notice, closed because the meeting has changed.
    and not (new.entity = 'staff_notices' and new.after ->> 'staff_id' is distinct from new.actor_staff_id::text)
    and not (new.entity = 'meeting_people' and new.action = 'update' and new.after - 'seen_at' = new.before - 'seen_at')
  then
    new.signature_id := app.current_signature(new.actor_staff_id);
    -- The year is not checked here: applying a new year would stop itself. The app asks again each year.
    if new.signature_id is null
      or (new.entity not in ('staff_signatures', 'acknowledgements') and cardinality(app.texts_due(new.actor_staff_id, false)) > 0) then
      raise exception 'signature_required' using errcode = 'P0001';
    end if;
  end if;
  new.row_hash := app.audit_hash(new);
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Calendars
-- ---------------------------------------------------------------------------
-- Is this person held by the meeting? The organiser, whoever approved, and everyone required at a final time.
create or replace function app.attends(p_meeting public.meetings, p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_meeting.organiser_id = p_staff or exists (
    select 1 from public.meeting_people p where p.meeting_id = p_meeting.id and p.staff_id = p_staff
      and (p.answer = 'approved' or (p.required and p_meeting.final_at is not null)))
$$;

-- Everything in the calendars of some people. soft: "on duty", a meeting is possible. Internal: it says why.
create or replace function app.calendar_rows(p_staff uuid[], p_from date, p_to date)
returns table (staff_id uuid, starts_at timestamptz, ends_at timestamptz, kind text, soft boolean, title_en text, title_ar text, place text, ref uuid)
language sql stable security definer set search_path = '' as $$
  with y as (select app.current_year_id() as id),
  who as (select distinct u.x as id from unnest(p_staff) u(x)),
  day as materialized (
    select g::date as d, extract(dow from g::date)::int as wd, app.is_school_day(y.id, g::date) as school, app.timetable_on(y.id, g::date) as timetable
    from y, generate_series(p_from, p_to, interval '1 day') g
  ),
  away as (
    select a.staff_id, a.on_date from public.teacher_absences a join who on who.id = a.staff_id where a.on_date between p_from and p_to
    union
    select a.staff_id, a.on_date from public.staff_absences a join who on who.id = a.staff_id where a.on_date between p_from and p_to
  ),
  lesson as (
    select l.*, c.schedule, j.name_en, j.name_ar from public.timetable_lessons l, y, public.classes c, public.subjects j
    where l.academic_year_id = y.id and c.academic_year_id = y.id and c.code = l.class_code and j.academic_year_id = y.id and j.code = l.subject_code
      and l.timetable_id in (select timetable from day)
  ),
  row_of as (
    select t.staff_id, app.bahrain(day.d, app.bell_time(y.id, 'P' || l.period || '_START', l.schedule)) as starts_at,
      app.bahrain(day.d, app.bell_time(y.id, 'P' || l.period || '_END', l.schedule)) as ends_at,
      'lesson' as kind, false as soft, l.class_code || ' ' || l.name_en as title_en, l.class_code || ' ' || coalesce(nullif(l.name_ar, ''), l.name_en) as title_ar,
      l.room as place, null::uuid as ref
    from y, day join lesson l on l.timetable_id = day.timetable and l.weekday = day.wd
    join public.timetable_lesson_teachers t on t.lesson_id = l.id join who on who.id = t.staff_id
    where day.school and not exists (select 1 from away a where a.staff_id = t.staff_id and a.on_date = day.d)
    union all
    select k.staff_id, app.bahrain(k.on_date, app.bell_time(y.id, 'P' || k.period || '_START', c.schedule)),
      app.bahrain(k.on_date, app.bell_time(y.id, 'P' || k.period || '_END', c.schedule)),
      'cover', false, k.class_code, k.class_code, null, null
    from y join public.lesson_covers k on k.academic_year_id = y.id join who on who.id = k.staff_id
    join public.classes c on c.academic_year_id = y.id and c.code = k.class_code
    where k.on_date between p_from and p_to
    union all
    -- The supervisor's routine, also for whoever covers the building that day.
    select distinct ra.staff_id, app.bahrain(day.d, app.bell_time(y.id, r.event_code, s.code)) + make_interval(mins => r.offset_minutes),
      app.bahrain(day.d, app.bell_time(y.id, r.event_code, s.code)) + make_interval(mins => r.offset_minutes + greatest(r.duration_minutes, 5)),
      'duty', true, r.action_en, r.action_ar, b.code, null::uuid
    from y, day, public.role_assignments ra join who on who.id = ra.staff_id, public.buildings b, public.routine_items r, (values ('A'), ('B')) s(code)
    where day.school and ra.academic_year_id = y.id and ra.starts_on <= day.d and (ra.ends_on is null or ra.ends_on >= day.d)
      and (ra.role_code = 'BUILDING_SUPERVISOR' or (ra.role_code = 'COVER_1' and ra.ends_on = ra.starts_on))
      and b.academic_year_id = y.id and b.code = ra.building_code and b.schedule in (s.code, 'A+B')
      and r.academic_year_id = y.id and (r.applies_to in ('All', s.code) or (r.applies_to = 'Bus' and b.has_bus))
      and not exists (select 1 from away a where a.staff_id = ra.staff_id and a.on_date = day.d)
    union all
    -- The workbook gives these duties by day, without hours.
    select distinct x.staff_id, app.bahrain(day.d, time '00:00'), app.bahrain(day.d + 1, time '00:00'), 'duty_day', true, x.duty, x.duty, null, null::uuid
    from y, day join public.duty_assignments x on x.weekday = day.wd join who on who.id = x.staff_id
    where day.school and x.academic_year_id = y.id
      and not exists (select 1 from away a where a.staff_id = x.staff_id and a.on_date = day.d)
    union all
    select a.staff_id, app.bahrain(a.on_date, time '00:00'), app.bahrain(a.on_date + 1, time '00:00'), 'absence', false, '', '', null, null from away a
    union all
    select who.id, m.starts_at, m.ends_at, 'meeting', false, m.subject, m.subject, m.place, m.id
    from public.meetings m, who
    where m.status = 'confirmed' and m.starts_at < app.bahrain(p_to + 1, time '00:00') and m.ends_at > app.bahrain(p_from, time '00:00') and app.attends(m, who.id)
    union all
    select b.staff_id, b.starts_at, b.ends_at, 'own', false, coalesce(b.note, ''), coalesce(b.note, ''), null, b.id
    from public.busy_times b join who on who.id = b.staff_id
    where b.starts_at < app.bahrain(p_to + 1, time '00:00') and b.ends_at > app.bahrain(p_from, time '00:00')
  )
  select * from row_of where row_of.starts_at is not null and row_of.ends_at is not null
$$;

-- For others: only when, and whether the person is busy or on duty. p_except: a meeting being changed.
create or replace function app.busy_times_of(p_staff uuid[], p_from date, p_to date, p_except uuid)
returns table (staff_id uuid, starts_at timestamptz, ends_at timestamptz, soft boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  if cardinality(p_staff) > 200 or p_to < p_from or p_to > p_from + 31 then raise exception 'dates_invalid' using errcode = 'P0001'; end if;
  return query
    select distinct r.staff_id, r.starts_at, r.ends_at, r.soft from app.calendar_rows(p_staff, p_from, p_to) r
    join public.staff s on s.id = r.staff_id and s.active
    where r.kind <> 'meeting' or r.ref is distinct from p_except
    order by r.starts_at, r.staff_id, r.ends_at, r.soft;
end $$;

-- One's own calendar, with the reasons, and the meetings still to be agreed.
create or replace function app.my_calendar(p_from date, p_to date)
returns table (starts_at timestamptz, ends_at timestamptz, kind text, title_en text, title_ar text, place text, ref uuid, state text, escalation boolean, round smallint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := app.current_staff_id();
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  if p_to < p_from or p_to > p_from + 62 then raise exception 'dates_invalid' using errcode = 'P0001'; end if;
  return query
    select r.starts_at, r.ends_at, r.kind, r.title_en, r.title_ar, r.place, r.ref, null::text, false, null::smallint
    from app.calendar_rows(array[v_me], p_from, p_to) r where r.kind <> 'meeting'
    union all
    select m.starts_at, m.ends_at, 'meeting', m.subject, m.subject, m.place, m.id,
      case when p.answer = 'waiting' and m.final_at is null then 'to_answer' when m.status = 'confirmed' then 'confirmed' else 'waiting' end,
      m.kind = 'escalation', m.round
    from public.meetings m left join public.meeting_people p on p.meeting_id = m.id and p.staff_id = v_me
    where m.status in ('proposed', 'confirmed') and (m.organiser_id = v_me or p.answer <> 'declined')
      and m.starts_at < app.bahrain(p_to + 1, time '00:00') and m.ends_at > app.bahrain(p_from, time '00:00')
    order by 1, 2;
end $$;

-- Who can be invited: every active member of staff, with posts and groups. No email addresses.
create or replace function app.staff_directory()
returns table (staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, roles text[], departments text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select s.id, s.name_en, s.name_ar, p.en, p.ar,
      array(select distinct ra.role_code from public.role_assignments ra where ra.staff_id = s.id and ra.academic_year_id = v_year
            and ra.starts_on <= v_today and (ra.ends_on is null or ra.ends_on >= v_today)),
      coalesce((select t.departments from public.teachers t where t.academic_year_id = v_year and t.staff_id = s.id), '{}')
        || array(select h.department_code from public.department_heads h where h.academic_year_id = v_year and h.staff_id = s.id)
    from public.staff s left join lateral app.posts_on(s.id, v_today) p on true
    where s.active order by s.name_en;
end $$;

create or replace function app.save_busy_time(p_date date, p_start time, p_end time, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app.current_staff_id();
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  if p_date is null or p_start is null or p_end is null or p_end <= p_start or app.bahrain(p_date, p_end) <= now() or p_date > app.school_today() + 400 then
    raise exception 'time_invalid' using errcode = 'P0001';
  end if;
  insert into public.busy_times (staff_id, starts_at, ends_at, note)
  values (v_me, app.bahrain(p_date, p_start), app.bahrain(p_date, p_end), nullif(left(trim(p_note), 200), ''));
end $$;

create or replace function app.remove_busy_time(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.busy_times where id = p_id and staff_id = app.current_staff_id();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------
-- Until when to answer: MEET_REPLY_DAYS school days later at the same time, or MEET_REPLY_MIN minutes before the
-- meeting when that is sooner; the start itself for a meeting called later than that. Empty without the targets.
create or replace function app.reply_due(p_year uuid, p_sent timestamptz, p_start timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days  int := app.target_number(p_year, 'MEET_REPLY_DAYS')::int;
  v_min   int := app.target_number(p_year, 'MEET_REPLY_MIN')::int;
  v_last  timestamptz := p_start - make_interval(mins => v_min);
  v_clock time := (p_sent at time zone 'Asia/Bahrain')::time;
  d       date := (p_sent at time zone 'Asia/Bahrain')::date;
begin
  if v_days is null or v_min is null then return null; end if;
  if v_last <= p_sent then return p_start; end if;
  while v_days > 0 and app.bahrain(d, v_clock) < v_last loop
    d := d + 1;
    if app.is_school_day(p_year, d) then v_days := v_days - 1; end if;
  end loop;
  return least(v_last, app.bahrain(d, v_clock));
end $$;

create or replace function app.has_meeting(p_staff uuid, p_start timestamptz, p_end timestamptz, p_except uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  select exists (select 1 from public.meetings m where m.status = 'confirmed' and m.id is distinct from p_except
    and m.starts_at < p_end and m.ends_at > p_start and app.attends(m, p_staff))
$$;

-- Holds the calendars of some people until the change is saved, so that two meetings cannot be confirmed at once.
create or replace function app.hold_calendars(p_staff uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x uuid;
begin
  for x in select distinct u.x from unnest(p_staff) u(x) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('app.calendar.' || x, 0));
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Notices
-- ---------------------------------------------------------------------------
create or replace function app.meeting_data(m public.meetings, p_about uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('meeting', m.id, 'subject', m.subject, 'escalation', m.kind = 'escalation',
    'date', to_char(m.starts_at at time zone 'Asia/Bahrain', 'YYYY-MM-DD'), 'time', to_char(m.starts_at at time zone 'Asia/Bahrain', 'HH24:MI'),
    'nameEn', s.name_en, 'nameAr', s.name_ar)
  from public.staff s where s.id = p_about
$$;

-- To the people of a meeting, except whoever made the change; not to people who declined.
create or replace function app.tell_people(m public.meetings, p_kind text, p_ref text, p_organiser boolean) returns void
language sql security definer set search_path = '' as $$
  select app.notify(x.id, p_kind, p_ref, app.meeting_data(m, m.organiser_id))
  from (select p.staff_id as id from public.meeting_people p where p.meeting_id = m.id and p.answer <> 'declined'
        union select m.organiser_id where p_organiser) x
  where x.id is distinct from app.current_staff_id()
$$;

-- Notices that ask for something which is now done or over. p_staff null: everyone's.
create or replace function app.close_meeting_notices(p_meeting uuid, p_staff uuid, p_kinds text[]) returns void
language sql security definer set search_path = '' as $$
  update public.staff_notices set acknowledged_at = now()
  where kind = any (p_kinds) and data ->> 'meeting' = p_meeting::text and acknowledged_at is null and (p_staff is null or staff_id = p_staff)
$$;

-- ---------------------------------------------------------------------------
-- Confirming
-- ---------------------------------------------------------------------------
-- Confirms when every required person has approved. Somebody whose time was taken by another confirmed meeting
-- in the meantime holds it back, and the organiser is told.
create or replace function app.try_confirm(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  m     public.meetings;
  v_who uuid[];
  x     uuid;
  v_ok  boolean := true;
begin
  select * into m from public.meetings where id = p_id for update;
  if m.status <> 'proposed' or exists (select 1 from public.meeting_people where meeting_id = p_id and required and answer <> 'approved') then return false; end if;
  select array_agg(staff_id) || m.organiser_id into v_who from public.meeting_people where meeting_id = p_id and answer = 'approved';
  perform app.hold_calendars(v_who);
  foreach x in array v_who loop
    if app.has_meeting(x, m.starts_at, m.ends_at, p_id) then
      perform app.notify(m.organiser_id, 'meeting_clash', concat_ws(' ', p_id, m.round, x), app.meeting_data(m, x));
      v_ok := false;
    end if;
  end loop;
  if not v_ok then return false; end if;
  update public.meetings set status = 'confirmed', confirmed_at = now() where id = p_id returning * into m;
  perform app.close_meeting_notices(p_id, m.organiser_id, array['meeting_unanswered', 'meeting_clash', 'meeting_answer']);
  perform app.tell_people(m, 'meeting_confirmed', concat_ws(' ', p_id, m.round), true);
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Calling a meeting
-- ---------------------------------------------------------------------------
create or replace function app.check_meeting_time(p_date date, p_start time, p_minutes int) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_date is null or p_start is null or coalesce(p_minutes, 0) not between 5 and 480 or p_date > app.school_today() + 366
    or app.bahrain(p_date, p_start) <= now() then
    raise exception 'time_invalid' using errcode = 'P0001';
  end if;
end $$;

-- p_warning: the escalation the meeting is about; its staff member is always required.
create or replace function app.propose_meeting(p_warning uuid, p_subject text, p_notes text, p_place text, p_date date, p_start time, p_minutes int,
  p_required uuid[], p_optional uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me       uuid := app.current_staff_id();
  v_year     uuid := app.current_year_id();
  v_required uuid[] := coalesce(p_required, '{}');
  v_start    timestamptz;
  v_end      timestamptz;
  w          public.duty_warnings;
  m          public.meetings;
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  perform app.check_meeting_time(p_date, p_start, p_minutes);
  if coalesce(trim(p_place), '') = '' or (p_warning is null and coalesce(trim(p_subject), '') = '') then raise exception 'text_required' using errcode = 'P0001'; end if;
  if p_warning is not null then
    select * into w from public.duty_warnings where id = p_warning for update;
    if not found or not app.schedules_escalation(w) then raise exception 'not_authorised' using errcode = '42501'; end if;
    if exists (select 1 from public.meetings where warning_id = p_warning and status in ('proposed', 'confirmed')) then
      raise exception 'meeting_exists' using errcode = 'P0001';
    end if;
    v_required := v_required || w.staff_id;
  end if;
  if not exists (select 1 from unnest(v_required) u(x) where u.x <> v_me) then raise exception 'person_required' using errcode = 'P0001'; end if;
  if cardinality(v_required) + cardinality(coalesce(p_optional, '{}')) > 200 then raise exception 'too_many' using errcode = 'P0001'; end if;
  v_start := app.bahrain(p_date, p_start);
  v_end := v_start + make_interval(mins => p_minutes);
  perform app.hold_calendars(array[v_me]);
  if app.has_meeting(v_me, v_start, v_end, null) then raise exception 'meeting_clash' using errcode = 'P0001'; end if;

  insert into public.meetings (academic_year_id, kind, warning_id, organiser_id, subject, notes, place, starts_at, ends_at, reply_due_at)
  values (v_year, case when p_warning is null then 'staff' else 'escalation' end, p_warning, v_me,
    case when p_warning is null then left(trim(p_subject), 200) else '' end, nullif(left(trim(p_notes), 2000), ''), left(trim(p_place), 200),
    v_start, v_end, app.reply_due(v_year, now(), v_start))
  returning * into m;
  insert into public.meeting_people (meeting_id, staff_id, required)
  select m.id, s.id, s.id = any (v_required) from public.staff s
  where s.active and s.id <> v_me and (s.id = any (v_required) or s.id = any (p_optional));
  if not exists (select 1 from public.meeting_people where meeting_id = m.id and required)
    or (p_warning is not null and not exists (select 1 from public.meeting_people where meeting_id = m.id and staff_id = w.staff_id)) then
    raise exception 'person_required' using errcode = 'P0001';
  end if;
  perform app.tell_people(m, 'meeting_request', concat_ws(' ', m.id, m.round), false);
  return m.id;
end $$;

-- ---------------------------------------------------------------------------
-- Answering
-- ---------------------------------------------------------------------------
-- p_times: up to three other times, 'YYYY-MM-DD HH:MM' in Bahrain. After the meeting is confirmed an answer only
-- tells the organiser that the person cannot come; it stays confirmed for the others.
create or replace function app.answer_meeting(p_id uuid, p_answer text, p_reason text, p_times text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := app.current_staff_id();
  v_reason text := nullif(left(trim(p_reason), 500), '');
  v_about  boolean;
  v_times  timestamptz[];
  m        public.meetings;
  p        public.meeting_people;
begin
  select * into m from public.meetings where id = p_id for update;
  select * into p from public.meeting_people where meeting_id = p_id and staff_id = v_me;
  if m.id is null or p.id is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  if m.status not in ('proposed', 'confirmed') then raise exception 'meeting_closed' using errcode = 'P0001'; end if;
  if m.starts_at <= now() then raise exception 'meeting_over' using errcode = 'P0001'; end if;
  if coalesce(p_answer, '') not in ('approved', 'declined', 'other_time') then raise exception 'answer_invalid' using errcode = 'P0001'; end if;
  v_about := exists (select 1 from public.duty_warnings w where w.id = m.warning_id and w.staff_id = v_me);
  if p_answer = 'declined' and v_about then raise exception 'cannot_decline' using errcode = 'P0001'; end if;
  if v_reason is null and (p_answer = 'declined' or (p_answer = 'other_time' and v_about)) then raise exception 'reason_required' using errcode = 'P0001'; end if;

  if p_answer = 'other_time' then
    begin
      select array_agg(distinct u.x::timestamp at time zone 'Asia/Bahrain') into v_times from unnest(p_times) u(x) where trim(u.x) <> '';
    exception when others then
      raise exception 'time_invalid' using errcode = 'P0001';
    end;
    if cardinality(v_times) > 3 or exists (select 1 from unnest(v_times) u(x) where u.x <= now() or u.x > now() + interval '366 days') then raise exception 'time_invalid' using errcode = 'P0001'; end if;
    if v_times is null and v_reason is null then raise exception 'time_or_reason' using errcode = 'P0001'; end if;
  elsif p_answer = 'approved' then
    perform app.hold_calendars(array[v_me]);
    if app.has_meeting(v_me, m.starts_at, m.ends_at, p_id) then raise exception 'meeting_clash' using errcode = 'P0001'; end if;
    v_reason := null;
  end if;

  delete from public.meeting_suggestions where meeting_id = p_id and staff_id = v_me and round = m.round;
  insert into public.meeting_suggestions (meeting_id, staff_id, round, starts_at) select p_id, v_me, m.round, x from unnest(v_times) u(x);
  update public.meeting_people set answer = p_answer, reason = v_reason, answered_at = now(), seen_at = coalesce(seen_at, now()) where id = p.id;
  perform app.close_meeting_notices(p_id, v_me, array['meeting_request', 'meeting_moved', 'meeting_reminder', 'meeting_final', 'meeting_confirmed', 'meeting_details']);
  if p_answer <> 'approved' then
    perform app.notify(m.organiser_id, 'meeting_answer', concat_ws(' ', p_id, m.round, p_answer, extract(epoch from now())::bigint), app.meeting_data(m, v_me) || jsonb_build_object('answer', p_answer));
  else
    perform app.try_confirm(p_id);
  end if;
end $$;

-- Opening the request. Reading is recorded, not signed.
create or replace function app.see_meeting(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.meeting_people set seen_at = now() where meeting_id = p_id and staff_id = app.current_staff_id() and seen_at is null
$$;

-- ---------------------------------------------------------------------------
-- The organiser
-- ---------------------------------------------------------------------------
create or replace function app.meeting_to_run(p_id uuid) returns public.meetings
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  select * into m from public.meetings where id = p_id for update;
  if m.id is null or not app.runs_meeting(p_id) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if m.status not in ('proposed', 'confirmed') then raise exception 'meeting_closed' using errcode = 'P0001'; end if;
  if m.starts_at <= now() then raise exception 'meeting_over' using errcode = 'P0001'; end if;
  return m;
end $$;

-- Keeps the answers of this round and asks everyone again.
create or replace function app.next_round(m public.meetings) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.meeting_earlier_answers (meeting_id, round, staff_id, starts_at, sent_at, answer, reason, seen_at, answered_at)
  select m.id, m.round, p.staff_id, m.starts_at, greatest(m.sent_at, p.added_at), p.answer, p.reason, p.seen_at, p.answered_at from public.meeting_people p where p.meeting_id = m.id;
  update public.meeting_people set answer = 'waiting', reason = null, seen_at = null, answered_at = null where meeting_id = m.id;
end $$;

-- A new time starts a new round; a new place or note is only told.
create or replace function app.change_meeting(p_id uuid, p_subject text, p_notes text, p_place text, p_date date, p_start time, p_minutes int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m       public.meetings := app.meeting_to_run(p_id);
  v_start timestamptz := app.bahrain(p_date, p_start);
  v_end   timestamptz := v_start + make_interval(mins => p_minutes);
begin
  perform app.check_meeting_time(p_date, p_start, p_minutes);
  if coalesce(trim(p_place), '') = '' or (m.kind = 'staff' and coalesce(trim(p_subject), '') = '') then raise exception 'text_required' using errcode = 'P0001'; end if;
  if v_start = m.starts_at and v_end = m.ends_at then
    update public.meetings set subject = case when kind = 'staff' then left(trim(p_subject), 200) else '' end, notes = nullif(left(trim(p_notes), 2000), ''), place = left(trim(p_place), 200)
    where id = p_id returning * into m;
    perform app.tell_people(m, 'meeting_details', concat_ws(' ', p_id, m.round, extract(epoch from now())::bigint), false);
    return;
  end if;
  perform app.hold_calendars(array[m.organiser_id]);
  if app.has_meeting(m.organiser_id, v_start, v_end, p_id) then raise exception 'meeting_clash' using errcode = 'P0001'; end if;
  perform app.next_round(m);
  update public.meetings set subject = case when kind = 'staff' then left(trim(p_subject), 200) else '' end, notes = nullif(left(trim(p_notes), 2000), ''), place = left(trim(p_place), 200),
    starts_at = v_start, ends_at = v_end, round = round + 1, status = 'proposed', sent_at = now(), reply_due_at = app.reply_due(academic_year_id, now(), v_start),
    confirmed_at = null, final_at = null
  where id = p_id returning * into m;
  perform app.close_meeting_notices(p_id, null, array['meeting_request', 'meeting_moved', 'meeting_reminder', 'meeting_unanswered', 'meeting_confirmed', 'meeting_final',
    'meeting_today', 'meeting_clash', 'meeting_absent', 'meeting_answer', 'meeting_details']);
  perform app.tell_people(m, 'meeting_moved', concat_ws(' ', p_id, m.round), false);
end $$;

-- Someone added later answers for themselves; the answers of the others stay.
create or replace function app.add_to_meeting(p_id uuid, p_staff uuid, p_required boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings := app.meeting_to_run(p_id);
begin
  if p_staff = m.organiser_id or not exists (select 1 from public.staff where id = p_staff and active) then raise exception 'person_required' using errcode = 'P0001'; end if;
  insert into public.meeting_people (meeting_id, staff_id, required) values (p_id, p_staff, coalesce(p_required, true)) on conflict (meeting_id, staff_id) do nothing;
  if not found then raise exception 'already_invited' using errcode = 'P0001'; end if;
  perform app.notify(p_staff, 'meeting_request', concat_ws(' ', p_id, m.round), app.meeting_data(m, m.organiser_id));
end $$;

-- Required or optional. The staff member an escalation is about stays required.
create or replace function app.set_meeting_required(p_id uuid, p_staff uuid, p_required boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings := app.meeting_to_run(p_id);
begin
  if p_required is null or not exists (select 1 from public.meeting_people where meeting_id = p_id and staff_id = p_staff) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not p_required and (exists (select 1 from public.duty_warnings where id = m.warning_id and staff_id = p_staff)
    or not exists (select 1 from public.meeting_people where meeting_id = p_id and required and staff_id <> p_staff)) then
    raise exception 'person_required' using errcode = 'P0001';
  end if;
  update public.meeting_people set required = p_required where meeting_id = p_id and staff_id = p_staff and required <> p_required;
  perform app.try_confirm(p_id);
end $$;

create or replace function app.end_meeting_notices(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  select app.close_meeting_notices(p_id, null, array['meeting_request', 'meeting_moved', 'meeting_details', 'meeting_answer', 'meeting_confirmed', 'meeting_final',
    'meeting_reminder', 'meeting_unanswered', 'meeting_today', 'meeting_absent', 'meeting_clash'])
$$;

create or replace function app.cancel_meeting(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings := app.meeting_to_run(p_id);
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  update public.meetings set status = 'cancelled', closed_at = now(), close_reason = left(trim(p_reason), 300) where id = p_id returning * into m;
  perform app.end_meeting_notices(p_id);
  perform app.tell_people(m, 'meeting_cancelled', p_id::text, true);
end $$;

-- No time was agreed: the staff member asked for another time, or did not answer in time.
create or replace function app.may_set_final(m public.meetings) returns boolean
language sql stable security definer set search_path = '' as $$
  select m.kind = 'escalation' and m.status in ('proposed', 'confirmed') and m.starts_at > now() and exists (
    select 1 from public.meeting_people p join public.duty_warnings w on w.id = m.warning_id and w.staff_id = p.staff_id
    where p.meeting_id = m.id and (p.answer = 'other_time' or (p.answer = 'waiting' and m.final_at is null and m.reply_due_at <= now())))
$$;

create or replace function app.set_final_time(p_id uuid, p_place text, p_date date, p_start time, p_minutes int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m       public.meetings := app.meeting_to_run(p_id);
  v_start timestamptz := app.bahrain(p_date, p_start);
  v_end   timestamptz := v_start + make_interval(mins => p_minutes);
  v_who   uuid[];
  x       uuid;
begin
  if app.may_set_final(m) is not true then raise exception 'final_too_early' using errcode = 'P0001'; end if;
  perform app.check_meeting_time(p_date, p_start, p_minutes);
  if coalesce(trim(p_place), '') = '' then raise exception 'text_required' using errcode = 'P0001'; end if;
  select array_agg(staff_id) || m.organiser_id into v_who from public.meeting_people where meeting_id = p_id and required;
  perform app.hold_calendars(v_who);
  foreach x in array v_who loop
    if app.has_meeting(x, v_start, v_end, p_id) then raise exception 'meeting_clash' using errcode = 'P0001'; end if;
  end loop;
  perform app.next_round(m);
  update public.meetings set place = left(trim(p_place), 200), starts_at = v_start, ends_at = v_end, round = round + 1, status = 'confirmed',
    sent_at = now(), reply_due_at = null, confirmed_at = now(), final_at = now()
  where id = p_id returning * into m;
  perform app.end_meeting_notices(p_id);
  perform app.tell_people(m, 'meeting_final', concat_ws(' ', p_id, m.round), false);
  if m.organiser_id <> app.current_staff_id() then
    perform app.notify(m.organiser_id, 'meeting_confirmed', concat_ws(' ', p_id, m.round), app.meeting_data(m, m.organiser_id));
  end if;
end $$;

-- A cancelled escalation takes its meeting with it.
create or replace function app.warning_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  for m in update public.meetings set status = 'cancelled', closed_at = now(), close_reason = new.cancel_reason
    where warning_id = new.id and status in ('proposed', 'confirmed') and starts_at > now() returning * loop
    perform app.end_meeting_notices(m.id);
    perform app.tell_people(m, 'meeting_cancelled', m.id::text, true);
  end loop;
  return null;
end $$;
create trigger duty_warnings_meeting after update of cancelled_at on public.duty_warnings
  for each row when (new.cancelled_at is not null and old.cancelled_at is null) execute function app.warning_meeting();

-- ---------------------------------------------------------------------------
-- Reading meetings with the names
-- ---------------------------------------------------------------------------
create or replace function app.is_away(p_staff uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_absences where staff_id = p_staff and on_date = p_date)
    or exists (select 1 from public.staff_absences where staff_id = p_staff and on_date = p_date)
$$;

-- p_id null: one's own meetings from today on, and those cancelled or lapsed in the last week.
create or replace function app.meeting_list(p_id uuid)
returns table (id uuid, kind text, warning_id uuid, subject text, notes text, place text, starts_at timestamptz, ends_at timestamptz, round smallint, status text,
  sent_at timestamptz, reply_due_at timestamptz, confirmed_at timestamptz, final_at timestamptz, closed_at timestamptz, close_reason text,
  organiser_id uuid, organiser_en text, organiser_ar text, runs boolean, my_answer text, my_reason text, my_required boolean, about_me boolean,
  waiting int, approved int, may_final boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := app.current_staff_id();
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select m.id, m.kind, m.warning_id, m.subject, m.notes, m.place, m.starts_at, m.ends_at, m.round, m.status, m.sent_at, m.reply_due_at, m.confirmed_at,
      m.final_at, m.closed_at, m.close_reason, m.organiser_id, o.name_en, o.name_ar, app.runs_meeting(m.id), p.answer, p.reason, p.required,
      coalesce(w.staff_id = v_me, false),
      (select count(*)::int from public.meeting_people x where x.meeting_id = m.id and x.required and x.answer <> 'approved'),
      (select count(*)::int from public.meeting_people x where x.meeting_id = m.id and x.answer = 'approved'),
      app.runs_meeting(m.id) and coalesce(app.may_set_final(m), false)
    from public.meetings m
    join public.staff o on o.id = m.organiser_id
    left join public.duty_warnings w on w.id = m.warning_id
    left join public.meeting_people p on p.meeting_id = m.id and p.staff_id = v_me
    where case when p_id is not null then m.id = p_id and app.meeting_visible(m.id)
      else (m.organiser_id = v_me or p.id is not null)
        and (m.ends_at > now() or m.closed_at > now() - interval '7 days') end
    order by m.starts_at, m.id;
end $$;

-- Everyone invited sees who is invited and their answers; the reasons only the person and whoever runs the meeting.
create or replace function app.meeting_people_list(p_id uuid)
returns table (id uuid, staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, required boolean, answer text, reason text,
  seen_at timestamptz, answered_at timestamptz, unavailable boolean, about boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_runs boolean := app.runs_meeting(p_id);
begin
  if not app.meeting_visible(p_id) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select p.id, p.staff_id, s.name_en, s.name_ar, o.en, o.ar, p.required, p.answer, case when v_runs or p.staff_id = app.current_staff_id() then p.reason end,
      p.seen_at, p.answered_at,
      v_runs and m.status in ('proposed', 'confirmed') and (not s.active or app.is_away(p.staff_id, (m.starts_at at time zone 'Asia/Bahrain')::date)
        or app.has_meeting(p.staff_id, m.starts_at, m.ends_at, m.id)),
      coalesce(w.staff_id = p.staff_id, false)
    from public.meeting_people p join public.meetings m on m.id = p.meeting_id join public.staff s on s.id = p.staff_id
    left join public.duty_warnings w on w.id = m.warning_id
    left join lateral app.posts_on(p.staff_id, (m.starts_at at time zone 'Asia/Bahrain')::date) o on true
    where p.meeting_id = p_id order by p.required desc, s.name_en;
end $$;

-- ---------------------------------------------------------------------------
-- The job: reminders, requests nobody finished, the morning of the meeting, people recorded absent
-- ---------------------------------------------------------------------------
-- Every notice has a ref with the meeting and round, so a second run sends nothing again.
create or replace function app.run_meetings() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := app.school_today();
  m       public.meetings;
  r       record;
begin
  if not pg_try_advisory_xact_lock(hashtext('app.run_meetings')) then return; end if;
  for m in select * from public.meetings where status = 'proposed' and reply_due_at <= now() and starts_at > now() for update skip locked loop
    if exists (select 1 from public.meeting_people where meeting_id = m.id and required and answer = 'waiting') then
      perform app.notify(p.staff_id, 'meeting_reminder', concat_ws(' ', m.id, m.round), app.meeting_data(m, m.organiser_id))
      from public.meeting_people p where p.meeting_id = m.id and p.required and p.answer = 'waiting';
      perform app.notify(m.organiser_id, 'meeting_unanswered', concat_ws(' ', m.id, m.round), app.meeting_data(m, m.organiser_id));
    end if;
  end loop;

  for m in update public.meetings set status = 'lapsed', closed_at = now() where status = 'proposed' and starts_at <= now() returning * loop
    perform app.end_meeting_notices(m.id);
    perform app.tell_people(m, 'meeting_lapsed', m.id::text, true);
  end loop;

  for m in select * from public.meetings where status = 'confirmed' and starts_at > now() and (starts_at at time zone 'Asia/Bahrain')::date = v_today
    and (confirmed_at at time zone 'Asia/Bahrain')::date < v_today loop
    perform app.tell_people(m, 'meeting_today', concat_ws(' ', m.id, m.round), true);
  end loop;

  for r in select m1 as meeting, p.staff_id from public.meetings m1 join public.meeting_people p on p.meeting_id = m1.id
    where m1.status in ('proposed', 'confirmed') and m1.starts_at > now() and p.answer <> 'declined'
      and app.is_away(p.staff_id, (m1.starts_at at time zone 'Asia/Bahrain')::date) loop
    m := r.meeting;
    perform app.notify(m.organiser_id, 'meeting_absent', concat_ws(' ', m.id, m.round, r.staff_id), app.meeting_data(m, r.staff_id));
  end loop;

  -- A meeting that is over asks for nothing more.
  perform app.end_meeting_notices(m2.id) from public.meetings m2 where m2.status = 'confirmed' and m2.ends_at between now() - interval '2 days' and now();
end $$;

-- ---------------------------------------------------------------------------
-- Signatures on meetings
-- ---------------------------------------------------------------------------
create or replace function app.meeting_record_visible(p_entity text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_entity
    when 'meetings' then app.meeting_visible(p_id)
    when 'meeting_people' then exists (select 1 from public.meeting_people p where p.id = p_id and app.meeting_visible(p.meeting_id)) end
$$;

-- app.record_visible() stays the one place that decides; the meetings are added to it here.
do $$
declare
  v_def text := pg_get_functiondef('app.record_visible(text, uuid)'::regprocedure);
begin
  if v_def not like '%meeting_record_visible%' then
    v_def := replace(v_def, 'when ''duty_warnings'' then app.warning_visible(p_id)',
      'when ''duty_warnings'' then app.warning_visible(p_id)' || chr(10) || '    when ''meetings'' then app.meeting_record_visible(p_entity, p_id)'
      || chr(10) || '    when ''meeting_people'' then app.meeting_record_visible(p_entity, p_id)');
    if v_def not like '%meeting_record_visible%' then raise exception 'app.record_visible has changed'; end if;
    execute v_def;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.bahrain(date, time), app.attends(public.meetings, uuid), app.calendar_rows(uuid[], date, date), app.busy_times_of(uuid[], date, date, uuid),
  app.my_calendar(date, date), app.staff_directory(), app.save_busy_time(date, time, time, text), app.remove_busy_time(uuid), app.reply_due(uuid, timestamptz, timestamptz),
  app.has_meeting(uuid, timestamptz, timestamptz, uuid), app.hold_calendars(uuid[]), app.meeting_data(public.meetings, uuid),
  app.tell_people(public.meetings, text, text, boolean), app.close_meeting_notices(uuid, uuid, text[]), app.try_confirm(uuid), app.check_meeting_time(date, time, int),
  app.propose_meeting(uuid, text, text, text, date, time, int, uuid[], uuid[]), app.answer_meeting(uuid, text, text, text[]), app.see_meeting(uuid), app.meeting_to_run(uuid), app.next_round(public.meetings),
  app.change_meeting(uuid, text, text, text, date, time, int), app.add_to_meeting(uuid, uuid, boolean), app.set_meeting_required(uuid, uuid, boolean),
  app.cancel_meeting(uuid, text), app.end_meeting_notices(uuid), app.may_set_final(public.meetings), app.set_final_time(uuid, text, date, time, int), app.warning_meeting(),
  app.meeting_list(uuid), app.meeting_people_list(uuid), app.is_away(uuid, date), app.run_meetings(), app.meeting_record_visible(text, uuid)
  from public, anon, authenticated;
grant execute on function app.busy_times_of(uuid[], date, date, uuid), app.my_calendar(date, date), app.staff_directory(), app.save_busy_time(date, time, time, text),
  app.remove_busy_time(uuid), app.propose_meeting(uuid, text, text, text, date, time, int, uuid[], uuid[]), app.answer_meeting(uuid, text, text, text[]), app.see_meeting(uuid),
  app.change_meeting(uuid, text, text, text, date, time, int), app.add_to_meeting(uuid, uuid, boolean), app.set_meeting_required(uuid, uuid, boolean),
  app.cancel_meeting(uuid, text), app.set_final_time(uuid, text, date, time, int), app.meeting_list(uuid), app.meeting_people_list(uuid) to authenticated;

create or replace function public.busy_times_of(p_staff uuid[], p_from date, p_to date, p_except uuid default null)
returns table (staff_id uuid, starts_at timestamptz, ends_at timestamptz, soft boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.busy_times_of(p_staff, p_from, p_to, p_except) $$;
create or replace function public.my_calendar(p_from date, p_to date)
returns table (starts_at timestamptz, ends_at timestamptz, kind text, title_en text, title_ar text, place text, ref uuid, state text, escalation boolean, round smallint)
language sql stable security invoker set search_path = '' as $$ select * from app.my_calendar(p_from, p_to) $$;
create or replace function public.staff_directory()
returns table (staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, roles text[], departments text[])
language sql stable security invoker set search_path = '' as $$ select * from app.staff_directory() $$;
create or replace function public.save_busy_time(p_date date, p_start time, p_end time, p_note text default null) returns void
language sql security invoker set search_path = '' as $$ select app.save_busy_time(p_date, p_start, p_end, p_note) $$;
create or replace function public.remove_busy_time(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select app.remove_busy_time(p_id) $$;
create or replace function public.propose_meeting(p_subject text, p_notes text, p_place text, p_date date, p_start time, p_minutes int,
  p_required uuid[], p_optional uuid[] default '{}', p_warning uuid default null) returns uuid
language sql security invoker set search_path = '' as $$ select app.propose_meeting(p_warning, p_subject, p_notes, p_place, p_date, p_start, p_minutes, p_required, p_optional) $$;
create or replace function public.answer_meeting(p_id uuid, p_answer text, p_reason text default null, p_times text[] default '{}') returns void
language sql security invoker set search_path = '' as $$ select app.answer_meeting(p_id, p_answer, p_reason, p_times) $$;
create or replace function public.see_meeting(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select app.see_meeting(p_id) $$;
create or replace function public.change_meeting(p_id uuid, p_subject text, p_notes text, p_place text, p_date date, p_start time, p_minutes int) returns void
language sql security invoker set search_path = '' as $$ select app.change_meeting(p_id, p_subject, p_notes, p_place, p_date, p_start, p_minutes) $$;
create or replace function public.add_to_meeting(p_id uuid, p_staff uuid, p_required boolean) returns void
language sql security invoker set search_path = '' as $$ select app.add_to_meeting(p_id, p_staff, p_required) $$;
create or replace function public.set_meeting_required(p_id uuid, p_staff uuid, p_required boolean) returns void
language sql security invoker set search_path = '' as $$ select app.set_meeting_required(p_id, p_staff, p_required) $$;
create or replace function public.cancel_meeting(p_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select app.cancel_meeting(p_id, p_reason) $$;
create or replace function public.set_final_time(p_id uuid, p_place text, p_date date, p_start time, p_minutes int) returns void
language sql security invoker set search_path = '' as $$ select app.set_final_time(p_id, p_place, p_date, p_start, p_minutes) $$;
create or replace function public.meeting_list(p_id uuid default null)
returns table (id uuid, kind text, warning_id uuid, subject text, notes text, place text, starts_at timestamptz, ends_at timestamptz, round smallint, status text,
  sent_at timestamptz, reply_due_at timestamptz, confirmed_at timestamptz, final_at timestamptz, closed_at timestamptz, close_reason text,
  organiser_id uuid, organiser_en text, organiser_ar text, runs boolean, my_answer text, my_reason text, my_required boolean, about_me boolean,
  waiting int, approved int, may_final boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.meeting_list(p_id) $$;
create or replace function public.meeting_people_list(p_id uuid)
returns table (id uuid, staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, required boolean, answer text, reason text,
  seen_at timestamptz, answered_at timestamptz, unavailable boolean, about boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.meeting_people_list(p_id) $$;

revoke all on function public.busy_times_of(uuid[], date, date, uuid), public.my_calendar(date, date), public.staff_directory(), public.save_busy_time(date, time, time, text),
  public.remove_busy_time(uuid), public.propose_meeting(text, text, text, date, time, int, uuid[], uuid[], uuid), public.answer_meeting(uuid, text, text, text[]),
  public.see_meeting(uuid), public.change_meeting(uuid, text, text, text, date, time, int), public.add_to_meeting(uuid, uuid, boolean),
  public.set_meeting_required(uuid, uuid, boolean), public.cancel_meeting(uuid, text), public.set_final_time(uuid, text, date, time, int), public.meeting_list(uuid),
  public.meeting_people_list(uuid) from public, anon;
grant execute on function public.busy_times_of(uuid[], date, date, uuid), public.my_calendar(date, date), public.staff_directory(), public.save_busy_time(date, time, time, text),
  public.remove_busy_time(uuid), public.propose_meeting(text, text, text, date, time, int, uuid[], uuid[], uuid), public.answer_meeting(uuid, text, text, text[]),
  public.see_meeting(uuid), public.change_meeting(uuid, text, text, text, date, time, int), public.add_to_meeting(uuid, uuid, boolean),
  public.set_meeting_required(uuid, uuid, boolean), public.cancel_meeting(uuid, text), public.set_final_time(uuid, text, date, time, int), public.meeting_list(uuid),
  public.meeting_people_list(uuid) to authenticated;

-- A few minutes after the quarter hour, so that it does not run together with the closing of lessons.
select cron.schedule('nvs-meetings', '5,20,35,50 * * * *', 'select app.run_meetings()');
