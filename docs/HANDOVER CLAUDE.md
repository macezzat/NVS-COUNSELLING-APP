# CLAUDE.md: NVS Student Counselling Office App

## What this project is
A web app for the Student Counselling Office of New Vision School (Magabah, Bahrain). Phase 1 covers the building supervisors (six buildings, Grades 1-12); later phases add the social counsellors. The owner is the Principal, Dr. Mahmoud Ezzat, who is also acting Head of the Student Counselling Office.

Read `docs/REQUIREMENTS.md` first. The source documents are in `docs/spec` (workflow matrix, setup workbook, forms, HR performance framework, reference schedules) and the project rules in `docs/notes`.

## How to work
- Start every new feature in plan mode: propose the data model, screens and steps, and wait for approval before writing code.
- Build in the phases listed in REQUIREMENTS.md section 12. Pilot one building before all buildings.
- Ask when a rule is missing or two documents disagree. Do not invent school rules, deadlines or targets.
- Keep a short `docs/DECISIONS.md` log: date, decision, who decided.
- Write tests for every deadline, escalation and score calculation (the matrix and 06-FRM-04 give expected results).

## Rules that always apply
- Roles, not names: link people to role codes through a yearly assignment table (Annual Setup Workbook, sheet Roles).
- Times come from bell event codes plus offsets, per building schedule (A, B or A+B), never typed clock times.
- Targets come from target codes (sheet Targets and Rules), never hard-coded numbers.
- Bilingual UI and outputs: English first, then Arabic; Arabic right to left. Formal language, no emojis, no em dashes.
- Every form prints cleanly on A4 with the NVS letterhead; nothing is filled in twice.
- Student data is confidential: no real student data in the repository, test fixtures use invented names; no ID (CPR) numbers anywhere unless the Principal approves; the confidential register is restricted to the supervisor, counsellors and the Head of Office; nothing personal is exported to NVS Digital Space.
- Sign-in method to be decided (app accounts or school Microsoft accounts for sign-in only). Keep secrets out of the repository.
- The repository stays private.

## Decisions already taken (see docs/notes)
- Building supervisors belong to the Student Counselling Office (unit 06).
- Daily deadlines: arrive 6:45; assembly 7:15-7:30 with Form 2 by the supervisor; bus rosters by 7:45; attendance in the app by 8:00; parents of absent students called by 8:30; daily report by 2:30 pm; counsellor attends a referral within 15 minutes.
- Missed daily report steps, counted all year: verbal, written, final written warning, then HR meeting for every further miss.
- Performance evaluation: HR framework PERFORM, 80% results and KPIs, 20% competencies; agreement August, mid-year review January, annual evaluation June.
- Start of year (August): assignment letter for the full workflow, PERFORM documents and agreement, building readiness checklist, yearly action plan, camera access, final bus rosters.
- Camera monitoring during lessons: viewing for supervision and safety only, own building only, no copying or sharing of footage.
- Attendance is taken in the app (REQUIREMENTS section 10A). The app is self-contained: no dependency on Classera, Microsoft Forms, Outlook or other external software; data in and out by files.

## Still to decide before building
Hosting and data storage, sign-in method, Ministry attendance reporting, attendance milestone counting, and the social counsellors' workflow. See REQUIREMENTS.md section 13.
