# Plan: NVS Student Counselling Office App (phase 1, building supervision)

## Context
The Student Counselling Office (unit 06) runs the building supervisors' work through Microsoft Forms, Excel workbooks, paper forms and Classera. The Principal wants one self-contained web app that creates every task in the approved workflow matrix (06-REF-01 v1.2), records it, checks it on time, cross-checks it, escalates, and feeds the PERFORM evaluation, with attendance taken in the app. This plan answers `docs/FIRST PROMPT.txt`: architecture, data model, screens, automations, phased build with one pilot building, and the questions still open. Sources: `docs/REQUIREMENTS.md`, `docs/spec/workflow/00-FRM-03` (Annual Setup Workbook) and `06-REF-01`.

Decisions taken in this planning session (14 Dec 2026, Principal):
- Sign-in with school Microsoft 365 accounts (sign-in only; no other Microsoft dependency).
- Attendance: morning register by the supervisor **and** per-period attendance by teachers.
- Hosting: decide later. The app must therefore run unchanged on either the school's Azure or an on-site school server.

## 1. Architecture (recommended)
One web application, TypeScript end to end, portable between hosts.

| Part | Choice | Why |
|---|---|---|
| App | Next.js (React, server-rendered) as one Node.js app | One codebase for pages and server logic; runs on Azure App Service or a Windows server with Node (v26 already installed here) |
| Database | PostgreSQL, Prisma ORM with migrations | Runs on Azure Database for PostgreSQL or locally; strong data integrity for audit and rules |
| Sign-in | Auth.js with Microsoft Entra ID (school tenant only); app holds roles | Staff use @nvsbh.org accounts; access comes from the app's yearly role assignments, not from Microsoft groups |
| Timed jobs | pg-boss (job queue stored in PostgreSQL) | Bell-time checks, reminders, 3:30 chain checks, weekly/monthly runs; no extra service needed on either host |
| Phones | Installable web app (PWA), mobile-first layouts; in-app notifications plus web push | Supervisors move around the building; no app store |
| Bilingual | Next built-in dictionaries (`src/i18n`, `next/root-params`), English and Arabic message files; `dir="rtl"` for Arabic (changed from next-intl in step 1: one less dependency) | Every screen and printout in both languages, formal wording |
| Printing | A4 print stylesheets with the NVS letterhead; server PDF (headless Chromium) for stored PDFs such as the 8:00 attendance PDF | Paper file printed from the app; nothing filled twice |
| Files in and out | Excel import/export (exceljs), PDF, .ics calendar export | Self-contained: data moves only by files |
| Tests | Vitest for rules and calculations; Playwright for end-to-end screens | Requirement 9A.12: every rule tested before the pilot |

Hosting options kept open (both supported by the design):
- **School Azure:** App Service + Azure Database for PostgreSQL, automatic backups, phone access anywhere, monthly cost.
- **On-site server:** Node service + PostgreSQL on a school machine; nightly `pg_dump` backup to a second disk/OneDrive; phone access on school Wi-Fi unless IT publishes it.

Security: role-based access checked on the server for every request; building scoping (a supervisor sees only their building); confidential register restricted to supervisor, counsellors, Head of Office; audit log of every create, change and view of student or staff data; no CPR numbers stored; secrets in environment variables only; private repository.

## 2. Data model (core entities)
Grouped by area; every yearly table carries `academicYearId` so rollover needs no code change.

