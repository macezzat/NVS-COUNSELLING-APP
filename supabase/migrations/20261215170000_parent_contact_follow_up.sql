-- NVS Counselling App: parent contact log, absentee calls and attendance follow-up cases
-- (build step 7, matrix tasks 23 and 24). Decided by the Principal, 15 Dec 2026 (docs/DECISIONS.md).
-- Every table: RLS on, closed to anon, written only through app.* functions, audited.

insert into public.role_actions (role_code, action)
select r, a
from unnest(array['HEAD_SCO', 'BUILDING_SUPERVISOR', 'COVER_1', 'COVER_2', 'COVER_3', 'SOCIAL_COUNSELLOR']) r,
     unnest(array['contacts.read', 'contacts.write', 'followup.read', 'followup.write']) a
union all values ('PRINCIPAL', 'contacts.read'), ('PRINCIPAL', 'followup.read')
on conflict do nothing;

-- When the status of a mark last changed (attaching a document does not move it): used for the
-- 8:30 call deadline.
alter table public.attendance_entries add column status_at timestamptz not null default now();
create or replace function app.entry_status_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then new.status_at := now(); end if;
  return new;
end $$;
create trigger attendance_entries_status_at before update on public.attendance_entries
  for each row execute function app.entry_status_at();

-- ---------------------------------------------------------------------------
-- Parent Contact Log (04.5-FRM-02)
-- ---------------------------------------------------------------------------
create table public.parent_contacts (
  id                  uuid primary key default gen_random_uuid(),
  academic_year_id    uuid not null references public.academic_years (id) on delete cascade,
  student_id          uuid not null references public.students (id) on delete cascade,
  on_date             date not null,
  at_time             time not null,
  direction           text not null check (direction in ('outgoing', 'incoming')),
  guardian_id         uuid references public.guardians (id) on delete set null,
  person              text not null check (length(person) between 1 and 120),
  channel             text not null check (channel in ('phone', 'whatsapp', 'meeting', 'email', 'other')),
  reason              text not null check (reason in ('absence', 'lateness', 'behaviour', 'academic', 'health', 'late_pickup', 'complaint', 'other')),
  outcome             text not null check (outcome in ('reached', 'no_answer', 'not_working')),
  given_reason        text check (length(given_reason) <= 300),
  summary             text check (length(summary) <= 1000),
  action_needed       boolean not null default false,
  action_taken        text check (length(action_taken) <= 500),
  counsellor_informed text not null default 'not_needed' check (counsellor_informed in ('yes', 'no', 'not_needed')),
  followup_on         date,
  followup_result     text check (length(followup_result) <= 2000),
  status              text not null default 'closed' check (status in ('open', 'closed')),
  -- Logged by the building's social counsellor (otherwise by the supervisor, cover or Head of Office).
  by_counsellor       boolean not null,
  recorded_at         timestamptz not null default now(),
  recorded_by         uuid references public.staff (id) on delete set null,
  updated_at          timestamptz,
  updated_by          uuid references public.staff (id) on delete set null,
  cancelled_at        timestamptz,
  cancelled_by        uuid references public.staff (id) on delete set null,
  cancel_reason       text check (length(cancel_reason) <= 300),
  check ((cancelled_at is null) = (cancel_reason is null)),
  check (direction = 'outgoing' or outcome = 'reached')
);
create index parent_contacts_student_idx on public.parent_contacts (student_id, on_date);
create index parent_contacts_date_idx on public.parent_contacts (academic_year_id, on_date);
create index parent_contacts_guardian_idx on public.parent_contacts (guardian_id);
create index parent_contacts_recorded_by_idx on public.parent_contacts (recorded_by);
create index parent_contacts_updated_by_idx on public.parent_contacts (updated_by);
create index parent_contacts_cancelled_by_idx on public.parent_contacts (cancelled_by);

