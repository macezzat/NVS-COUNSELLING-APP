-- Step 8D: meetings and calendars (decided by the Principal, 16 Dec 2026). Tables and access rules.
-- Every staff member may call a meeting. It is confirmed when every required person has approved; then it is
-- in everyone's calendar. In a meeting about an escalation the staff member cannot decline, only ask for
-- another time. Written only by the functions in 20261216181000_meeting_functions.sql. Closed to anon.

create table public.meetings (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id),
  kind             text not null check (kind in ('staff', 'escalation')),
  -- The escalation the meeting is about.
  warning_id       uuid references public.duty_warnings (id) on delete cascade,
  organiser_id     uuid not null references public.staff (id),
  -- Empty for a meeting about an escalation: the app names it from the escalation, in both languages.
  subject          text not null check (length(subject) <= 200),
  notes            text check (length(notes) <= 2000),
  place            text not null check (length(place) between 1 and 200),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  -- A new time starts a new round: everyone answers again.
  round            smallint not null default 1,
  status           text not null default 'proposed' check (status in ('proposed', 'confirmed', 'cancelled', 'lapsed')),
  -- When the request for this round was sent, and until when people should answer (empty without the targets).
  sent_at          timestamptz not null default now(),
  reply_due_at     timestamptz,
  confirmed_at     timestamptz,
  -- Set by the Principal or HR when no time was agreed (meeting about an escalation only).
  final_at         timestamptz,
  closed_at        timestamptz,
  close_reason     text check (length(close_reason) <= 300),
  created_at       timestamptz not null default now(),
  check ((kind = 'escalation') = (warning_id is not null)),
  check (kind = 'escalation' or length(subject) > 0),
  check (ends_at > starts_at and ends_at <= starts_at + interval '8 hours'),
  check (final_at is null or kind = 'escalation'),
  check ((status = 'confirmed') <= (confirmed_at is not null)),
  check ((status in ('cancelled', 'lapsed')) = (closed_at is not null))
);
create index meetings_year_idx on public.meetings (academic_year_id);
create index meetings_organiser_idx on public.meetings (organiser_id, starts_at);
create index meetings_open_idx on public.meetings (starts_at) where status in ('proposed', 'confirmed');
-- One meeting at a time for an escalation.
create unique index meetings_warning_open on public.meetings (warning_id) where status in ('proposed', 'confirmed');
create index meetings_warning_idx on public.meetings (warning_id);

create table public.meeting_people (
  id          uuid primary key default gen_random_uuid(),
  meeting_id  uuid not null references public.meetings (id) on delete cascade,
  staff_id    uuid not null references public.staff (id),
  required    boolean not null,
  answer      text not null default 'waiting' check (answer in ('waiting', 'approved', 'declined', 'other_time')),
  reason      text check (length(reason) <= 500),
  added_at    timestamptz not null default now(),
  seen_at     timestamptz,
  answered_at timestamptz,
  unique (meeting_id, staff_id),
  check ((answer = 'waiting') = (answered_at is null))
);
create index meeting_people_staff_idx on public.meeting_people (staff_id);

-- Times a person suggested instead, for the round they answered.
create table public.meeting_suggestions (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  staff_id   uuid not null references public.staff (id),
  round      smallint not null,
  starts_at  timestamptz not null,
  unique (meeting_id, staff_id, round, starts_at)
);
create index meeting_suggestions_staff_idx on public.meeting_suggestions (staff_id);

-- The answers of earlier rounds, kept when a new time is set: proof of who was asked, when, and what they said.
create table public.meeting_earlier_answers (
  meeting_id  uuid not null references public.meetings (id) on delete cascade,
  round       smallint not null,
  staff_id    uuid not null references public.staff (id),
  starts_at   timestamptz not null,
  sent_at     timestamptz not null,
  answer      text not null,
  reason      text,
  seen_at     timestamptz,
  answered_at timestamptz,
  primary key (meeting_id, round, staff_id)
);
create index meeting_earlier_answers_staff_idx on public.meeting_earlier_answers (staff_id);

