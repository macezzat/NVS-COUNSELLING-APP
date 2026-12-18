-- Build step 8C, part 2: the HR record. Functions, triggers and the nightly job for late duties.
-- The same rules as src/lib/hr/rules.ts (six months, steps in order, complaint days, lifting) and
-- src/lib/hr/late-duties.ts (levels reached, worked out by the control engine): change both together.
-- Access-rule tests compare the complaint deadline and the levels of a day.

-- ---------------------------------------------------------------------------
-- Escalations count for the last six months
-- ---------------------------------------------------------------------------
-- One warning a week for a teacher, one level up from those that still count and were not cancelled.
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
  select least(4, count(*) + 1) into v_level from public.duty_warnings w
  where w.staff_id = p_staff and w.cancelled_at is null
    and app.counts_on((w.issued_at at time zone 'Asia/Bahrain')::date, w.academic_year_id, app.school_today(), p_year);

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

-- ---------------------------------------------------------------------------
-- Working days and the dates of a case (caseDates() in src/lib/hr/rules.ts)
-- ---------------------------------------------------------------------------
-- Not a weekend day and not a no-school day of the calendar.
create or replace function app.working_day(p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.academic_years y where y.id = app.current_year_id() and extract(dow from p_date)::smallint = any (y.weekend_days))
    and not exists (select 1 from public.calendar_entries c where c.no_school and p_date between c.starts_on and c.ends_on)
$$;

-- The last day of a complaint: the p_days-th working day after the person was told.
create or replace function app.complaint_due(p_told date, p_days int) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := p_told;
  n int := 0;
begin
  if p_told is null or p_days is null then return null; end if;
  while n < p_days loop
    d := d + 1;
    if app.working_day(d) then n := n + 1; end if;
  end loop;
  return d;
end $$;

create or replace function app.lift_months(p_decision text) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_decision in ('verbal_warning', 'written_notice', 'written_warning') then app.target_months('PEN_LIFT_SHORT')
    when p_decision in ('bonus_postponed', 'suspension', 'promotion_postponed') then app.target_months('PEN_LIFT_LONG') end
$$;

create or replace function app.case_steps(p_case uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(step, on_date), '{}') from public.hr_case_steps where case_id = p_case
$$;