-- ---------------------------------------------------------------------------
-- Attendance follow-up cases, opened by the app
-- ---------------------------------------------------------------------------
create table public.followup_cases (
  id                    uuid primary key default gen_random_uuid(),
  academic_year_id      uuid not null references public.academic_years (id) on delete cascade,
  student_id            uuid not null references public.students (id) on delete cascade,
  -- absence (without excuse, plus days from lateness), excused, late (per term), long (Ministry rule)
  kind                  text not null check (kind in ('absence', 'excused', 'late', 'long')),
  reached               smallint not null check (reached > 0),
  term                  smallint not null default 0 check (term between 0 and 2),
  reached_on            date not null,
  opened_at             timestamptz not null default now(),
  -- False when marks were changed later and the count is below the limit again.
  holds                 boolean not null default true,
  status                text not null default 'open' check (status in ('open', 'closed', 'withdrawn')),
  supervisor_contact_at timestamptz,
  counsellor_contact_at timestamptz,
  -- Lateness needs one parent contact; absence needs the supervisor's and the counsellor's.
  done_at               timestamptz generated always as (
    case when kind = 'late' then least(supervisor_contact_at, counsellor_contact_at)
         when supervisor_contact_at is not null and counsellor_contact_at is not null
           then greatest(supervisor_contact_at, counsellor_contact_at) end) stored,
  outcome               text check (length(outcome) <= 500),
  closed_at             timestamptz,
  closed_by             uuid references public.staff (id) on delete set null,
  unique (academic_year_id, student_id, kind, reached, term),
  check ((kind = 'late') = (term > 0)),
  check (status <> 'closed' or (closed_at is not null and length(trim(outcome)) > 0))
);
create index followup_cases_student_idx on public.followup_cases (student_id);
create index followup_cases_closed_by_idx on public.followup_cases (closed_by);

create table public.followup_actions (
  id       uuid primary key default gen_random_uuid(),
  case_id  uuid not null references public.followup_cases (id) on delete cascade,
  kind     text not null check (kind in ('summoned', 'verbal_warning', 'written_warning', 'discipline_committee', 'note')),
  note     text check (length(note) <= 500),
  added_at timestamptz not null default now(),
  added_by uuid references public.staff (id) on delete set null,
  check (kind <> 'note' or length(trim(note)) > 0)
);
create index followup_actions_case_idx on public.followup_actions (case_id);
create index followup_actions_by_idx on public.followup_actions (added_by);

create or replace function app.case_building(p_case uuid) returns text
language sql stable security definer set search_path = '' as $$
  select app.student_building(student_id) from public.followup_cases where id = p_case
$$;

alter table public.parent_contacts  enable row level security;
alter table public.followup_cases   enable row level security;
alter table public.followup_actions enable row level security;
revoke all on public.parent_contacts, public.followup_cases, public.followup_actions from anon, authenticated;
grant select on public.parent_contacts, public.followup_cases, public.followup_actions to authenticated;

create policy "contact log of the building" on public.parent_contacts
  for select to authenticated using (app.can('contacts.read', app.student_building(student_id)));
create policy "follow-up cases of the building" on public.followup_cases
  for select to authenticated using (app.can('followup.read', app.student_building(student_id)));
create policy "follow-up actions of the building" on public.followup_actions
  for select to authenticated using (app.can('followup.read', app.case_building(case_id)));

create trigger parent_contacts_audit after insert or update or delete on public.parent_contacts
  for each row execute function app.audit_change();
create trigger followup_cases_audit after insert or update or delete on public.followup_cases
  for each row execute function app.audit_change();
create trigger followup_actions_audit after insert or update or delete on public.followup_actions
  for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Which cases the marks call for (same rules as src/lib/followup/rules.ts)
-- ---------------------------------------------------------------------------
create or replace function app.target_list(p_year uuid, p_code text) returns int[]
language sql stable security definer set search_path = '' as $$
  select array_agg(trim(x)::int) from public.targets t, regexp_split_to_table(t.value_text, '[,;]') x
  where t.academic_year_id = p_year and t.code = p_code and trim(x) ~ '^[1-9][0-9]{0,2}$'
$$;