- **Year setup (imported from the Annual Setup Workbook):** AcademicYear (key dates: STAFF_RETURN, FIRST_DAY, terms), CalendarDay/Holiday, BellSchedule (A, B) and BellEvent (code, time per schedule), Building (schedule A/B/A+B, bus students), Class (grade, building, room, schedule), Role (code, bilingual name), RoleAssignment (role, person, building scope, dates), TargetRule (code, value), RoutineItem (task no., event code + offset, applies-to), Timetable (class, day, period, teacher), CounsellorDutySchedule (early-leave duty by weekday).
- **People:** StaffUser (Microsoft account id, name, email; no names hard-coded anywhere else), Student (name EN/AR, class, bus flag and route; no CPR), Guardian (name, relation, phone, authorised for pick-up).
- **Attendance:** AttendanceRegister (class, date, taker, completed at), AttendanceEntry (student, status Present/Absent/Late/Excused/Left early, times, reason), PeriodAttendance (class, date, period, teacher, entries), LateArrival, EarlyLeave (reception arrival, counsellor called/attended, reason, proof, decision, collected by), ParentCall, FollowUpCase (3/5/7 absences, repeated lateness), BusRosterCheck, DismissalHandover.
- **Supervision records:** DailyReport (auto-filled; Thursday section), AssemblyRecord (Form 2, per class), InspectionRound (Form 1, round 1-3, 20 items, weekly score), Incident and Referral (Resolution 279 category, step, counsellor attended time), ConfidentialCase, CorridorCheck, CameraLog, TeacherConcern, NotebookCheck, CleanerCheck (hygiene score), FaultReport, SafetyWalk, Initiative, TrainingRecord, MonthlyForm, ReadinessChecklist, AssignmentLetter, Evidence/Portfolio item.
- **Control engine:** TaskDefinition (one per matrix row 1-60: trigger, due rule, checker role, escalation ladder, domain), TaskInstance (dated item; state Due / Done on time / Done late / Missed / Excused, set from timestamps), Alert (level 1-4, recipient, viewed/acknowledged), Discrepancy (minor/major, source check), CorrectiveActionReply, Warning (step counted across the year), VerificationCheck (match/no match, domain).
- **Performance:** MonthlyScorecard (domains A-H, suggested vs confirmed, cap when match < VERIFY_MATCH), PerformanceAgreement, MidYearReview, AnnualEvaluation (Part A 80% with weights 20/12/12/12/8/8/4/4, Part B 20%, level from REVIEW_EXC/REVIEW_GOOD).
- **System:** AuditLog (who, when, entity, before, after, view), Notification, ImportBatch (file, rows, errors).

## 3. Screens per role
- **Building supervisor (phone first):** Today (timeline of tasks from bell codes with states and alerts); Morning register per class (default all Present, mark exceptions; bus students first); Late arrival desk and late slip; Absentee call list; Form 2 assembly; Form 1 rounds; corridor/break/camera/cleaner quick checks; incident and referral; fault report; daily report (pre-filled, confirm and submit); Thursday section; my follow-up cases; corrective action replies; monthly form; my scorecard and portfolio.
- **Teacher:** My lessons today with per-period attendance (mismatch with the morning register flagged); referral form; monthly anonymous survey.
- **Social counsellor:** Referrals queue with response timer; early-leave requests (duty counsellor); follow-up cases; confidential register; Thursday case review.
- **Reception:** Record guardian arrival for early leave and call the duty counsellor.
- **Checkers (attendance, bus collector, call sampler, safety, HR):** one screen each showing only the data their check needs, with a match / no match result.
- **Substitutions:** record supervisor absence and assign cover.
- **Head of Office:** live status of all buildings; alerts; discrepancies and replies; warnings (Saturday review); verification and audit forms (walk-through, monthly audit, peer audit); readiness walk-through; scorecards; mid-year and annual evaluations.
- **Principal:** daily exceptions, weekly summary, KPIs against targets, go-live report; read everything.
- **App administrator (CLASSERA_ADMIN role, IT):** import the Annual Setup Workbook and student/guardian/bus Excel files, review import errors, year rollover, user-role links.
- **Printouts (A4, letterhead, bilingual):** class register, late slip, early-leave record, Form 1, Form 2, daily report, parent contact log, readiness checklist, assignment letter, scorecard, 06-FRM-04 evaluation.