-- start_by, decide_by, complaint_by, lift_from and the steps that may come next (nextSteps()).
create or replace function app.case_dates(c public.hr_cases, out start_by date, out decide_by date, out complaint_by date, out lift_from date, out next text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  s        jsonb := app.case_steps(c.id);
  v_decided date := coalesce((s ->> 'decision')::date, case when c.kind = 'principal' then c.known_on end);
  v_months int := app.lift_months(c.decision);
  v_today  date := app.school_today();
begin
  if c.kind = 'hr' then
    start_by := c.known_on + app.target_months('HR_START_DAYS');
    decide_by := least((s ->> 'hearing')::date + app.target_months('HR_DECIDE_DAYS'), c.known_on + app.target_months('HR_KNOWN_DAYS'));
  end if;
  complaint_by := app.complaint_due((s ->> 'told')::date, app.target_months('HR_COMPLAINT_DAYS'));
  lift_from := (v_decided + make_interval(months => v_months))::date;
  next := '{}';
  if c.withdrawn_at is not null or s ? 'lifted' then return; end if;
  if c.kind = 'hr' and not s ? 'decision' then
    if not s ? 'fault' then next := array['fault']; return; end if;
    if not s ? 'answer' then next := array_append(next, 'answer'); end if;
    if s ? 'hearing' then next := array_append(next, 'decision'); else next := array_append(next, 'hearing'); end if;
    return;
  end if;
  if c.decision is not null and c.decision <> 'none' and not s ? 'told' then next := array_append(next, 'told'); end if;
  if s ? 'told' and not s ? 'complaint' and complaint_by is not null and v_today <= complaint_by then next := array_append(next, 'complaint'); end if;
  if s ? 'complaint' and not s ? 'complaint_answer' then next := array_append(next, 'complaint_answer'); end if;
  if s ? 'told' and lift_from is not null and v_today >= lift_from and (not s ? 'complaint' or s ? 'complaint_answer') then next := array_append(next, 'lifted'); end if;
end $$;

-- ---------------------------------------------------------------------------
-- Opening and withdrawing cases (nobody opens one by hand)
-- ---------------------------------------------------------------------------
create or replace function app.case_data(c public.hr_cases) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('case', c.id, 'warning', c.warning_id, 'kind', c.kind, 'decision', c.decision, 'nameEn', s.name_en, 'nameAr', s.name_ar)
  from public.staff s where s.id = c.staff_id
$$;

create or replace function app.warning_case() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.hr_cases;
begin
  if tg_op = 'UPDATE' and new.cancelled_at is not null and old.cancelled_at is null then
    select * into c from public.hr_cases where warning_id = new.id and withdrawn_at is null;
    if found then
      if exists (select 1 from public.hr_case_steps s where s.case_id = c.id and (s.step = 'told' or (c.kind = 'hr' and s.step = 'decision'))) then
        raise exception 'hr_decided' using errcode = 'P0001';
      end if;
      update public.hr_cases set withdrawn_at = now() where id = c.id returning * into c;
      perform app.notify(c.staff_id, 'hr_withdrawn', c.id::text, app.case_data(c));
      perform app.notify(h, 'hr_withdrawn', c.id::text, app.case_data(c)) from app.role_holders(c.academic_year_id, 'HR_HEAD', app.school_today()) h where h <> c.staff_id;
    end if;
    return null;
  end if;
  if new.cancelled_at is not null or exists (select 1 from public.hr_cases where warning_id = new.id) then return null; end if;
  if (tg_op = 'INSERT' and new.issuer_role = 'HR_HEAD') or (tg_op = 'UPDATE' and new.outcome = 'hr_referral' and old.outcome is distinct from 'hr_referral') then
    insert into public.hr_cases (academic_year_id, staff_id, warning_id, kind, known_on)
    values (new.academic_year_id, new.staff_id, new.id, 'hr', app.school_today()) returning * into c;
  elsif tg_op = 'UPDATE' and new.outcome = 'written_warning' and old.outcome is distinct from 'written_warning' then
    insert into public.hr_cases (academic_year_id, staff_id, warning_id, kind, known_on, decision)
    values (new.academic_year_id, new.staff_id, new.id, 'principal', app.school_today(), 'written_warning') returning * into c;
    perform app.notify(c.staff_id, 'hr_decision', c.id::text, app.case_data(c));
  else
    return null;
  end if;
  perform app.notify(h, 'hr_case', c.id::text, app.case_data(c)) from app.role_holders(c.academic_year_id, 'HR_HEAD', app.school_today()) h where h <> c.staff_id;
  return null;
end $$;
create trigger duty_warnings_case after insert or update of outcome, cancelled_at on public.duty_warnings
  for each row execute function app.warning_case();

-- The free text of HR on an escalation is replaced by the steps of its case.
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
  if exists (select 1 from public.hr_cases where warning_id = p_id) then raise exception 'hr_case' using errcode = 'P0001'; end if;
  if w.cancelled_at is not null then raise exception 'warning_cancelled' using errcode = 'P0001'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'text_required' using errcode = 'P0001'; end if;
  update public.duty_warnings set hr_text = left(trim(p_text), 2000), hr_at = now(), hr_by = app.current_staff_id() where id = p_id;
  perform app.notify(w.staff_id, 'warning_outcome', p_id || ' HR', app.warning_data(w));
end $$;

-- ---------------------------------------------------------------------------
-- The steps
-- ---------------------------------------------------------------------------
-- p_detail: decision {"decision": "...", "period": "..."}; told by letter {"letter": "reference"}.
-- The staff member writes their own answer and complaint (HR may record one given on paper); HR writes the rest.
-- Nobody handles their own case.
create or replace function app.hr_step(p_case uuid, p_step text, p_body text, p_detail jsonb, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := app.current_staff_id();
  v_body  text := left(trim(coalesce(p_body, '')), 4000);
  v_on    date := coalesce(p_on, app.school_today());
  v_hr    boolean := app.can('warnings.hr');
  v_detail jsonb := '{}';
  c       public.hr_cases;
  d       record;
begin
  select * into c from public.hr_cases where id = p_case for update;
  if not found or v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not ((v_hr and c.staff_id <> v_me) or (c.staff_id = v_me and p_step in ('answer', 'complaint'))) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  if c.withdrawn_at is not null then raise exception 'case_closed' using errcode = 'P0001'; end if;
  select * into d from app.case_dates(c);
  if not (coalesce(p_step, '') = any (d.next)) then raise exception 'step_not_now' using errcode = 'P0001'; end if;
  if v_on > app.school_today() or v_on < c.known_on - 31 then raise exception 'date_invalid' using errcode = 'P0001'; end if;
  if v_body = '' and p_step in ('fault', 'answer', 'hearing', 'decision', 'complaint', 'complaint_answer') then
    raise exception 'text_required' using errcode = 'P0001';
  end if;

  if p_step = 'decision' then
    if not (coalesce(p_detail ->> 'decision', '') in ('none', 'verbal_warning', 'written_notice', 'bonus_postponed', 'suspension', 'promotion_postponed', 'dismissal')) then
      raise exception 'decision_invalid' using errcode = 'P0001';
    end if;
    v_detail := jsonb_build_object('decision', p_detail ->> 'decision', 'period', left(trim(coalesce(p_detail ->> 'period', '')), 200));
  elsif p_step = 'told' then
    -- By the person's receipt (app.acknowledge_hr_case) or, here, by registered letter.
    if coalesce(trim(p_detail ->> 'letter'), '') = '' then raise exception 'letter_required' using errcode = 'P0001'; end if;
    v_detail := jsonb_build_object('how', 'letter', 'letter', left(trim(p_detail ->> 'letter'), 200));
  end if;

  insert into public.hr_case_steps (case_id, step, body, detail, on_date, by_id) values (p_case, p_step, v_body, v_detail, v_on, v_me);

  if p_step = 'decision' then
    update public.hr_cases set decision = v_detail ->> 'decision' where id = p_case returning * into c;
    update public.duty_warnings set hr_text = v_body, hr_at = now(), hr_by = v_me where id = c.warning_id;
    perform app.notify(c.staff_id, 'hr_decision', c.id::text, app.case_data(c));
  elsif p_step = 'fault' then
    perform app.notify(c.staff_id, 'hr_fault', c.id::text, app.case_data(c));
  elsif p_step = 'told' then
    update public.staff_notices set acknowledged_at = coalesce(acknowledged_at, now()) where staff_id = c.staff_id and kind = 'hr_decision' and ref = c.id::text;
  elsif p_step = 'complaint' then
    perform app.notify(h, 'hr_complaint', c.id::text, app.case_data(c)) from app.role_holders(c.academic_year_id, 'HR_HEAD', app.school_today()) h where h <> c.staff_id;
  elsif p_step = 'complaint_answer' then
    perform app.notify(c.staff_id, 'hr_complaint_answer', c.id::text, app.case_data(c));
  elsif p_step = 'lifted' then
    perform app.notify(c.staff_id, 'hr_lifted', c.id::text, app.case_data(c));
  end if;
end $$;

-- "I have received the decision": only the person, once, when a penalty has been decided. It is the step "told".
create or replace function app.acknowledge_hr_case(p_case uuid, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me      uuid := app.current_staff_id();
  v_version smallint;
  c         public.hr_cases;
begin
  select * into c from public.hr_cases where id = p_case for update;
  if not found or v_me is null or c.staff_id <> v_me then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not exists (select 1 from app.case_dates(c) x where 'told' = any (x.next)) then raise exception 'step_not_now' using errcode = 'P0001'; end if;
  select max(version) into v_version from public.acknowledgement_texts where code = 'RECEIPT';
  insert into public.acknowledgements (staff_id, code, version, academic_year_id, ref_entity, ref_id, language)
  values (v_me, 'RECEIPT', v_version, app.current_year_id(), 'hr_cases', p_case, case when p_language = 'ar' then 'ar' else 'en' end)
  on conflict do nothing;
  insert into public.hr_case_steps (case_id, step, detail, on_date, by_id) values (p_case, 'told', '{"how": "receipt"}', app.school_today(), v_me);
  update public.staff_notices set acknowledged_at = coalesce(acknowledged_at, now()), seen_at = coalesce(seen_at, now())
  where staff_id = v_me and kind = 'hr_decision' and ref = p_case::text;
end $$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------
-- p_id: one case. Otherwise the current cases (or, for HR, the archive), of one person when p_staff is given.
create or replace function app.hr_case_list(p_id uuid, p_staff uuid, p_archive boolean)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, acts boolean, warning_id uuid, level smallint, week_start date,
  issued_at timestamptz, kind text, known_on date, opened_at timestamptz, decision text, withdrawn_at timestamptz, archived boolean,
  start_by date, decide_by date, complaint_by date, lift_from date, next text[], steps jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := app.current_staff_id();
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select c.id, c.staff_id, s.name_en, s.name_ar, c.staff_id = v_me, app.can('warnings.hr') and c.staff_id <> v_me,
      c.warning_id, w.level, w.week_start, w.issued_at, c.kind, c.known_on, c.opened_at, c.decision, c.withdrawn_at, app.case_archived(c),
      d.start_by, d.decide_by, d.complaint_by, d.lift_from, d.next,
      coalesce((select jsonb_agg(jsonb_build_object('step', x.step, 'body', x.body, 'detail', x.detail, 'on', x.on_date, 'at', x.at,
          'byEn', b.name_en, 'byAr', b.name_ar) order by x.at)
        from public.hr_case_steps x left join public.staff b on b.id = x.by_id where x.case_id = c.id), '[]')
    from public.hr_cases c
    join public.staff s on s.id = c.staff_id
    join public.duty_warnings w on w.id = c.warning_id
    cross join lateral app.case_dates(c) d
    where app.hr_case_visible(c.id)
      and (case when p_id is not null then c.id = p_id
           else (p_staff is null or c.staff_id = p_staff) and app.case_archived(c) = coalesce(p_archive, false) end)
    order by c.opened_at desc;
end $$;

-- The escalations, now with the archive for HR: p_id one; otherwise the current ones (or HR's archive), of one person.
drop function public.warning_list(uuid);
drop function app.warning_list(uuid);
create or replace function app.warning_list(p_id uuid, p_staff uuid, p_archive boolean)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, department_code text, department_en text, department_ar text,
  level smallint, week_start date, lessons smallint, issued_at timestamptz, issuer_role text, issuer_en text, issuer_ar text,
  acts boolean, acts_hr boolean, cancels boolean, reply text, reply_at timestamptz,
  outcome text, outcome_text text, outcome_at timestamptz, outcome_en text, outcome_ar text, hr_text text, hr_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, cancelled_en text, cancelled_ar text, earlier int, now_excused int,
  is_current boolean, case_id uuid)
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
      -- Earlier escalations that still counted when this one was issued.
      (select count(*)::int from public.duty_warnings e where e.staff_id = w.staff_id and e.issued_at < w.issued_at and e.cancelled_at is null
         and app.counts_on((e.issued_at at time zone 'Asia/Bahrain')::date, e.academic_year_id, (w.issued_at at time zone 'Asia/Bahrain')::date, w.academic_year_id)),
      (select count(distinct (m.on_date, m.period))::int from public.missed_lesson_staff x join public.missed_lessons m on m.id = x.missed_id
         where x.warning_id = w.id and x.excused),
      app.warning_current(w), k.id
    from public.duty_warnings w
    join public.staff s on s.id = w.staff_id
    left join public.departments d on d.academic_year_id = w.academic_year_id and d.code = w.department_code
    left join public.staff i on i.id = w.issuer_id
    left join public.staff o on o.id = w.outcome_by
    left join public.staff c on c.id = w.cancelled_by
    left join public.hr_cases k on k.warning_id = w.id
    where app.warning_visible(w.id)
      and (case when p_id is not null then w.id = p_id
           else (p_staff is null or w.staff_id = p_staff) and app.warning_current(w) <> coalesce(p_archive, false) end)
    order by w.issued_at desc, w.level desc, s.name_en;
end $$;

-- Everyone who has a record, active or not (HR only), with what is current.
create or replace function app.hr_staff()
returns table (staff_id uuid, name_en text, name_ar text, active boolean, posts_en text, posts_ar text, escalations int, top_level smallint,
  late_duties int, open_cases int, archived int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := app.school_today();
begin
  if not app.can('warnings.hr') then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select s.id, s.name_en, s.name_ar, s.active, p.en, p.ar,
      (select count(*)::int from public.duty_warnings w where w.staff_id = s.id and w.cancelled_at is null and app.escalation_counts(w, v_today)),
      (select max(w.level) from public.duty_warnings w where w.staff_id = s.id and w.cancelled_at is null and app.escalation_counts(w, v_today)),
      (select count(*)::int from public.late_duties l where l.staff_id = s.id and app.late_duty_visible(l)
         and (app.target_months('ESC_MONTHS') is null or v_today < (l.on_date + make_interval(months => app.target_months('ESC_MONTHS')))::date)),
      (select count(*)::int from public.hr_cases c where c.staff_id = s.id and not app.case_archived(c)),
      (select count(*)::int from public.duty_warnings w where w.staff_id = s.id and not app.warning_current(w))
        + (select count(*)::int from public.hr_cases c where c.staff_id = s.id and app.case_archived(c))
    from public.staff s left join lateral app.posts_on(s.id, v_today) p on true
    order by s.active desc, s.name_en;
end $$;

-- Opening a staff record is written in the log first (HR, or the person themselves).
create or replace function app.open_staff_record(p_staff uuid, p_archive boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (app.can('warnings.hr') or (p_staff = app.current_staff_id() and not coalesce(p_archive, false))) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_staff_id, action, entity, entity_id, reason)
  values (app.current_staff_id(), 'view', case when p_archive then 'staff_archive' else 'staff_record' end, p_staff::text, null);
end $$;

-- ---------------------------------------------------------------------------
-- Late duties: the levels a building's day reached (dutyLevels() in src/lib/hr/late-duties.ts)
-- ---------------------------------------------------------------------------
create or replace function app.minutes_of(p_at timestamptz) returns int
language sql stable set search_path = '' as $$
  select (extract(hour from p_at at time zone 'Asia/Bahrain') * 60 + extract(minute from p_at at time zone 'Asia/Bahrain'))::int
$$;

create or replace function app.bell_minutes(p_year uuid, p_event text, p_schedule text) returns int
language sql stable security definer set search_path = '' as $$
  select (extract(epoch from app.bell_time(p_year, p_event, p_schedule)) / 60)::int
$$;

-- The earliest or latest time of an event + offset over the building's schedules (timeFor() in engine.ts).
create or replace function app.duty_time(p_year uuid, p_schedules text[], p_event text, p_offset int, p_combine text) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_combine = 'latest' then max(m) else min(m) end
  from (select app.bell_minutes(p_year, p_event, s) + p_offset as m from unnest(p_schedules) s) x
$$;

-- Was the duty with a repeat rule (task 17) late or missed on a day? Confirmations only, as on the control screen.
create or replace function app.duty_late_on(p_year uuid, p_date date, p_building text, p_task smallint) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  b      public.buildings;
  v_s    text[];
  r      public.duty_rules;
  v_cut  int;
  v_due  int;
  v_done int;
  a      public.staff_absences;
begin
  select * into b from public.buildings where academic_year_id = p_year and code = p_building;
  if not found or not app.is_school_day(p_year, p_date) then return false; end if;
  v_s := case when b.schedule = 'A+B' then array['A', 'B'] else array[b.schedule] end;
  select * into r from public.duty_rules where task_no = 0;
  v_cut := app.duty_time(p_year, v_s, r.due_event, r.due_offset, 'latest');
  select * into r from public.duty_rules where task_no = p_task;
  v_due := app.duty_time(p_year, v_s, r.due_event, r.due_offset, r.combine);
  if v_cut is null or v_due is null then return false; end if;
  select app.minutes_of(confirmed_at) into v_done from public.task_confirmations
  where on_date = p_date and building_code = p_building and task_no = p_task and slot = '';
  select * into a from public.staff_absences where on_date = p_date and building_code = p_building;
  if v_done is not null and v_done <= v_cut then return v_done > v_due; end if;
  return not (a.id is not null and a.cover_assigned_at is null);
end $$;

-- Each live duty of a past day with the highest alert level reached before it was done (all levels when missed).
-- Excused duties (supervisor absent, nobody covering) are left out.
create or replace function app.duty_day(p_year uuid, p_date date, p_building text)
returns table (task_no smallint, slot text, due_minutes int, done_minutes int, level smallint)
language plpgsql stable security definer set search_path = '' as $$
declare
  b        public.buildings;
  v_s      text[];
  v_cut    int;
  v_excused boolean;
  a        public.staff_absences;
  r        public.duty_rules;
  ri       public.routine_items;
  st       public.duty_rule_steps;
  sc       text;
  done     jsonb := '{}';
  k_keys   text[];
  k_sched  text[];
  k_start  int[];
  k_due    int[];
  k_code   text[];
  i        int;
  j        int;
  v_start  int;
  v_due    int;
  v_done   int;
  v_at     int;
  v_level  int;
  v_key    text;
  v_slot   text;
  v_earlier int;
  p        record;
  q        record;
begin
  select * into b from public.buildings where academic_year_id = p_year and code = p_building;
  if not found or not app.is_school_day(p_year, p_date) then return; end if;
  v_s := case when b.schedule = 'A+B' then array['A', 'B'] else array[b.schedule] end;
  select * into r from public.duty_rules where duty_rules.task_no = 0;
  v_cut := app.duty_time(p_year, v_s, r.due_event, r.due_offset, 'latest');
  if v_cut is null then return; end if;
  select * into a from public.staff_absences x where x.on_date = p_date and x.building_code = p_building;
  v_excused := a.id is not null and a.cover_assigned_at is null;

  -- Done times: confirmation taps, then the records (bus check, registers, parent calls) of the same day.
  select coalesce(jsonb_object_agg(c.task_no || '|' || c.slot, app.minutes_of(c.confirmed_at)), '{}') into done
  from public.task_confirmations c where c.on_date = p_date and c.building_code = p_building;
  select (select count(*)::int from public.classes c where c.academic_year_id = p_year and c.building_code = p_building
            and exists (select 1 from public.student_enrolments se where se.academic_year_id = p_year and se.class_code = c.code and (se.status = 'enrolled' or se.left_on > p_date))) as classes,
         (select count(*)::int from public.classes c join public.attendance_registers g on g.academic_year_id = p_year and g.class_code = c.code
            and g.on_date = p_date and g.completed_at is not null
          where c.academic_year_id = p_year and c.building_code = p_building
            and exists (select 1 from public.student_enrolments se where se.academic_year_id = p_year and se.class_code = c.code and (se.status = 'enrolled' or se.left_on > p_date))) as completed,
         (select max(g.completed_at) from public.classes c join public.attendance_registers g on g.academic_year_id = p_year and g.class_code = c.code and g.on_date = p_date
          where c.academic_year_id = p_year and c.building_code = p_building
            and exists (select 1 from public.student_enrolments se where se.academic_year_id = p_year and se.class_code = c.code and (se.status = 'enrolled' or se.left_on > p_date))) as last_at,
         (select bc.completed_at from public.bus_checks bc where bc.academic_year_id = p_year and bc.building_code = p_building and bc.on_date = p_date) as bus_at
    into p;
  select (count(*) filter (where m.status = 'absent'))::int as absent, (count(m.at) filter (where m.status = 'absent'))::int as called, max(m.at) as last_at
    into q
  from (select e.status, case when e.status = 'absent' then app.called_at(e.student_id, p_date) else least(e.status_at, app.called_at(e.student_id, p_date)) end as at
        from public.attendance_entries e
        join public.attendance_registers g on g.id = e.register_id and g.academic_year_id = p_year and g.on_date = p_date
        join public.classes c on c.academic_year_id = p_year and c.code = g.class_code and c.building_code = p_building
        left join public.late_arrivals l on l.id = e.late_arrival_id
        where e.status in ('absent', 'excused') or (e.status = 'late' and l.previous_status = 'absent')) m;
  if p.bus_at is not null and (p.bus_at at time zone 'Asia/Bahrain')::date = p_date then done := done || jsonb_build_object('20|', app.minutes_of(p.bus_at)); end if;
  if p.classes > 0 and p.completed = p.classes and p.last_at is not null and (p.last_at at time zone 'Asia/Bahrain')::date = p_date then
    done := done || jsonb_build_object('22|', app.minutes_of(p.last_at));
    if q.called >= q.absent and (q.last_at is null or (q.last_at at time zone 'Asia/Bahrain')::date = p_date) then
      done := done || jsonb_build_object('23|', greatest(app.minutes_of(p.last_at), app.minutes_of(q.last_at)));
    end if;
  end if;

  for r in select * from public.duty_rules x where x.kind <> 'cutoff' order by x.task_no loop
    if r.bus_only and not b.has_bus then continue; end if;
    -- The items of the rule: one a day, or one per routine row (identical times of an A+B building are one item).
    k_keys := '{}'; k_sched := '{}'; k_start := '{}'; k_due := '{}'; k_code := '{}';
    if r.kind = 'single' then
      v_due := app.duty_time(p_year, v_s, r.due_event, r.due_offset, r.combine);
      if v_due is null then continue; end if;
      k_keys := array['']; k_sched := array[null::text]; k_start := array[v_due]; k_due := array[v_due]; k_code := array[''];
    else
      foreach sc in array v_s loop
        for ri in select * from public.routine_items x where x.academic_year_id = p_year order by x.position loop
          if ri.event_code !~ r.events then continue; end if;
          if not (ri.applies_to = 'All' or ri.applies_to = sc or (ri.applies_to = 'Bus' and b.has_bus)) then continue; end if;
          v_start := app.bell_minutes(p_year, ri.event_code, sc) + ri.offset_minutes;
          if v_start is null then continue; end if;
          i := array_position(k_keys, ri.event_code);
          if i is not null and k_start[i] = v_start then k_sched[i] := null; continue; end if;
          v_key := case when i is not null then ri.event_code || ':' || sc else ri.event_code end;
          j := array_position(k_keys, v_key);
          if j is null then
            k_keys := k_keys || v_key; k_sched := k_sched || sc; k_start := k_start || v_start; k_due := k_due || (v_start + ri.duration_minutes); k_code := k_code || ri.event_code;
          else
            k_sched[j] := sc; k_start[j] := v_start; k_due[j] := v_start + ri.duration_minutes; k_code[j] := ri.event_code;
          end if;
        end loop;
      end loop;
    end if;

    for i in 1 .. coalesce(array_length(k_keys, 1), 0) loop
      v_slot := case when r.kind = 'routine' and position(':' in k_keys[i]) = 0
                  and (k_code[i] || ':A' = any (k_keys) or k_code[i] || ':B' = any (k_keys)) then k_code[i] || ':' || k_sched[i] else k_keys[i] end;
      v_done := (done ->> (r.task_no || '|' || v_slot))::int;
      if v_done is not null and v_done > v_cut then v_done := null; end if;
      if v_done is null and v_excused then continue; end if;
      v_level := 0;
      for st in select * from public.duty_rule_steps x where x.task_no = r.task_no loop
        v_at := case st.at_kind when 'due' then k_due[i] when 'routine_start' then k_start[i]
                  else app.duty_time(p_year, v_s, st.at_event, st.at_offset, 'earliest') end;
        if v_at is not null and (v_done is null or v_at < v_done) then v_level := greatest(v_level, st.level); end if;
      end loop;
      -- The third late or missed arrival in a calendar month reaches HR (task 17).
      if r.repeat_to_hr is not null and (v_done is null or v_done > k_due[i]) then
        select count(*)::int into v_earlier from generate_series(date_trunc('month', p_date)::date, p_date - 1, interval '1 day') g
        where app.duty_late_on(p_year, g::date, p_building, r.task_no);
        if v_earlier + 1 >= r.repeat_to_hr then v_level := 4; end if;
      end if;
      task_no := r.task_no; slot := v_slot; due_minutes := k_due[i]; done_minutes := v_done; level := v_level;
      return next;
    end loop;
  end loop;
end $$;

-- The nightly job: every school day since this went live whose 3:30 pm has passed keeps its duties of level 2 and
-- above, with the supervisor, or the cover when the supervisor was absent (no cover: excused). Running it again
-- changes nothing.
create or replace function app.close_duties() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year  uuid := app.current_year_id();
  v_today date := app.school_today();
  v_from  date;
  v_cut   int;
  d       date;
  b       public.buildings;
  a       public.staff_absences;
begin
  if v_year is null or not pg_try_advisory_xact_lock(hashtext('app.close_duties')) then return; end if;
  select coalesce(max(on_date) + 1, v_today) into v_from from public.duty_days_closed where academic_year_id = v_year;
  for d in select g::date from generate_series(v_from, v_today, interval '1 day') g order by g loop
    if d = v_today then
      select max(app.duty_time(v_year, case when x.schedule = 'A+B' then array['A', 'B'] else array[x.schedule] end, r.due_event, r.due_offset, 'latest'))
        into v_cut from public.buildings x, public.duty_rules r where x.academic_year_id = v_year and r.task_no = 0;
      if v_cut is null or app.minutes_of(now()) < v_cut then return; end if;
    end if;
    if app.is_school_day(v_year, d) then
      for b in select * from public.buildings where academic_year_id = v_year order by code loop
        select * into a from public.staff_absences x where x.on_date = d and x.building_code = b.code;
        if a.id is not null and a.cover_staff_id is null then continue; end if;
        insert into public.late_duties (academic_year_id, on_date, building_code, staff_id, covering, task_no, slot, due_at, done_at, level)
        select v_year, d, b.code, who.id, a.id is not null, x.task_no, x.slot,
          app.bahrain(d, time '00:00') + make_interval(mins => x.due_minutes),
          case when x.done_minutes is not null then app.bahrain(d, time '00:00') + make_interval(mins => x.done_minutes) end, x.level
        from app.duty_day(v_year, d, b.code) x,
          (select a.cover_staff_id as id where a.id is not null
           union
           select distinct ra.staff_id from public.role_assignments ra join public.staff s on s.id = ra.staff_id and s.active
           where a.id is null and ra.academic_year_id = v_year and ra.role_code = 'BUILDING_SUPERVISOR' and ra.building_code = b.code
             and ra.starts_on <= d and (ra.ends_on is null or ra.ends_on >= d)) who
        where x.level >= 2
        on conflict do nothing;
      end loop;
    end if;
    insert into public.duty_days_closed (academic_year_id, on_date) values (v_year, d) on conflict do nothing;
  end loop;
end $$;

-- For HR and whoever follows all buildings: the levels of one building's day, as the nightly job sees them.
create or replace function app.duty_levels(p_date date, p_building text)
returns table (task_no smallint, slot text, due_minutes int, done_minutes int, level smallint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.can('warnings.hr') or app.can('control.overview')) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if p_date >= app.school_today() then raise exception 'dates_invalid' using errcode = 'P0001'; end if;
  return query select * from app.duty_day(app.current_year_id(), p_date, p_building);
end $$;

-- The last day of a complaint for a person told on p_told (complaintDue()).
create or replace function app.hr_complaint_due(p_told date) returns date
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return app.complaint_due(p_told, app.target_months('HR_COMPLAINT_DAYS'));
end $$;

-- ---------------------------------------------------------------------------
-- Signatures on the HR record
-- ---------------------------------------------------------------------------
create or replace function app.hr_record_visible(p_entity text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_entity
    when 'hr_cases' then app.hr_case_visible(p_id)
    when 'hr_case_steps' then exists (select 1 from public.hr_case_steps s where s.id = p_id and app.hr_case_visible(s.case_id)) end
$$;

do $$
declare
  v_def text := pg_get_functiondef('app.record_visible(text, uuid)'::regprocedure);
begin
  if v_def not like '%hr_record_visible%' then
    v_def := replace(v_def, 'when ''duty_warnings'' then app.warning_visible(p_id)',
      'when ''duty_warnings'' then app.warning_visible(p_id)' || chr(10) || '    when ''hr_cases'' then app.hr_record_visible(p_entity, p_id)'
      || chr(10) || '    when ''hr_case_steps'' then app.hr_record_visible(p_entity, p_id)');
    if v_def not like '%hr_record_visible%' then raise exception 'app.record_visible has changed'; end if;
    execute v_def;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.working_day(date), app.complaint_due(date, int), app.lift_months(text), app.case_steps(uuid), app.case_dates(public.hr_cases),
  app.case_data(public.hr_cases), app.warning_case(), app.hr_step(uuid, text, text, jsonb, date), app.acknowledge_hr_case(uuid, text),
  app.hr_case_list(uuid, uuid, boolean), app.warning_list(uuid, uuid, boolean), app.hr_staff(), app.open_staff_record(uuid, boolean),
  app.minutes_of(timestamptz), app.bell_minutes(uuid, text, text), app.duty_time(uuid, text[], text, int, text), app.duty_late_on(uuid, date, text, smallint),
  app.duty_day(uuid, date, text), app.close_duties(), app.duty_levels(date, text), app.hr_complaint_due(date), app.hr_record_visible(text, uuid)
  from public, anon, authenticated;
grant execute on function app.hr_step(uuid, text, text, jsonb, date), app.acknowledge_hr_case(uuid, text), app.hr_case_list(uuid, uuid, boolean),
  app.warning_list(uuid, uuid, boolean), app.hr_staff(), app.open_staff_record(uuid, boolean), app.duty_levels(date, text), app.hr_complaint_due(date)
  to authenticated;

create or replace function public.warning_list(p_id uuid default null, p_staff uuid default null, p_archive boolean default false)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, department_code text, department_en text, department_ar text,
  level smallint, week_start date, lessons smallint, issued_at timestamptz, issuer_role text, issuer_en text, issuer_ar text,
  acts boolean, acts_hr boolean, cancels boolean, reply text, reply_at timestamptz,
  outcome text, outcome_text text, outcome_at timestamptz, outcome_en text, outcome_ar text, hr_text text, hr_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, cancelled_en text, cancelled_ar text, earlier int, now_excused int,
  is_current boolean, case_id uuid)
language sql stable security invoker set search_path = '' as $$ select * from app.warning_list(p_id, p_staff, p_archive) $$;
create or replace function public.hr_case_list(p_id uuid default null, p_staff uuid default null, p_archive boolean default false)
returns table (id uuid, staff_id uuid, staff_en text, staff_ar text, mine boolean, acts boolean, warning_id uuid, level smallint, week_start date,
  issued_at timestamptz, kind text, known_on date, opened_at timestamptz, decision text, withdrawn_at timestamptz, archived boolean,
  start_by date, decide_by date, complaint_by date, lift_from date, next text[], steps jsonb)
language sql stable security invoker set search_path = '' as $$ select * from app.hr_case_list(p_id, p_staff, p_archive) $$;
create or replace function public.hr_step(p_case uuid, p_step text, p_body text default '', p_detail jsonb default '{}', p_on date default null) returns void
language sql security invoker set search_path = '' as $$ select app.hr_step(p_case, p_step, p_body, p_detail, p_on) $$;
create or replace function public.acknowledge_hr_case(p_case uuid, p_language text) returns void
language sql security invoker set search_path = '' as $$ select app.acknowledge_hr_case(p_case, p_language) $$;
create or replace function public.hr_staff()
returns table (staff_id uuid, name_en text, name_ar text, active boolean, posts_en text, posts_ar text, escalations int, top_level smallint,
  late_duties int, open_cases int, archived int)
language sql stable security invoker set search_path = '' as $$ select * from app.hr_staff() $$;
create or replace function public.open_staff_record(p_staff uuid, p_archive boolean default false) returns void
language sql security invoker set search_path = '' as $$ select app.open_staff_record(p_staff, p_archive) $$;
create or replace function public.duty_levels(p_date date, p_building text)
returns table (task_no smallint, slot text, due_minutes int, done_minutes int, level smallint)
language sql stable security invoker set search_path = '' as $$ select * from app.duty_levels(p_date, p_building) $$;
create or replace function public.hr_complaint_due(p_told date) returns date
language sql stable security invoker set search_path = '' as $$ select app.hr_complaint_due(p_told) $$;

revoke all on function public.warning_list(uuid, uuid, boolean), public.hr_case_list(uuid, uuid, boolean), public.hr_step(uuid, text, text, jsonb, date),
  public.acknowledge_hr_case(uuid, text), public.hr_staff(), public.open_staff_record(uuid, boolean), public.duty_levels(date, text),
  public.hr_complaint_due(date) from public, anon;
grant execute on function public.warning_list(uuid, uuid, boolean), public.hr_case_list(uuid, uuid, boolean), public.hr_step(uuid, text, text, jsonb, date),
  public.acknowledge_hr_case(uuid, text), public.hr_staff(), public.open_staff_record(uuid, boolean), public.duty_levels(date, text),
  public.hr_complaint_due(date) to authenticated;

-- 8:00 pm Bahrain, after the 3:30 pm cut-off and the evening's late confirmations.
select cron.schedule('nvs-close-duties', '0 17 * * *', 'select app.close_duties()');