-- Only completed registers count. Absence: days without excuse in the year plus one day for every
-- LATE_DAY late arrivals of a term. Excused: counted separately. Long: real absence days only.
create or replace function app.cases_due(p_year uuid, p_students uuid[])
returns table (student_id uuid, kind text, reached int, term int, reached_on date)
language sql stable security definer set search_path = '' as $$
  with lim as (
    select app.target_list(p_year, 'ABS_MILESTONES') as absence, app.target_list(p_year, 'ABS_EXCUSED') as excused,
      app.target_list(p_year, 'ABS_LONG') as long, (app.target_list(p_year, 'LATE_REPEAT'))[1] as late,
      (app.target_list(p_year, 'LATE_DAY'))[1] as late_day
  ), marks as (
    select distinct on (e.student_id, r.on_date) e.student_id, r.on_date, e.status,
      case when y.t2_start is not null and r.on_date >= y.t2_start then 2 else 1 end as term
    from public.attendance_entries e
    join public.attendance_registers r on r.id = e.register_id and r.completed_at is not null
    join public.academic_years y on y.id = r.academic_year_id
    where r.academic_year_id = p_year and e.student_id = any (p_students)
    order by e.student_id, r.on_date, e.updated_at desc
  ), lates as (
    select m.student_id, m.on_date, m.term, row_number() over (partition by m.student_id, m.term order by m.on_date) as n
    from marks m where m.status = 'late'
  ), away as (
    select m.student_id, m.status, m.on_date, row_number() over (partition by m.student_id, m.status order by m.on_date) as n
    from marks m where m.status in ('absent', 'excused')
  ), unexcused as (
    select d.student_id, d.on_date, row_number() over (partition by d.student_id order by d.on_date) as n
    from (
      select a.student_id, a.on_date from away a where a.status = 'absent'
      union all
      select l.student_id, l.on_date from lates l, lim where lim.late_day is not null and l.n % lim.late_day = 0
    ) d
  )
  select u.student_id, 'absence', u.n::int, 0, u.on_date from unexcused u, lim where u.n = any (lim.absence)
  union all
  select a.student_id, 'excused', a.n::int, 0, a.on_date from away a, lim where a.status = 'excused' and a.n = any (lim.excused)
  union all
  select a.student_id, 'long', a.n::int, 0, a.on_date from away a, lim where a.status = 'absent' and a.n = any (lim.long)
  union all
  select l.student_id, 'late', l.n::int, l.term, l.on_date from lates l, lim where lim.late is not null and l.n % lim.late = 0
$$;