-- Times a person keeps free for themselves. The note is private: only its owner reads it, and for that
-- reason these rows are not copied to the audit log.
create table public.busy_times (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references public.staff (id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  note       text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index busy_times_staff_idx on public.busy_times (staff_id, starts_at);

alter table public.staff_notices drop constraint staff_notices_kind_check;
alter table public.staff_notices add constraint staff_notices_kind_check check (kind in (
  'missed_teacher', 'missed_building', 'uncovered', 'week_department', 'week_school', 'deductions',
  'warning', 'warning_issued', 'warning_copy', 'warning_reply', 'warning_outcome', 'warning_hr', 'warning_cancelled',
  'meeting_request', 'meeting_moved', 'meeting_details', 'meeting_answer', 'meeting_confirmed', 'meeting_final', 'meeting_cancelled',
  'meeting_lapsed', 'meeting_reminder', 'meeting_unanswered', 'meeting_today', 'meeting_absent', 'meeting_clash'));

-- ---------------------------------------------------------------------------
-- Who may read a meeting
-- ---------------------------------------------------------------------------
-- The Principal (level 3) or HR (level 4 and referrals), never the person it is about; not once it is decided.
create or replace function app.schedules_escalation(w public.duty_warnings) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.is_active_staff() and w.staff_id <> app.current_staff_id() and w.cancelled_at is null and w.hr_text is null and (
    (w.level = 3 and w.issuer_role = 'PRINCIPAL' and w.outcome is null and app.issues_warning(w))
    or (app.can('warnings.hr') and (w.issuer_role = 'HR_HEAD' or w.outcome = 'hr_referral'))), false)
$$;

-- Changes a meeting: the organiser, or whoever may schedule the meeting about that escalation today.
create or replace function app.runs_meeting(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and exists (
    select 1 from public.meetings m left join public.duty_warnings w on w.id = m.warning_id
    where m.id = p_id and (m.organiser_id = app.current_staff_id() or (m.kind = 'escalation' and app.schedules_escalation(w))))
$$;

-- The organiser and the people invited. A meeting about an escalation also HR.
create or replace function app.meeting_visible(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.runs_meeting(p_id)
    or exists (select 1 from public.meeting_people p where p.meeting_id = p_id and p.staff_id = app.current_staff_id())
    or (app.can('warnings.hr') and exists (select 1 from public.meetings m where m.id = p_id and m.kind = 'escalation'))
$$;

alter table public.meetings            enable row level security;
alter table public.meeting_people      enable row level security;
alter table public.meeting_suggestions enable row level security;
alter table public.busy_times          enable row level security;
alter table public.meeting_earlier_answers enable row level security;
revoke all on public.meetings, public.meeting_people, public.meeting_suggestions, public.meeting_earlier_answers, public.busy_times from anon, authenticated;
grant select on public.meetings, public.meeting_people, public.meeting_suggestions, public.meeting_earlier_answers, public.busy_times to authenticated;

create policy "organiser, invited people, HR for escalations" on public.meetings
  for select to authenticated using (app.meeting_visible(id));
-- Reasons and suggestions: only the person and whoever runs the meeting.
create policy "own answer, or the meeting one runs" on public.meeting_people
  for select to authenticated using (staff_id = (select app.current_staff_id()) or app.runs_meeting(meeting_id));
create policy "own suggestions, or the meeting one runs" on public.meeting_suggestions
  for select to authenticated using (staff_id = (select app.current_staff_id()) or app.runs_meeting(meeting_id));
create policy "own earlier answers, the meeting one runs, HR for escalations" on public.meeting_earlier_answers
  for select to authenticated using (staff_id = (select app.current_staff_id()) or app.runs_meeting(meeting_id)
    or ((select app.can('warnings.hr')) and app.meeting_visible(meeting_id)));
create policy "own busy times" on public.busy_times
  for select to authenticated using (staff_id = (select app.current_staff_id()));

create trigger meetings_audit after insert or update or delete on public.meetings for each row execute function app.audit_change();
create trigger meeting_people_audit after insert or update or delete on public.meeting_people for each row execute function app.audit_change();
create trigger meeting_suggestions_audit after insert or update or delete on public.meeting_suggestions for each row execute function app.audit_change();

revoke all on function app.schedules_escalation(public.duty_warnings), app.runs_meeting(uuid), app.meeting_visible(uuid) from public, anon, authenticated;
grant execute on function app.runs_meeting(uuid), app.meeting_visible(uuid) to authenticated;