## 4. Automations (control engine)
- A nightly job generates each school day's TaskInstances per building from TaskDefinitions, bell codes (schedule A/B/A+B), timetable and calendar; no tasks on holidays.
- Timed jobs at each due time set states and raise alerts through the standard ladder (1 person, 2 Head of Office, 3 Principal, 4 HR; safety items straight to 2 and 3). Examples: 6:50 no check-in; 7:40/7:45/7:55 bus students unchecked; 7:55 and 8:00 registers not completed, 8:15 summary; 8:00 absentee call list, 8:20 reminder, 8:30 open calls; referral unanswered after COUNSELLOR_MIN; early leave not acknowledged in 5 minutes; daily report 2:00 reminder, 2:30 and 3:00 overdue, 3:30 missed with automatic warning step.
- Rules on new records: 3/5/7 absences and LATE_REPEAT lates open a follow-up case; Form 2 count vs classes present; period attendance vs morning register; late desk vs register.
- 3:30 chain checks (requirement 9A.9): bus morning list = dismissal hand-over; every absentee has a call; every violation has a referral and response; every Left early has an approved record; every hazard has a fault; daily report figures = records.
- Weekly (Thursday 4:00 summary; Saturday review list; pattern check for unlikely answers), monthly (scorecard with SCORE_CAP when match rate < VERIFY_MATCH, analysis, anonymised Digital Space export with a no-personal-data check), termly and annual (PERFORM forms).
- All thresholds read from TargetRule codes; all times from BellEvent codes plus offsets.

## 5. Phased build plan
Each step: plan for that feature, approval, build, tests, demo to the Principal.

**Phase 1A Foundations (no student data yet)**
1. Project skeleton: Next.js + TypeScript, Prisma, PostgreSQL locally, lint, Vitest, Playwright, git repo (private). English/Arabic layout with RTL, A4 print stylesheet and letterhead.
2. Microsoft 365 sign-in (needs IT to register the app in the tenant; a development login with invented test users until then).
3. Year setup: import the Annual Setup Workbook (Year, Calendar, Bell Schedules, Buildings, Classes, Roles, Targets and Rules, Routine) with an import report; role assignments and building scoping; audit log.
4. Control engine core: TaskDefinitions from the matrix, daily task generation, states, alerts and ladder, with tests for every rule (on time, late, missed, excused, escalation).

**Phase 1B Attendance for the pilot building**
5. Students, guardians and bus routes by Excel import (invented names in tests).
6. Morning register (bus students first), late arrival desk and slip, attendance checker dashboard, 8:00 PDF.
7. Absentee call list and parent contact log; follow-up cases (3/5/7, repeated lateness).
8. Per-period attendance by teachers from the class timetable; mismatch flags.
9. Early leave flow (reception, duty counsellor, supervisor notification).

**Phase 1C Daily supervision for the pilot building**
10. Today screen; Forms 1 and 2; quick checks (corridors, breaks, camera, cleaner, safety walk); incidents and referrals with counsellor timer; faults.
11. Daily report pre-filled from records, reminders, missed report warnings; Thursday section and weekly summary.
12. Pilot: one building for four weeks with daily review (requirement 9A.12), then fixes.

**Phase 2** all buildings; verification forms and discrepancies with corrective action replies; monthly scorecards; PERFORM mid-year and annual; readiness checklist; assignment letters; teacher survey; Digital Space exports.
**Phase 3** social counsellors' workflow (after 00-FRM-05) and shared student record. **Phase 4** go live for all staff at the start of 2027-28 via year rollover.

## 6. Verification
- Unit tests (Vitest) for every deadline, state, escalation step, warning count, follow-up rule, rate calculation and score; PERFORM cases from 06-FRM-04: all 4s = 100 Outstanding, all 3s = 75 Good, all 1s = 25 Inadequate, Part A 4 and Part B 2 = 90 (3.6) Outstanding, any blank = Incomplete.
- A simulated school day test: seed invented data, advance a fake clock through the bell events and assert the tasks, alerts and chain-check results.
- Import test with the real Annual Setup Workbook structure (no student data) and an invented student file.
- End-to-end (Playwright) for the register, late desk, call list, early leave and daily report on phone and desktop sizes, in English and Arabic; print previews checked on A4.
- Demo to the Principal at the end of each step; pilot building for four weeks before all buildings.

