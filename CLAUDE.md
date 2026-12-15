# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```
npm run dev           # dev server, http://localhost:3000 (redirects to /en or /ar), uses the DEV Supabase project
npm run typecheck     # next typegen + tsc (typegen creates LayoutProps/PageProps and next/root-params types)
npm run lint
npm test              # Vitest unit tests (src/**/*.test.ts)
npx vitest run src/lib/time/bell.test.ts   # one test file; add -t "name" for one test
npm run test:rls      # access-rule (RLS) tests: signs in as each invented test user on the DEV project
npm run build         # next build
npm run e2e           # Playwright (e2e/), desktop and phone; starts `next dev` on port 3100 against the DEV project
npx playwright test -g "sign out"          # one e2e test by name
npm run gen:reference # rewrite supabase/reference/roles.sql after changing permissions.ts or roles.ts
```

Environment (all gitignored; template `.env.example`): `.env.production.local` holds the PILOT project's two public values for `npm run build` / `npm start`; `.env.development.local` holds the DEV project's `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public values), `NEXT_PUBLIC_MICROSOFT_SIGN_IN`, `DEV_LOGIN` and `DEV_LOGIN_PASSWORD` (read by `next dev`, never by a production build; with `DEV_LOGIN=true` in production the app refuses to start). The app uses no database password, service key or certificate.

## Stack and code layout

