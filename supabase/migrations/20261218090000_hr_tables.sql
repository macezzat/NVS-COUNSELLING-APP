-- Build step 8C, part 2: the HR record. Tables and access rules. Functions: 20261218091000_hr_functions.sql.
-- Decided by the Principal, 16 and 18 Dec 2026 (docs/DECISIONS.md): escalations count for the last ESC_MONTHS
-- months, then move to an archive only HR opens; HR sees every level of every member of staff and the late
-- duties, without student names, and keeps everything; HR gives the penalties, and the Principal may end level 3
-- with a written warning, which follows the same steps. Every table: RLS on, closed to anon, written only by
-- the app.* functions and the nightly job.

-- ---------------------------------------------------------------------------
-- The control engine's live rules, for the nightly job (generated: supabase/reference/duty_rules.sql)
-- ---------------------------------------------------------------------------
create table public.duty_rules (
  task_no      smallint primary key,
  -- Task 0 holds the 3:30 pm cut-off (MISSED_AT).
  kind         text not null check (kind in ('cutoff', 'single', 'routine')),
  due_event    text,
  due_offset   integer,
  combine      text check (combine in ('earliest', 'latest')),
  -- The routine events of the rule (a regular expression).
  events       text,
  bus_only     boolean not null default false,
  repeat_to_hr smallint,
  check ((kind = 'routine') = (events is not null)),
  check (kind = 'routine' or (due_event is not null and due_offset is not null))
);
create table public.duty_rule_steps (
  task_no   smallint not null references public.duty_rules (task_no) on delete cascade,
  level     smallint not null check (level between 1 and 4),
  tag       text not null default '',
  at_kind   text not null check (at_kind in ('event', 'routine_start', 'due')),
  at_event  text,
  at_offset integer,
  primary key (task_no, level, tag),
  check ((at_kind = 'event') = (at_event is not null and at_offset is not null))
);

-- ---------------------------------------------------------------------------
-- Late duties: every evening, each timed duty of a building's day that reached level 2 or higher.
-- Facts, not an escalation level. Kept from the day this went live; never changed.
-- ---------------------------------------------------------------------------
create table public.duty_days_closed (
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  on_date          date not null,
  closed_at        timestamptz not null default now(),
  primary key (academic_year_id, on_date)
);

create table public.late_duties (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id),
  on_date          date not null,
  building_code    text not null,
  -- The supervisor, or whoever covered the building that day.
  staff_id         uuid not null references public.staff (id),
  covering         boolean not null default false,
  task_no          smallint not null,
  slot             text not null default '',
  due_at           timestamptz not null,
  -- Empty when it was not done by 3:30 pm.
  done_at          timestamptz,
  level            smallint not null check (level between 2 and 4),
  created_at       timestamptz not null default now(),
  unique (on_date, building_code, task_no, slot, staff_id)
);
create index late_duties_staff_idx on public.late_duties (staff_id, on_date);
create index late_duties_year_idx on public.late_duties (academic_year_id);

-- ---------------------------------------------------------------------------
-- HR cases: opened by the database when an escalation reaches HR (level 4 or a referral at level 3) or when the
-- Principal ends level 3 with a written warning. Nobody opens one by hand.
-- ---------------------------------------------------------------------------
create table public.hr_cases (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id),
  staff_id         uuid not null references public.staff (id),
  warning_id       uuid not null unique references public.duty_warnings (id),
  -- hr: the whole HR stage; principal: the Principal's written warning (told, complaint, lifting).
  kind             text not null check (kind in ('hr', 'principal')),
  -- The day the fault became known to HR (the referral or the level 4), or the day of the Principal's warning.
  known_on         date not null,
  opened_at        timestamptz not null default now(),
  decision         text check (decision in ('none', 'verbal_warning', 'written_notice', 'bonus_postponed', 'suspension',
                     'promotion_postponed', 'dismissal', 'written_warning')),
  -- The escalation was cancelled before anything was decided.
  withdrawn_at     timestamptz,
  check (kind = 'hr' or decision = 'written_warning')
);
create index hr_cases_staff_idx on public.hr_cases (staff_id);
create index hr_cases_year_idx on public.hr_cases (academic_year_id);

-- The steps, in order. Each is written once and never changed.
create table public.hr_case_steps (
  id       uuid primary key default gen_random_uuid(),
  case_id  uuid not null references public.hr_cases (id),
  step     text not null check (step in ('fault', 'answer', 'hearing', 'decision', 'told', 'complaint', 'complaint_answer', 'lifted')),
  -- The fault, the answer, the minutes, the reasons, the complaint and its answer, a note on lifting.
  body     text not null default '' check (length(body) <= 4000),
  -- decision: its period or amount; told: how ('receipt' or 'letter') and the letter's reference.
  detail   jsonb not null default '{}',
  -- The day it happened (the hearing, the letter), which may be earlier than when it was recorded.
  on_date  date not null,
  at       timestamptz not null default now(),
  by_id    uuid references public.staff (id),
  unique (case_id, step)
);
create index hr_case_steps_by_idx on public.hr_case_steps (by_id);