-- The first parent contact on each side since the case's limit was reached.
create or replace function app.refresh_case_contacts(p_students uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.followup_cases f set supervisor_contact_at = x.sup, counsellor_contact_at = x.cou
  from (
    select c.id,
      min(p.recorded_at) filter (where not p.by_counsellor) as sup,
      min(p.recorded_at) filter (where p.by_counsellor) as cou
    from public.followup_cases c
    left join public.parent_contacts p on p.student_id = c.student_id and p.academic_year_id = c.academic_year_id
      and p.cancelled_at is null and p.outcome = 'reached' and p.reason in ('absence', 'lateness') and p.on_date >= c.reached_on
    where c.student_id = any (p_students) and c.status = 'open'
    group by c.id
  ) x
  where f.id = x.id and (f.supervisor_contact_at, f.counsellor_contact_at) is distinct from (x.sup, x.cou)
$$;

create or replace function app.refresh_cases(p_students uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
  v_set  text[];
begin
  if v_year is null or coalesce(cardinality(p_students), 0) = 0 then return; end if;
  -- Kinds whose limit is in the setup workbook; without a limit nothing opens and nothing is withdrawn.
  v_set := array(
    select k.kind from (values ('absence', 'ABS_MILESTONES'), ('excused', 'ABS_EXCUSED'), ('long', 'ABS_LONG'), ('late', 'LATE_REPEAT')) k (kind, code)
    where app.target_list(v_year, k.code) is not null);

  insert into public.followup_cases as f (academic_year_id, student_id, kind, reached, term, reached_on)
  select v_year, d.student_id, d.kind, d.reached, d.term, d.reached_on from app.cases_due(v_year, p_students) d
  on conflict (academic_year_id, student_id, kind, reached, term) do update
    set status = 'open', holds = true, reached_on = excluded.reached_on, opened_at = now()
    where f.status = 'withdrawn';

  perform app.refresh_case_contacts(p_students);

  -- Below the limit again: withdrawn when nobody has acted on it, otherwise kept for a person to close.
  update public.followup_cases f set holds = x.holds,
    status = case when f.status = 'open' and not x.holds and f.supervisor_contact_at is null and f.counsellor_contact_at is null
                    and not exists (select 1 from public.followup_actions a where a.case_id = f.id)
                  then 'withdrawn' else f.status end
  from (
    select c.id, exists (
      select 1 from app.cases_due(v_year, p_students) d
      where d.student_id = c.student_id and d.kind = c.kind and d.reached = c.reached and d.term = c.term) as holds
    from public.followup_cases c
    where c.academic_year_id = v_year and c.student_id = any (p_students) and c.kind = any (v_set) and c.status <> 'withdrawn'
  ) x
  where f.id = x.id and f.holds <> x.holds;
end $$;

-- A register completed: the students marked in it. A mark changed afterwards: that student.
create or replace function app.register_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.completed_at is not null and old.completed_at is null then
    perform app.refresh_cases(array(select student_id from public.attendance_entries where register_id = new.id and status <> 'present'));
  end if;
  return null;
end $$;
create trigger attendance_registers_cases after update on public.attendance_registers
  for each row execute function app.register_cases();

create or replace function app.entry_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.status = old.status then return null; end if;
  elsif tg_op = 'INSERT' then
    if new.status = 'present' then return null; end if;
  else
    if old.status <> 'present' and exists (select 1 from public.attendance_registers where id = old.register_id and completed_at is not null) then
      perform app.refresh_cases(array[old.student_id]);
    end if;
    return null;
  end if;
  if exists (select 1 from public.attendance_registers where id = new.register_id and completed_at is not null) then
    perform app.refresh_cases(array[new.student_id]);
  end if;
  return null;
end $$;
create trigger attendance_entries_cases after insert or update or delete on public.attendance_entries
  for each row execute function app.entry_cases();

-- New limits in the setup workbook: work out the cases again.
create or replace function app.import_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'applied' and old.status = 'preview' then
    perform app.refresh_cases(array(
      select distinct e.student_id from public.attendance_entries e
      join public.attendance_registers r on r.id = e.register_id
      where r.academic_year_id = app.current_year_id() and r.completed_at is not null and e.status <> 'present'));
  end if;
  return null;
end $$;
create trigger import_batches_cases after update on public.import_batches
  for each row execute function app.import_cases();

create or replace function app.contact_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.refresh_case_contacts(array[new.student_id]);
  return null;
end $$;
create trigger parent_contacts_cases after insert or update of cancelled_at on public.parent_contacts
  for each row execute function app.contact_cases();

-- ---------------------------------------------------------------------------
-- Functions for the app
-- ---------------------------------------------------------------------------
-- A nine-digit number standing alone would be an ID (CPR) number; phone numbers have 8 digits or a +.
create or replace function app.has_id_number(p_text text) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p_text, '') ~ '(^|[^0-9+])[0-9]{9}([^0-9]|$)' $$;

-- Log a contact made today. `at` may be earlier today; the recorded time is the database clock.
create or replace function app.log_contact(p_student uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year     uuid := app.current_year_id();
  v_building text := app.student_building(p_student);
  v_time     time := coalesce(nullif(p_data->>'at', '')::time, date_trunc('minute', app.school_now()::interval)::time);
  v_guardian uuid := nullif(p_data->>'guardian', '')::uuid;
  v_person   text := nullif(trim(p_data->>'person'), '');
  v_outcome  text := coalesce(p_data->>'outcome', 'reached');
  v_given    text := nullif(trim(p_data->>'given_reason'), '');
  v_summary  text := nullif(trim(p_data->>'summary'), '');
  v_action   text := nullif(trim(p_data->>'action_taken'), '');
  v_needed   boolean := coalesce((p_data->>'action_needed')::boolean, false);
  v_followup date := nullif(p_data->>'followup_on', '')::date;
  v_id       uuid;
begin
  if v_building is null then raise exception 'student_not_enrolled' using errcode = 'P0001'; end if;
  if not app.can('contacts.write', v_building) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if v_time > app.school_now() then raise exception 'time_invalid' using errcode = 'P0001'; end if;
  if v_guardian is not null then
    select g.name into v_person from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
    where sg.student_id = p_student and sg.guardian_id = v_guardian;
  end if;
  if v_person is null then raise exception 'person_required' using errcode = 'P0001'; end if;
  if v_outcome = 'reached' and v_given is null and v_summary is null then raise exception 'summary_required' using errcode = 'P0001'; end if;
  if v_followup < app.school_today() then raise exception 'followup_passed' using errcode = 'P0001'; end if;
  if app.has_id_number(v_person) or app.has_id_number(v_given) or app.has_id_number(v_summary) or app.has_id_number(v_action) then
    raise exception 'id_number' using errcode = 'P0001';
  end if;
  insert into public.parent_contacts (academic_year_id, student_id, on_date, at_time, direction, guardian_id, person, channel, reason,
    outcome, given_reason, summary, action_needed, action_taken, counsellor_informed, followup_on, status, by_counsellor, recorded_by)
  values (v_year, p_student, app.school_today(), v_time, p_data->>'direction', v_guardian, v_person, p_data->>'channel', p_data->>'reason',
    v_outcome, v_given, v_summary, v_needed, v_action, coalesce(nullif(p_data->>'counsellor_informed', ''), 'not_needed'), v_followup,
    case when v_needed or v_followup is not null then 'open' else 'closed' end,
    not app.can('attendance.take', v_building), app.current_staff_id())
  returning id into v_id;
  return v_id;
end $$;

-- A saved contact is never rewritten: only its follow-up is added.
create or replace function app.update_contact(p_id uuid, p_result text, p_next date, p_close boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.parent_contacts;
begin
  select * into c from public.parent_contacts where id = p_id and cancelled_at is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not app.can('contacts.write', app.student_building(c.student_id)) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if c.status = 'closed' then raise exception 'already_closed' using errcode = 'P0001'; end if;
  if coalesce(trim(p_result), '') = '' then raise exception 'result_required' using errcode = 'P0001'; end if;
  if app.has_id_number(p_result) then raise exception 'id_number' using errcode = 'P0001'; end if;
  if not p_close and (p_next is null or p_next < app.school_today()) then raise exception 'followup_passed' using errcode = 'P0001'; end if;
  update public.parent_contacts
  set followup_result = concat_ws(E'\n', followup_result, app.school_today()::text || ': ' || trim(p_result)),
      followup_on = case when p_close then followup_on else p_next end,
      status = case when p_close then 'closed' else 'open' end,
      updated_at = now(), updated_by = app.current_staff_id()
  where id = p_id;
end $$;

create or replace function app.cancel_contact(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.parent_contacts;
begin
  select * into c from public.parent_contacts where id = p_id and cancelled_at is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not app.can('contacts.write', app.student_building(c.student_id)) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required' using errcode = 'P0001'; end if;
  update public.parent_contacts
  set cancelled_at = now(), cancelled_by = app.current_staff_id(), cancel_reason = trim(p_reason), status = 'closed'
  where id = p_id;
end $$;

create or replace function app.add_case_action(p_case uuid, p_kind text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app.can('followup.write', app.case_building(p_case)) then raise exception 'not_authorised' using errcode = '42501'; end if;
  perform 1 from public.followup_cases where id = p_case and status = 'open' for update;
  if not found then raise exception 'case_not_open' using errcode = 'P0001'; end if;
  if p_kind = 'note' and coalesce(trim(p_note), '') = '' then raise exception 'note_required' using errcode = 'P0001'; end if;
  if app.has_id_number(p_note) then raise exception 'id_number' using errcode = 'P0001'; end if;
  insert into public.followup_actions (case_id, kind, note, added_by)
  values (p_case, p_kind, nullif(trim(p_note), ''), app.current_staff_id()) returning id into v_id;
  return v_id;
end $$;

create or replace function app.close_case(p_case uuid, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.followup_cases;
begin
  if not app.can('followup.write', app.case_building(p_case)) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into c from public.followup_cases where id = p_case and status = 'open' for update;
  if not found then raise exception 'case_not_open' using errcode = 'P0001'; end if;
  if c.holds and c.done_at is null then raise exception 'contacts_missing' using errcode = 'P0001'; end if;
  if coalesce(trim(p_outcome), '') = '' then raise exception 'outcome_required' using errcode = 'P0001'; end if;
  if app.has_id_number(p_outcome) then raise exception 'id_number' using errcode = 'P0001'; end if;
  update public.followup_cases set status = 'closed', outcome = trim(p_outcome), closed_at = now(), closed_by = app.current_staff_id()
  where id = p_case;
end $$;

-- When an absent student counted as called on a day: a parent reached, or every guardian tried.
create or replace function app.called_at(p_student uuid, p_date date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select least(
    (select min(c.recorded_at) from public.parent_contacts c
     where c.student_id = p_student and c.on_date = p_date and c.cancelled_at is null and c.reason = 'absence' and c.outcome = 'reached'),
    (select case when count(*) > 0 and count(t.at) = count(*) then max(t.at) end
     from public.student_guardians sg
     left join lateral (
       select min(c.recorded_at) as at from public.parent_contacts c
       where c.student_id = p_student and c.guardian_id = sg.guardian_id and c.on_date = p_date
         and c.cancelled_at is null and c.reason = 'absence') t on true
     where sg.student_id = p_student))
$$;

-- Numbers per building for the control engine (task 23), no names. Excused students need no call;
-- a student excused or arriving after the deadline without a call keeps the task late.
create or replace function app.call_progress(p_date date)
returns table (building_code text, absent int, called int, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_year uuid := app.current_year_id();
begin
  if not app.is_active_staff() then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    with m as (
      select c.building_code as b, e.status,
        case when e.status = 'absent' then app.called_at(e.student_id, p_date)
             else least(e.status_at, app.called_at(e.student_id, p_date)) end as at
      from public.attendance_entries e
      join public.attendance_registers r on r.id = e.register_id and r.academic_year_id = v_year and r.on_date = p_date
      join public.classes c on c.academic_year_id = v_year and c.code = r.class_code
      left join public.late_arrivals l on l.id = e.late_arrival_id
      where e.status in ('absent', 'excused') or (e.status = 'late' and l.previous_status = 'absent')
    )
    select b.code, (count(m.b) filter (where m.status = 'absent'))::int,
      (count(m.at) filter (where m.status = 'absent'))::int, max(m.at)
    from public.buildings b left join m on m.b = b.code
    where b.academic_year_id = v_year group by b.code order by b.code;
end $$;

revoke all on function app.entry_status_at(), app.case_building(uuid), app.target_list(uuid, text), app.cases_due(uuid, uuid[]),
  app.refresh_case_contacts(uuid[]), app.refresh_cases(uuid[]), app.register_cases(), app.entry_cases(), app.import_cases(),
  app.contact_cases(), app.has_id_number(text), app.log_contact(uuid, jsonb), app.update_contact(uuid, text, date, boolean),
  app.cancel_contact(uuid, text), app.add_case_action(uuid, text, text), app.close_case(uuid, text), app.called_at(uuid, date),
  app.call_progress(date) from public, anon;
grant execute on function app.case_building(uuid), app.log_contact(uuid, jsonb), app.update_contact(uuid, text, date, boolean),
  app.cancel_contact(uuid, text), app.add_case_action(uuid, text, text), app.close_case(uuid, text), app.call_progress(date) to authenticated;

-- Entry points for the app (the Data API publishes the public schema); the checks are in app.*.
create or replace function public.log_contact(p_student uuid, p_data jsonb)
returns uuid language sql security invoker set search_path = '' as $$ select app.log_contact(p_student, p_data) $$;
create or replace function public.update_contact(p_id uuid, p_result text, p_next date, p_close boolean)
returns void language sql security invoker set search_path = '' as $$ select app.update_contact(p_id, p_result, p_next, p_close) $$;
create or replace function public.cancel_contact(p_id uuid, p_reason text)
returns void language sql security invoker set search_path = '' as $$ select app.cancel_contact(p_id, p_reason) $$;
create or replace function public.add_case_action(p_case uuid, p_kind text, p_note text)
returns uuid language sql security invoker set search_path = '' as $$ select app.add_case_action(p_case, p_kind, p_note) $$;
create or replace function public.close_case(p_case uuid, p_outcome text)
returns void language sql security invoker set search_path = '' as $$ select app.close_case(p_case, p_outcome) $$;
create or replace function public.call_progress(p_date date)
returns table (building_code text, absent int, called int, last_at timestamptz)
language sql security invoker set search_path = '' as $$ select * from app.call_progress(p_date) $$;
revoke all on function public.log_contact(uuid, jsonb), public.update_contact(uuid, text, date, boolean), public.cancel_contact(uuid, text),
  public.add_case_action(uuid, text, text), public.close_case(uuid, text), public.call_progress(date) from public, anon;
grant execute on function public.log_contact(uuid, jsonb), public.update_contact(uuid, text, date, boolean), public.cancel_contact(uuid, text),
  public.add_case_action(uuid, text, text), public.close_case(uuid, text), public.call_progress(date) to authenticated;