Approved build plan: `docs/BUILD PLAN.md` (architecture, data model, screens, automations, build steps, open questions; progress at the end). Status: steps 1 (skeleton), 2 (sign-in and access control) 3 (year setup import from the Annual Setup Workbook, `src/lib/setup/`, screens `admin/year-setup` and `year`) 4 (control engine core, `src/lib/control/`, screens `today`, `alerts`, `control`, `admin/cover`) 5 (students, guardians and bus routes, `src/lib/students/`, screens `students`, `admin/students`), 6 (attendance, `src/lib/attendance/`, screens `attendance`, `late`) and 7 (parent calls, contact log and follow-up cases, `src/lib/followup/`, screens `calls`, `contacts`, `followup`) done, on Supabase (the plan's Prisma/pg-boss architecture sections are superseded where they differ).

- **Next.js 16 (App Router, `cacheComponents` on)** with React 19, TypeScript, Tailwind 4. This Next version differs from older training data: read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`). Middleware is `src/proxy.ts` (exports `proxy`).
- **Page pattern (required by cache components / instant navigation):** a page's default export is a static shell `<Suspense fallback={<PageLoading />}><XContent /></Suspense>`; everything that reads the session, `searchParams` or the database lives in `XContent` (see `src/app/[lang]/page.tsx`). Without it the dev server logs "encountered uncached/runtime data during prerendering". Recently visited pages stay mounted but hidden, so e2e tests use the `visible()`/`byTestId()` helpers in `e2e/helpers.ts`.
- **Sign-in and access (Supabase Auth, `src/lib/auth/`, `src/lib/supabase/`):** Microsoft (Supabase `azure` provider, school tenant set in the Supabase dashboard; button shown when `NEXT_PUBLIC_MICROSOFT_SIGN_IN=true`) on the pilot; email + password for invented test staff on DEV only. Microsoft returns to `/api/auth/callback`. Only active staff on the app's staff list (`public.staff`) get a sign-in account: a BEFORE INSERT trigger on `auth.users` refuses others (`not_on_staff_list`). Pages call `requireUser(locale)` or `requirePermission(locale, action, { buildingCode })` from `session.ts` (signed in but not active staff goes to `/api/auth/sign-out?error=staff_inactive`); the TypeScript `can()` table in `permissions.ts` drives screens and menus (a role with `buildingCode` applies to that building only; the confidential register is supervisor of the building, counsellors and HEAD_SCO only, not PRINCIPAL alone). Proxy refreshes the session cookie and redirects signed-out visitors; the real checks are server-side and in the database. Use `createClient()` from `src/lib/supabase/server.ts` (acts as the signed-in person; it calls `io()` because Supabase reads the clock).
- **Server actions** cannot use `next/root-params`: pages pass `lang` as a hidden form field (see `src/app/[lang]/admin/staff/actions.ts`). Calendar dates use Bahrain time via `schoolToday()` in `src/lib/time/school-date.ts`.
- **Languages:** every page lives under `src/app/[lang]/` (`en`, `ar`). `[lang]` is a root param: server code gets the locale with `getLocale()` / strings with `getDictionary()` from `src/i18n/dictionaries.ts` (uses `next/root-params`, so not usable in Client Components, Server Actions or Route Handlers: pass strings down as props). Strings live in `src/i18n/dictionaries/en.json` and `ar.json`, which must keep the same keys. `<html dir>` is `rtl` for Arabic; use logical CSS (`text-start`, `ms-`/`me-`) not left/right. Use the `.ar` class for Arabic text inside an English page.
- **Printing:** printed forms are bilingual whatever the screen language (English / Arabic). Wrap each A4 sheet in `.print-page`; hide controls with `.no-print` (see `src/app/globals.css`, `src/app/[lang]/print-preview/page.tsx`). Every form starts with `src/components/print/PrintHeader.tsx`, which shows the official internal letterhead (`orientation` portrait, or landscape for wide tables). The letterhead images in `public/brand/letterhead-*.png` are rendered at 300 dpi from the PDFs in `docs/spec/letterhead/` (header strip down to the rule, with pymupdf); never edit or rebuild them by hand, re-render if the school changes the letterhead.
- **Screen layout (design option C, decided 14 Dec 2026):** every signed-in page wraps its content in `AppShell` (`src/components/shell/`): navy side menu (on the right in Arabic through the page direction), a navy top bar with a Menu button on phones. Add menu entries in `AppShell` (filtered with `can()`). Cards use `LeafCard` / `.rounded-leaf` (brand leaf corner 0 24px 0 24px) on the `bg-nvs-canvas` page colour. In e2e tests call `openMenu(page)` before using menu links or Sign out.
- **Brand:** NVS tokens in `globals.css` (`nvs-blue` #12284C dominant, `nvs-red` #F32735 accent only), Poppins + Noto Kufi Arabic served locally via `@fontsource` (no external font calls), logos in `public/brand/` copied from the nvs-branding skill. Never redraw the logo.
- **Supabase (database, sign-in, access rules; decision 14 Dec 2026):** projects DEV `feiluzerqzibazjuoocu` (development, tests, invented test staff in `src/lib/auth/test-staff.ts`, added with `scripts/dev-test-staff.ts`) and PILOT `tudrgzthchkaeekevvbu` (Microsoft only; e2e and RLS tests refuse it). Schema, Row Level Security, triggers in `supabase/migrations/` (source of truth; apply to DEV, test, then PILOT; no local Supabase, no Docker). **Every new table: enable RLS, explicit policies, closed to `anon`;** permission checks in SQL use `app.can(action, building)`, which reads `public.role_actions` generated from `permissions.ts` (`npm run gen:reference`; a unit test fails if they differ). The audit log is written by database triggers (staff, role assignments, sessions), never by app code. After a migration, update `src/lib/supabase/types.ts` (Supabase type generator). Invented data only until the Principal approves data location and backups (`docs/IT/Supabase database.md`).
- **Year setup (step 3):** the Annual Setup Workbook (00-FRM-03, v0.2 adds Buildings email columns, v0.3 the Duty Schedules sheet and the roles NURSE and CLINIC_HEAD, v0.4 the targets ABS_EXCUSED, ABS_LONG and LATE_DAY) is read by `src/lib/setup/` (own .xlsx reader on `fflate`; `parse-workbook.ts` returns the year setup plus issues, error codes have messages in `setup.issueText`, a unit test checks every code has one). Upload saves an `import_batches` row; `app.apply_year_import(batch)` writes calendar, bells, buildings, classes, targets, routine, staff and role assignments in one transaction (the setup tables have no write policies). Read a year back with `loadYearSetup()` (`src/lib/setup/load.ts`). The e2e test imports the invented workbook from `test-workbook.ts` into the DEV year 2026-2027.
- **Control engine (step 4):** `src/lib/control/` holds the matrix task list (`matrix-tasks.ts`, generated by `npm run gen:tasks` from 06-REF-01; a unit test checks it matches), the live rules as bell event + offset and role codes (`definitions.ts`), and the pure `dayPlan()` (`engine.ts`) that turns setup + confirmations + absence + minutes now into items with states and alerts. Nothing is scheduled: `load.ts` works it out on each page load. Stored: `task_confirmations` (database clock, written only by `app.confirm_task`), `staff_absences` (cover becomes a one-day COVER_1 assignment) and `alert_receipts`. Alert key: `date|building|task|slot|Llevel`. Action names must match `^[a-z]+\.[a-z]+$` (no underscores).
- **Students (step 5):** school-wide record (`students`, permanent; `student_enrolments` per year with class, bus, route, status; `guardians` shared by siblings through `student_guardians`; `bus_routes` per year). Loaded from import workbook 00-FRM-06 (`src/lib/students/`: `workbook.ts` writes it with `src/lib/setup/xlsx-write.ts`, `parse.ts` reads and checks it, `diff.ts` compares); the app makes the student numbers (S00001); rows without a number are new students. Writes only through `app.apply_student_import` and `app.save_student` (`students.manage`: REGISTRATION, CLASSERA_ADMIN); reading by building with `students.read` and `guardians.read`. No ID (CPR) numbers anywhere: checked in the file, the form and the database. A class with students cannot be deleted (trigger `classes_keep_students`). Invented pupils in `test-students.ts`; the e2e test marks each run's pupils with a run code.
- **Attendance (step 6):** `src/lib/attendance/rules.ts` holds the pure rules (register phases, late or not, counts, rates, what a form sends), `load.ts` reads, `summary.ts` adds up per building. The same rules are enforced by `app.save_register`, `app.save_bus_check`, `app.record_late_arrival` and the other functions in `20261215140000_attendance.sql` (no direct table writes). Every student of a completed register without an entry is Present; Late comes only from `late_arrivals`. Late arrivals are recorded by today's `LATE_GATE` rota (`duty_assignments`, written by a trigger when a year import is applied) or `attendance.take` for the building: not a role, so use `onGateDuty()`. Control tasks 20 and 22 have `record` in `definitions.ts`: closed by `attendance_progress` counts, not by `confirm_task`. Absence documents sit in the private bucket `absence-documents`; open them only through `/api/absence-documents/[id]`, which logs the view first. The register opens at ASM_END, so the attendance e2e tests skip before 7:30 Bahrain time.
- **Parent calls and follow-up (step 7):** `src/lib/followup/rules.ts` holds the pure rules (limits from targets, counts, cases due, when a student counts as called), `load.ts` reads. The same rules run in the database (`app.cases_due`, `app.called_at` in `20261215170000_parent_contact_follow_up.sql`): change both together; an access-rule test compares them. Triggers on completed registers, marks, contacts and year imports open, withdraw or update `followup_cases`; nobody opens one by hand. Contacts are not linked to a case by id: a reached contact about absence or lateness made since the limit was reached counts for it (`supervisor_contact_at`, `counsellor_contact_at`). Saved contacts are never rewritten, only followed up or cancelled. Task 23 has `record: "calls"`; task 24 is one item per case (`caseItem()` in `engine.ts`, slot like `S00001_ABS3`), its alert key carries the day the case opened, and `caseNotices()` tells the Principal at the last absence limit and at ABS_LONG until acknowledged. All forms post to `contacts/actions.ts`, which returns only to an allowed page (`BACK`).
- **Long lists:** the Supabase API cuts answers at 1,000 rows without an error; read lists that can be longer with `allRows()` (`src/lib/supabase/all-rows.ts`).
- **Packages:** `@supabase/ssr` and `@supabase/supabase-js` pinned to exact versions. npm 11 blocks install scripts unless approved (`npm install-scripts approve <pkg>`).
- **Rules as pure functions:** time and rule logic go in `src/lib/` as pure, unit-tested functions with values passed in (never read times or targets from constants). Example: `src/lib/time/bell.ts` resolves "event code + offset" per schedule, with A+B buildings expanded to both schedules.

## Project documents

- `docs/REQUIREMENTS.md`: the main requirements (~90 KB). Read it first.
- `docs/DECISIONS.md`: decisions log (date, decision, who decided). `docs/FIRST PROMPT.txt`: the intended first task.
- `docs/notes/`: `NVS System Conventions.md` (school-wide rules for every NVS deliverable) and `Building Supervision Adjustments Applied.md` (recent changes, known disagreements between documents, open items).
- `docs/spec/`: source documents (.xlsx/.docx/.odt/.pdf): `workflow/` (matrix 06-REF-01 v1.2, Annual Setup Workbook 00-FRM-03, document pack, department template 00-FRM-05), `forms/` (existing paper and Excel forms to rebuild as screens), `reference/` (duty schedules, dismissal procedure, school map, cleaner schedules), `hr-performance/` (PERFORM framework, agreement, annual evaluation, job descriptions).
- `docs/HANDOVER CLAUDE.md`: the brief that came with the pack; this file supersedes it and includes its content.
- `NVS Building Supervision Workflow - App Specification.html`: a single-page rendering of the whole pack, including the full bilingual workflow matrix (Workflow Matrix, Automation and Control, Control Engine, Daily Timeline, Verification, KPIs, Forms, People, Codes, 06-FRM-03, 06-FRM-04, Annual Setup Workbook sheets). Handy for reading the matrix without opening Excel.
- `06-REF-01 ... v1.2.xlsx` (root) duplicates `docs/spec/workflow/`; `NVS-Counselling-App handover pack.zip` is the original pack the docs were extracted from.

The workflow matrix 06-REF-01 is the source of truth for every task, deadline, checker, KPI and escalation. To read .xlsx/.docx from the shell use Python (`openpyxl`, `zipfile`); `unzip` is not installed.

## What the app is

A web app for the Student Counselling Office (unit 06) of New Vision School, Magabah, Bahrain. Owner: the Principal, Dr. Mahmoud Ezzat, acting Head of the Student Counselling Office. Phase 1 covers the building supervisors (six buildings: 2, 4, 5, 6, 7, 8; Grades 1-12), including a built-in attendance module that replaces Classera for attendance. Later phases add the social counsellors' workflow (pending their template 00-FRM-05) and a shared student record.

Phases (REQUIREMENTS section 12): 1) foundations and attendance for one pilot building; 2) all buildings, verification, warnings, scorecards, PERFORM evaluation, readiness checklist, letters; 3) social counsellors; 4) go live for all staff at the start of 2027-28.

## How to work

- Start every new feature in plan mode: propose data model, screens and steps, and wait for the Principal's approval before writing code.
- Ask when a rule is missing or two documents disagree. Never invent school rules, deadlines or targets. Known disagreements (PERFORM vs earlier evaluation labels, 8 vs 9 goals, etc.) are listed in `docs/notes/Building Supervision Adjustments Applied.md`.
- Log decisions in `docs/DECISIONS.md` (date, decision, who decided).
- Write tests for every deadline, escalation and score calculation; the matrix and 06-FRM-04 give the expected results (e.g. PERFORM: all 4s = 100 Outstanding, all 3s = 75 Good, all 1s = 25 Inadequate, any blank = Incomplete; Part A 80%, Part B 20%).

## Design rules that shape the architecture

These come from the NVS System Conventions (year-on-year design rules) and apply to all code:

- **Annual Setup Workbook (00-FRM-03) is the single source for anything that changes yearly**: calendar and holidays, bell schedules, buildings, classes, roles and holders, targets. Year rollover must happen from this data with no code changes.
- **Roles, not names**: people link to role codes (e.g. HEAD_SCO, ATT_CHECKER, RECEPTION, SOCIAL_COUNSELLOR) through a yearly assignment table.
- **Times are bell event codes plus offsets** per building schedule (A, B or A+B), never typed clock times (e.g. ASM_START, BUS_ROSTER, ATT_DEADLINE).
- **Targets are target codes** from the Targets and Rules sheet (e.g. RATE_ABSENCE, VERIFY_MATCH), never hard-coded numbers.
- **Every task is automated end to end** (decision 14 Dec 2026, REQUIREMENTS 9A): trigger, record, automatic check, independent cross-check, escalation, link to the assessment.
- **Self-contained**: no dependency on Classera, Microsoft Forms, Outlook or other external software (Supabase is the app's own platform); data moves in and out as files (Excel, PDF, .ics). Microsoft 365 may be used for sign-in only, if chosen.
- **Bilingual**: English first, then Arabic; Arabic right to left; formal wording, no emojis, no em dashes.
- **Printable**: every form prints cleanly on A4 with the NVS letterhead; nothing is filled in twice.
- Documents follow NVS naming: `[Unit]-[Type]-[No.] Title vX.Y.ext` (types PRO, MAN, FRM, PLN, REP, REC, REF).

## Key business rules already decided

- Daily deadlines: arrive 6:45; assembly 7:15-7:30 with Form 2; bus rosters by 7:45; attendance complete by 8:00 (checker dashboard, result to Head of Office by 8:15); parents of absent students called by 8:30; daily report by 2:30 pm; counsellor attends a referral within 15 minutes.
- Missed daily report steps, counted across the year: verbal, written, final written warning, then an HR meeting for each further miss.
- Attendance statuses: Present (default), Absent, Late (with time), Absent excused (reason and document), Left early. Changes after 8:00 need a logged reason. Late arrivals after ASM_START are recorded with time, reason, who brought the student, parent informed.
- Early leave is approved by the duty social counsellor, not the building supervisor: reception records the guardian's arrival and calls the counsellor (daily duty schedule); counsellor must attend within 10-15 minutes (over 15 flagged to the Head of Office); valid reason needs a formal appointment with proof; supervisor is notified in-app.
- Performance: HR framework PERFORM, Part A results and KPIs 80%, Part B competencies 20%; agreement in August, mid-year review in January, annual evaluation in June.
- Camera monitoring: viewing for supervision and safety only, own building only, no copying or sharing.

## Data protection

- No real student data in the repository; test fixtures use invented names. No CPR (ID) numbers unless the Principal approves.
- The confidential register is restricted to the supervisor, counsellors and the Head of Office. Nothing personal is exported to NVS Digital Space.
- Comply with Bahrain's Personal Data Protection Law (Law No. 30 of 2018): backups and an audit log are required. The GitHub repository (macezzat/NVS-COUNSELLING-APP) is PUBLIC by the Principal's decision (14 Dec 2026): never commit secrets, real student or staff personal data, or exports from the live database.

## Decided in planning (14 Dec 2026, see docs/DECISIONS.md)

Sign-in with school Microsoft 365 accounts (sign-in only; roles held in the app). Attendance: morning register by the supervisor and per-period attendance by teachers. Data, sign-in and access rules live in Supabase (replaces the earlier portability rule); where the web pages are hosted is decided later.

## Still open

The full list is in `docs/BUILD PLAN.md` section 7. Key ones: hosting, Ramadan bell times, the wording of warning letters, which register is official when morning and period registers disagree, how long absence documents are kept, accepted early-leave reasons, Ministry attendance reporting, and the social counsellors' workflow. Do not assume answers to these.