## 7. Questions to answer before or during the build
Needed for Phase 1B (attendance):
1. Absence milestones: answered 15 Dec 2026 (3, 5, 7 without excuse and 4, 7, 11 with excuse, over the school year; see DECISIONS).
1a. Bell times in Ramadan: the workbook holds one set of times for the year. Needed before Ramadan (expected February 2027).
1b. The school's wording for the printed warning letters (3, 5, 7 days).
2. Per-period attendance: which record is official for the day when the morning register and a teacher's period register disagree? Who resolves it?
3. Class timetables (01.7-REF-06) as a file: which period each teacher has with each class (needed for per-period attendance).
4. Late arrivals: answered 15 Dec 2026 (the late-arrival gate duty rota, plus the building supervisor; see DECISIONS).
4a. How long uploaded absence documents (for example medical reports) are kept, and who deletes them. Until decided, recorded documents cannot be deleted in the app.
5. Early leave: accepted reasons and proof; what happens if not valid; emergency collection without an appointment?
6. Student, guardian and bus route Excel from the Registration Office for the pilot building (real data only on the hosted system, never in the repository).
7. Ministry attendance reporting: is an export file needed, and in which format?

Needed before going live:
8. Hosting (school Azure or on-site server) and who maintains the app and backups.
9. IT: register the app in the school's Microsoft tenant for sign-in.
10. Which building is the pilot, and the target start date in Term 2.
11. Question lists of the current Microsoft Forms (daily report, monthly, corrective action, referral) exported into `docs/spec/forms`.
12. Agreement on the known differences listed in `docs/notes/Building Supervision Adjustments Applied.md` (PERFORM labels and goal counts).

Phase 3: the social counsellors' completed template 00-FRM-05.

Decisions from this session will be added to `docs/DECISIONS.md` once the plan is approved.

