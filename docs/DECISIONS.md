# Decisions log

| Date | Decision | Decided by |
|---|---|---|
| 11 Dec 2026 | Handover pack created from workflow matrix 06-REF-01 v1.2; phase 1 = building supervision | Principal |
| 11 Dec 2026 | Attendance is built into the app; the app does not depend on any external software | Principal |
| 11 Dec 2026 | Late arrivals and early leavers are recorded in the app | Principal |
| 14 Dec 2026 | Every supervisor task automated end to end: trigger, record, automatic check, independent cross-check, escalation, assessment link (06-REF-01 v1.2) | Principal |
| 11 Dec 2026 | Early leave: reception calls the duty social counsellor (daily schedule); counsellor attends within 10-15 minutes, checks the reason (formal appointment with proof), approves and records; building supervisor informed | Principal |
| 14 Dec 2026 | Sign-in with school Microsoft 365 accounts (sign-in only; roles held in the app) | Principal |
| 14 Dec 2026 | Attendance: morning register by the building supervisor and per-period attendance by teachers | Principal |
| 14 Dec 2026 | Hosting decided later; the app must run on the school's Azure or an on-site school server without changes | Principal |
| 14 Dec 2026 | Build plan approved (docs/BUILD PLAN.md): Next.js + TypeScript, PostgreSQL (Prisma), pg-boss jobs, PWA, English/Arabic, A4 printing | Principal |
| 14 Dec 2026 | App screen design: option C, navy side menu (moves right in Arabic, folds into a Menu button on phones) with NVS leaf-corner cards. Printed forms carry the official internal letterhead from the PDFs supplied (portrait, or A4 landscape for wide tables), used unchanged as an image. | Principal |
| 14 Dec 2026 | Code repository published as a public GitHub repository (macezzat/NVS-COUNSELLING-APP), including the handover documents in docs/. Replaces the earlier rule that the repository stays private. Secrets and real personal data must still never be committed. | Principal |
| 14 Dec 2026 | Supabase project tudrgzthchkaeekevvbu (Mumbai) used as a shared pilot database, as plain PostgreSQL only (no Supabase-specific services), tables closed to the Supabase Data API. Development and tests stay on the local database. Invented data only until data location (PDPL) and backups are approved. Hosting remains open. | Principal |
| 14 Dec 2026 | The app is built fully on Supabase: database, sign-in (Supabase Auth with the Microsoft provider, school tenant only) and access rules in the database (Row Level Security on every table). Replaces the Prisma/Better Auth design and the rule that the app must run unchanged on Azure or a school server: the app now depends on Supabase; the web pages still need a host (to be decided). Two projects: tudrgzthchkaeekevvbu (pilot, later live, Microsoft only) and feiluzerqzibazjuoocu (development and automated tests, invented test staff only). Invented data only until data location (PDPL) and backups are approved. | Principal |
| 14 Dec 2026 | Year setup import (build step 3): the Annual Setup Workbook import also creates staff records and role assignments from the Roles and Buildings sheets, so real staff names and school emails are stored in the Supabase project (Mumbai) from now on. Student data still only after approval of data location and backups. | Principal |
| 14 Dec 2026 | Annual Setup Workbook 00-FRM-03 v0.2: Buildings sheet gains "Supervisor email" and "Counsellor email" columns (added as the last two columns so existing formulas keep working); the import links each building's supervisor and counsellor by these emails. | Principal |
| 14 Dec 2026 | The App data administrator, the Head of Office and the Principal may each import the Annual Setup Workbook and make an imported year the current year. | Principal |