alter table public.staff_notices drop constraint staff_notices_kind_check;
alter table public.staff_notices add constraint staff_notices_kind_check check (kind in (
  'missed_teacher', 'missed_building', 'uncovered', 'week_department', 'week_school', 'deductions',
  'warning', 'warning_issued', 'warning_copy', 'warning_reply', 'warning_outcome', 'warning_hr', 'warning_cancelled',
  'meeting_request', 'meeting_moved', 'meeting_details', 'meeting_answer', 'meeting_confirmed', 'meeting_final', 'meeting_cancelled',
  'meeting_lapsed', 'meeting_reminder', 'meeting_unanswered', 'meeting_today', 'meeting_absent', 'meeting_clash',
  'hr_case', 'hr_fault', 'hr_decision', 'hr_complaint', 'hr_complaint_answer', 'hr_lifted', 'hr_withdrawn'));

-- ---------------------------------------------------------------------------
-- Access rules (the functions they use are in 20261218091000_hr_functions.sql, created here first)
-- ---------------------------------------------------------------------------
create or replace function app.target_months(p_code text) returns int
language sql stable security definer set search_path = '' as $$
  select app.target_number(app.current_year_id(), p_code)::int
$$;

-- Does an escalation issued on p_issued (school year p_year) still count on p_on (school year p_on_year)?
-- The last ESC_MONTHS months; without the target, the same school year (counts() in src/lib/hr/rules.ts).
create or replace function app.counts_on(p_issued date, p_year uuid, p_on date, p_on_year uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when app.target_months('ESC_MONTHS') is null then p_year = p_on_year
    else p_on < (p_issued + make_interval(months => app.target_months('ESC_MONTHS')))::date end
$$;

-- An escalation that still counts on a day of the current year.
create or replace function app.escalation_counts(w public.duty_warnings, p_on date) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.counts_on((w.issued_at at time zone 'Asia/Bahrain')::date, w.academic_year_id, p_on, app.current_year_id())
$$;

-- Closed: lifted, withdrawn, or ESC_MONTHS after a decision with nothing to lift (archived() in src/lib/hr/rules.ts).
create or replace function app.case_archived(c public.hr_cases) returns boolean
language sql stable security definer set search_path = '' as $$
  select c.withdrawn_at is not null
    or exists (select 1 from public.hr_case_steps s where s.case_id = c.id and s.step = 'lifted')
    or (c.decision in ('none', 'dismissal') and app.target_months('ESC_MONTHS') is not null and app.school_today() >= (
          coalesce((select s.on_date from public.hr_case_steps s where s.case_id = c.id and s.step = 'decision'), c.known_on)
          + make_interval(months => app.target_months('ESC_MONTHS')))::date)
$$;

-- In the current record: still counting, or with an HR case not yet closed. Otherwise in the archive (HR only).
create or replace function app.warning_current(w public.duty_warnings) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.escalation_counts(w, app.school_today())
    or exists (select 1 from public.hr_cases c where c.warning_id = w.id and not app.case_archived(c))
$$;

-- HR sees every escalation, current or archived. Everyone else only the current ones, as before.
create or replace function app.warning_visible(p_warning uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and exists (
    select 1 from public.duty_warnings w where w.id = p_warning and (
      app.can('warnings.hr')
      or (app.warning_current(w) and (
        w.staff_id = app.current_staff_id() or w.issuer_id = app.current_staff_id()
        or app.can('warnings.read')
        or app.heads_department(w.academic_year_id, w.department_code, w.grade)
        or app.leads_department(w.academic_year_id, w.department_code)))))
$$;

-- HR, and the person while the case is current. The Principal's warning also the Principal and Head of Office.
create or replace function app.hr_case_visible(p_case uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and exists (
    select 1 from public.hr_cases c where c.id = p_case and (
      app.can('warnings.hr')
      or (not app.case_archived(c) and (c.staff_id = app.current_staff_id() or (c.kind = 'principal' and app.can('warnings.read'))))))
$$;

create or replace function app.late_duty_visible(d public.late_duties) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and (app.can('warnings.hr') or (
    (app.target_months('ESC_MONTHS') is null or app.school_today() < (d.on_date + make_interval(months => app.target_months('ESC_MONTHS')))::date)
    and (d.staff_id = app.current_staff_id() or app.can('warnings.read'))))
$$;

do $$
declare
  t text;
begin
  foreach t in array array['duty_rules', 'duty_rule_steps', 'duty_days_closed', 'late_duties', 'hr_cases', 'hr_case_steps']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy "active staff read the duty rules" on public.duty_rules for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read the duty rule steps" on public.duty_rule_steps for select to authenticated using ((select app.is_active_staff()));
create policy "active staff read closed days" on public.duty_days_closed for select to authenticated using ((select app.is_active_staff()));
create policy "HR, the person, Principal and Head of Office read late duties" on public.late_duties
  for select to authenticated using (app.late_duty_visible(late_duties));
create policy "HR and the person read HR cases" on public.hr_cases for select to authenticated using (app.hr_case_visible(id));
create policy "HR and the person read the steps" on public.hr_case_steps for select to authenticated using (app.hr_case_visible(case_id));

drop policy "own, and those responsible, read acknowledgements" on public.acknowledgements;
create policy "own, and those responsible, read acknowledgements" on public.acknowledgements
  for select to authenticated using (
    staff_id = (select app.current_staff_id())
    or (select app.can('warnings.hr')) or (select app.can('staff.manage'))
    or (ref_entity = 'duty_warnings' and app.warning_visible(ref_id))
    or (ref_entity = 'hr_cases' and app.hr_case_visible(ref_id))
  );

-- Evidence: never changed or removed. A case changes only its decision and withdrawal, through the functions.
create trigger late_duties_keep before update or delete or truncate on public.late_duties for each statement execute function app.keep_evidence();
create trigger hr_case_steps_keep before update or delete or truncate on public.hr_case_steps for each statement execute function app.keep_evidence();
create trigger hr_cases_keep before delete or truncate on public.hr_cases for each statement execute function app.keep_evidence();
create trigger hr_cases_audit after insert or update or delete on public.hr_cases for each row execute function app.audit_change();
create trigger hr_case_steps_audit after insert or update or delete on public.hr_case_steps for each row execute function app.audit_change();

revoke all on function app.target_months(text), app.counts_on(date, uuid, date, uuid), app.escalation_counts(public.duty_warnings, date), app.case_archived(public.hr_cases),
  app.warning_current(public.duty_warnings), app.hr_case_visible(uuid), app.late_duty_visible(public.late_duties) from public, anon, authenticated;
grant execute on function app.hr_case_visible(uuid), app.late_duty_visible(public.late_duties) to authenticated;

-- The rules themselves, as in supabase/reference/duty_rules.sql (re-run that file after a change to definitions.ts).
delete from public.duty_rule_steps;
delete from public.duty_rules;
insert into public.duty_rules (task_no, kind, due_event, due_offset, combine, events, bus_only, repeat_to_hr) values
  (0, 'cutoff', 'REPORT_DEADLINE', 60, null, null, false, null),
  (17, 'single', 'DAY_START', 0, 'earliest', null, false, 3),
  (18, 'single', 'ASM_START', 0, 'earliest', null, false, null),
  (20, 'single', 'BUS_ROSTER', 0, 'earliest', null, true, null),
  (22, 'single', 'ATT_DEADLINE', 0, 'earliest', null, false, null),
  (23, 'single', 'CALLS_DEADLINE', 0, 'earliest', null, false, null),
  (25, 'routine', null, null, null, '^P\d+_END$', false, null),
  (26, 'routine', null, null, null, '^BRK_(START|END)$', false, null),
  (38, 'single', 'DIS_END', 30, 'latest', null, false, null);
insert into public.duty_rule_steps (task_no, level, tag, at_kind, at_event, at_offset) values
  (17, 1, '', 'event', 'DAY_START', -5),
  (17, 2, '', 'event', 'DAY_START', 5),
  (18, 1, '', 'event', 'ASM_START', -5),
  (18, 2, '', 'event', 'ASM_START', 5),
  (20, 1, '', 'event', 'BUS_ROSTER', -5),
  (20, 2, '', 'event', 'BUS_ROSTER', 0),
  (20, 3, '', 'event', 'BUS_ROSTER', 10),
  (22, 1, '', 'event', 'ATT_DEADLINE', -5),
  (22, 1, 'b', 'event', 'ATT_DEADLINE', 0),
  (22, 2, '', 'event', 'ATT_DEADLINE', 15),
  (23, 1, '', 'event', 'CALLS_DEADLINE', -10),
  (23, 2, '', 'event', 'CALLS_DEADLINE', 0),
  (25, 1, '', 'routine_start', null, null),
  (26, 1, '', 'routine_start', null, null),
  (26, 2, '', 'due', null, null),
  (38, 1, '', 'event', 'DIS_END', 30),
  (38, 2, '', 'event', 'REPORT_DEADLINE', 60);

