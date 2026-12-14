# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```
npm run db:start      # start the local PostgreSQL (Prisma Postgres, server "nvs-counselling"; prints DATABASE_URL); db:stop to stop
npm run dev           # dev server, http://localhost:3000 (redirects to /en or /ar)
npm run db:migrate    # create/apply a migration after editing prisma/schema.prisma then run db:generate (Prisma 7 does not regenerate on migrate)
npm run db:generate   # regenerate the Prisma client into src/generated/prisma (gitignored)
npm run db:seed       # roles, a placeholder 2026-27 year, INVENTED test staff for the dev sign-in (re-runnable)
npm run typecheck     # next typegen + tsc (typegen creates LayoutProps/PageProps and next/root-params types)
npm run lint
npm test              # Vitest unit tests (src/**/*.test.ts)
npx vitest run src/lib/time/bell.test.ts   # one test file; add -t "name" for one test
npm run build         # prisma generate + next build
npm run e2e           # Playwright (e2e/), desktop and phone; starts `next dev` on port 3100, needs db:start + db:seed
npx playwright test -g "sign out"          # one e2e test by name
```

Environment (all gitignored; template `.env.example`): `.env` holds `DATABASE_URL`, `SHADOW_DATABASE_URL` (local Prisma Postgres runs the shadow DB on the next port), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and the `MICROSOFT_*` values once IT supplies them. `DEV_LOGIN` and `DEV_LOGIN_PASSWORD` live only in `.env.development.local` (read by `next dev`, never by a production build); with `DEV_LOGIN=true` in production the app refuses to start. The local Prisma Postgres server ignores the database name (single database); never run `prisma migrate reset` without the user's consent.

## Stack and code layout

Approved build plan: `docs/BUILD PLAN.md` (architecture, data model, screens, automations, build steps, open questions; progress at the end). Status: steps 1 (skeleton) and 2 (sign-in and access control) done.

- **Next.js 16 (App Router, `cacheComponents` on)** with React 19, TypeScript, Tailwind 4. This Next version differs from older training data: read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`). Middleware is `src/proxy.ts` (exports `proxy`).
- **Page pattern (required by cache components / instant navigation):** a page's default export is a static shell `<Suspense fallback={<PageLoading />}><XContent /></Suspense>`; everything that reads the session, `searchParams` or the database lives in `XContent` (see `src/app/[lang]/page.tsx`). Without it the dev server logs "encountered uncached/runtime data during prerendering". Recently visited pages stay mounted but hidden, so e2e tests use the `visible()`/`byTestId()` helpers in `e2e/helpers.ts`.
- **Sign-in and access (Better Auth 1.7, `src/lib/auth/`):** Microsoft Entra ID locked to the school tenant (enabled only when `MICROSOFT_*` are set), database sessions of 12 hours, telemetry off, Microsoft tokens stripped before storage. Only active users on the app's staff list (`User` table, `active`) may sign in: `validateUserInfo` gates Microsoft, a `session.create.before` hook gates every method. Pages call `requireUser(locale)` or `requirePermission(locale, action, { buildingCode })` from `session.ts`; all role rules are in the pure `can()` table in `permissions.ts` (a role with `buildingCode` applies to that building only; the confidential register is supervisor of the building, counsellors and HEAD_SCO only, not PRINCIPAL alone). Proxy only checks the cookie; the real check is server-side. Write audit entries with `audit()` from `src/lib/audit.ts`.
- **Server actions** cannot use `next/root-params`: pages pass `lang` as a hidden form field (see `src/app/[lang]/admin/staff/actions.ts`). Calendar dates use Bahrain time via `schoolToday()` in `src/lib/time/school-date.ts`.
- **Languages:** every page lives under `src/app/[lang]/` (`en`, `ar`). `[lang]` is a root param: server code gets the locale with `getLocale()` / strings with `getDictionary()` from `src/i18n/dictionaries.ts` (uses `next/root-params`, so not usable in Client Components, Server Actions or Route Handlers: pass strings down as props). Strings live in `src/i18n/dictionaries/en.json` and `ar.json`, which must keep the same keys. `<html dir>` is `rtl` for Arabic; use logical CSS (`text-start`, `ms-`/`me-`) not left/right. Use the `.ar` class for Arabic text inside an English page.
- **Printing:** printed forms are bilingual whatever the screen language (English / Arabic). Wrap each A4 sheet in `.print-page`; hide controls with `.no-print` (see `src/app/globals.css`, `src/app/[lang]/print-preview/page.tsx`). Every form starts with `src/components/print/PrintHeader.tsx`, which shows the official internal letterhead (`orientation` portrait, or landscape for wide tables). The letterhead images in `public/brand/letterhead-*.png` are rendered at 300 dpi from the PDFs in `docs/spec/letterhead/` (header strip down to the rule, with pymupdf); never edit or rebuild them by hand, re-render if the school changes the letterhead.
- **Screen layout (design option C, decided 14 Dec 2026):** every signed-in page wraps its content in `AppShell` (`src/components/shell/`): navy side menu (on the right in Arabic through the page direction), a navy top bar with a Menu button on phones. Add menu entries in `AppShell` (filtered with `can()`). Cards use `LeafCard` / `.rounded-leaf` (brand leaf corner 0 24px 0 24px) on the `bg-nvs-canvas` page colour. In e2e tests call `openMenu(page)` before using menu links or Sign out.
- **Brand:** NVS tokens in `globals.css` (`nvs-blue` #12284C dominant, `nvs-red` #F32735 accent only), Poppins + Noto Kufi Arabic served locally via `@fontsource` (no external font calls), logos in `public/brand/` copied from the nvs-branding skill. Never redraw the logo.
- **Database:** PostgreSQL through Prisma 7 with the `pg` driver adapter (`src/lib/db.ts`, server-only); config in `prisma.config.ts`. Stay on stable Prisma 7: npm's `latest` tag for `prisma` points at an 8.0 release candidate, so pin versions when installing. npm 11 blocks install scripts unless approved (`npm install-scripts approve <pkg>`).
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
- **Self-contained**: no dependency on Classera, Microsoft Forms, Outlook or other external software; data moves in and out as files (Excel, PDF, .ics). Microsoft 365 may be used for sign-in only, if chosen.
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

Sign-in with school Microsoft 365 accounts (sign-in only; roles held in the app). Attendance: morning register by the supervisor and per-period attendance by teachers. Hosting decided later, so the app must run unchanged on the school's Azure or an on-site server (no host-specific services).

## Still open

The full list is in `docs/BUILD PLAN.md` section 7. Key ones: hosting, how absence milestones (3, 5, 7) are counted, which register is official when morning and period registers disagree, who records late arrivals at the gate, accepted early-leave reasons, Ministry attendance reporting, and the social counsellors' workflow. Do not assume answers to these.