## Progress
- 14 Dec 2026: step 1 (skeleton) done: Next.js 16, Prisma 7 with local Prisma Postgres for development, English/Arabic routing with RTL, A4 print stylesheet, bell-time resolver with tests, Vitest and Playwright passing.
- Open from step 1: the printed letterhead is temporary (official logo only). Needs the exact internal letterhead as one image (render the official .docx header with LibreOffice or Word, or a PDF/PNG of it from the school), never rebuilt by hand.
- 14 Dec 2026: step 2 (sign-in and access control) done: Better Auth 1.7 with Microsoft Entra ID (school tenant only, waiting for IT registration, see `docs/IT/Microsoft sign-in registration.md`), staff list gate, 12-hour sessions, role assignments with building scope, permission table, Staff and roles screen, audit of sign-in, refusal, sign-out and staff changes, development sign-in with invented users. 33 unit and 26 end-to-end tests pass.
- Open from step 2: live Microsoft sign-in to be tested once IT sends the tenant ID, client ID and secret. The Arabic names of the four roles not in the workbook (building supervisor, social counsellor, teacher, reception) and "App data administrator" were written by the developer and need checking. The placeholder 2026-27 year in the seed is replaced by the workbook import in step 3.
- 14 Dec 2026: screen design option C (navy side menu, leaf-corner cards) built; printed forms now carry the official internal letterhead (PDFs in docs/spec/letterhead/). 33 unit and 28 end-to-end tests pass.
- 14 Dec 2026: Supabase pilot database connection prepared (direct PostgreSQL); superseded the same day by the next line.
- 14 Dec 2026: app moved fully onto Supabase (decision in DECISIONS.md): Supabase Auth (Microsoft provider, waiting for IT), tables and access rules in `supabase/migrations/`, staff-list gate and audit log as database triggers, permission table generated from `src/lib/auth/permissions.ts`. Prisma, Better Auth and the local database removed. Development project feiluzerqzibazjuoocu with invented test staff; pilot project tudrgzthchkaeekevvbu cleaned and set up the same way (staff list empty). 39 unit, 8 access-rule and 28 end-to-end tests pass. Note: the architecture sections above still describe Prisma and pg-boss; scheduled jobs (automations) will need a Supabase equivalent (pg_cron or scheduled Edge Functions), to be planned in the step that first needs them.
- 14 Dec 2026: step 3 (year setup import) done. Annual Setup Workbook 00-FRM-03 v0.2 adds supervisor and counsellor email columns to the Buildings sheet (last two columns, so the workbook's formulas still work). The app reads the .xlsx itself (fflate, no Excel library), checks every sheet (errors stop the import, warnings are shown), compares it with the year already in the app, and applies it in one database transaction (`app.apply_year_import`): year dates, calendar, bell times, buildings, classes, targets, supervisors' routine, staff records and role assignments. Screens: Year setup (upload, check, apply, make current; App data administrator, Head of Office and Principal) and School year (read-only, all staff, with a bilingual A4 printout). Migration `20261214150000_year_setup.sql` applied to the development project and the pilot. 71 unit, 13 access-rule and 32 end-to-end tests pass.
- Open from step 3: the real 2026-27 workbook is to be imported on the pilot by the Principal from the Year setup screen (it replaces the placeholder year's dates). Checks on the real workbook: no errors; 180 school days, as the workbook says; warnings for 2 overlapping holidays (National Day in the winter break, Eid Al Fitr in the spring break) and 5 role holders without email (04.5 owner, HR head, executive secretary, timetabler, duty coordinator), who get no role until an email is added. Assumed for the school-day count: weekdays minus holidays between the first and last day for students (a difference is a warning only).
- 14 Dec 2026: step 4 (control engine core) done. The 60 matrix tasks are read from 06-REF-01 v1.2 (`npm run gen:tasks`, a unit test checks they still match). For each building and school day the app builds the task list from the bell times (A and B schedules), works out each task's state (Due, Done on time, Done late, Missed at 3:30 pm, Excused) from the times, and raises alerts through the ladder (supervisor, Head of Office, Principal, HR) with every view and acknowledgement logged. Live now: tasks 17, 18, 25, 26, 38 (confirmation tap) and 39 (absence and cover); the others show "arrives with its form". Screens: Today (timeline, Confirm), Alerts (count in the menu, Acknowledge), All buildings (Head of Office and Principal), Absence and cover (substitutions officer and Head of Office) and an A4 bilingual daily control sheet. Migrations `20261214170000_control_engine.sql` and `20261214171000_cover_officer_reads.sql` applied to the development project and the pilot. 88 unit, 17 access-rule and 38 end-to-end tests pass.
- Open from step 4: no scheduled job yet: states and alerts are worked out when a page is opened, so alerts reach people only when they open the app (push or email alerts and freezing each day's list come with hosting and a scheduler). A past day is shown with the current bell times. The "3 late arrivals in a month" HR alert counts late or missed arrivals in the calendar month. The missed-daily-report warning steps (verbal, written, final written, HR meeting) are written and tested and switch on with the daily report form (step 11).
- 15 Dec 2026: step 5 (students, guardians and bus routes) done. New import workbook 00-FRM-06 (Students, Bus routes, Lists, Read me sheets), downloaded from the app as a blank template or as the current list with app student numbers (S plus five digits, never reused); the Registration Office changes it and uploads it back; the app checks it (no ID numbers, classes and routes known, valid phones, guardians who may collect, class counts against the year setup), shows what will change and applies it in one transaction. In-app admission and changes on the student page. Screens: Students (by building and class, counts per class), student page (guardians and phones only for roles allowed them), Student import, A4 bilingual bus roster per building by route (no ID numbers) and class door list. A year import cannot remove a class that still has students. Migration `20261215090000_students.sql` applied to the development project and the pilot (pilot: tables only, no students until the Principal approves the data location and backups). 102 unit, 22 access-rule and 46 end-to-end tests pass.
- 15 Dec 2026: step 6 (morning register, late arrivals, attendance checker, bus rosters) done. Annual Setup Workbook 00-FRM-03 v0.3 adds the sheet Duty Schedules (late-arrival gate duty by weekday; later the counsellors' early-leave duty) and the roles NURSE and CLINIC_HEAD. Screens: Attendance (bus students first, then every class), Class register (Present by default; Absent or Absent, excused with a reason and an uploaded photo or PDF; reason required for changes after 8:00 and on past days), Late arrivals (gate duty and building supervisors, with a late slip), Attendance check (every building live, rates against RATE_ABSENCE and RATE_LATE, report to the Head of Office), Bus rosters (collector's confirmation), Absence documents, attendance history on the student page, and A4 bilingual prints of the class register, the attendance report and the late slip. Matrix tasks 20 and 22 are live: closed by their records, not by a tap, with the matrix alerts. Absence documents are in a private store; every opening is logged. Migration `20261215140000_attendance.sql` applied to the development project and the pilot (pilot: no students or documents). 119 unit, 29 access-rule and 58 end-to-end tests pass.
- Open from step 6: the Principal fills in the Duty Schedules sheet and the two new role holders in workbook v0.3 and imports it on the pilot. Alerts still reach people only when they open the app (no scheduler yet). The register and late arrivals work on school days from the end of assembly (7:30) and the start of assembly (7:15). "Left early" arrives with step 9. A student admitted after a class register is completed counts as Present that day until marked otherwise.
- 15 Dec 2026: step 7 (parent calls, contact log, attendance follow-up) done. Annual Setup Workbook 00-FRM-03 v0.4 adds the targets ABS_EXCUSED, ABS_LONG and LATE_DAY. Screens: Parent calls (today's absent students with their guardians' phones, by 8:30), Parent contact log (incoming and outgoing; a saved contact is only followed up or cancelled with a reason), Attendance follow-up (cases the app opens by itself at the limits decided on 15 Dec 2026) with a case page, the year's counts, cases and contacts on the student page, and A4 bilingual prints of the log and the case. Matrix tasks 23 and 24 are live; the Principal is alerted at the last absence limit and at the long absence. Migration `20261215170000_parent_contact_follow_up.sql` applied to the development project and the pilot (pilot: no students). 147 unit and 35 access-rule tests pass; the 68 end-to-end tests passed, and the follow-up, attendance and student ones passed again after the last screen corrections.
- Open from step 7: workbook v0.4 is kept on the Principal's computer and not in this public repository, because its Roles sheet holds staff emails (v0.1 to v0.3 already here do too: the Principal to decide). a year setup already started from workbook v0.3 needs the three new target rows (or v0.4), otherwise those cases do not open. Ramadan bell times (section 7, 1a) and the wording of warning letters (1b) need decisions. The matrix and 04.5-FRM-02 still say "3 in one week" for repeated lateness. Limits per subject wait for the teachers' period registers (step 8). Alerts still reach people only when they open the app.
- 15 Dec 2026: step 8, part A (class timetable, lesson attendance, missing-student alerts) done on the development project. Annual Setup Workbook 00-FRM-03 v0.5 adds the sheets Departments, Teachers and Subjects and nine targets; the new import form is 00-FRM-07 Class Timetable Import Workbook. Screens: Class timetable (aSc XML or the Excel form, checked and compared before it is applied, with a start date), My lessons (record attendance, choose the students of a group once, "I am covering"), Lesson attendance (students to check first, then every class by period) and an A4 bilingual lesson register. A student in school but missing from a lesson is an alert of matrix task 22: supervisor and counsellor at once, Head of Office after LESSON_CHECK_MIN, Head of Office and Principal at once when not found in school. The morning register is never changed by a lesson. Migrations `20261215200000_lesson_tables.sql` and `20261215201000_lesson_functions.sql` applied to the development project. 188 unit, 44 access-rule and 78 end-to-end tests pass.
- Open from step 8A: the aSc reader follows the published layout of the export and has to be checked with one real export from the timetable coordinator (the Excel form works meanwhile). The school fills in Departments, Teachers and Subjects in workbook v0.5, which stays on the Principal's computer because it holds staff emails. The Arabic names of the roles HOD and VICE_PRINCIPAL need checking. Part B (lessons not recorded and warnings, subject limits, lateness marks) follows after the demo of part A.
- 16 Dec 2026: the two step 8A migrations applied to the pilot project (empty tables, no students, no timetable). Compared with the development project: tables, constraints, indexes, access rules, triggers and role permissions are the same; functions are the same apart from one blank line in `app.record_late_arrival`, and the development project also lets Supabase's service role run the public functions (the app does not use it). Security advisor on the pilot: no findings.
