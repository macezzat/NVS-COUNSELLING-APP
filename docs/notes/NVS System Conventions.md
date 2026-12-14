# NVS System Conventions (read first in every chat of this project)

Set up 5 December 2026 at the Principal's request; restructured by department the same day; year-on-year design rules added 6 December 2026. Every chat in the "NVS 2026-27" project builds part of one integrated New Vision School management system. Follow these rules in every chat.

## Locations (Principal's PC, OneDrive for Business)
- **Two computers:** main PC desktop-0ftn597 uses `C:\Users\macez\OneDrive - new vision school\...`; second PC desktop-5a1i68o uses `C:\Users\USER\OneDrive - new vision school\...` (same OneDrive, same subfolders; ignore the older partial copy on D:\OneDrive - new vision school). Use the path for the computer that is connected (get_device_info).
- **System folder (save everything here):** `C:\Users\macez\OneDrive - new vision school\Nvs 2026-27 New`
- **Original reference folder (read only, never modify):** `C:\Users\macez\OneDrive - new vision school\NVS 2026-27` (about 900 original files: Ahlam, ACCOUNTS, HR, KG, MOE, Social counseling office, etc.)
- **Copies of the originals inside the system:** each unit has a `0 Originals` subfolder holding a copy of its original folders (original names kept), made with `00 System Hub\Tools\RUN - Copy Original Files.cmd` (robocopy; mapping as in the register sheet "Reference Folder Map"). Re-running the tool refreshes these copies. Treat `0 Originals` as source material: when a document is reviewed or rebuilt, save the new version with a proper code in the unit's standard subfolders and register it.
- Request access to both folders with device_request_folder_access at the start of a chat if they are not connected.
- Folders containing `_OBSOLETE - DELETE THIS FOLDER.txt` are leftovers from earlier structures; ignore them and never save into them (the tool offers to delete them).

## Structure: by department (matches the chart "Classification of Positions by Direct Supervisor and Administrative Hierarchy", file 01.2-REF-05)
Department > Unit > standard subfolder. Departments 05, 06, 07, 08 have no units (subfolders sit directly inside).

**The Principal's three initiatives** sit together in 01 Office of the Principal: Lead to Exceed (01.2), Assess to Success (01.3) and Train to Sustain (01.4). Assess to Success and Train to Sustain are Dr. Ezzat's initiatives; Ms. Jameela Ebrahim (Head of HR) is responsible for implementing them.

| Unit | Folder path | Owner |
|---|---|---|
| 00 | 00 System Hub (Templates, Tools) | Principal |
| 01.1 | 01 Office of the Principal\01.1 Strategy and Improvement | Dr. Mahmoud Ezzat |
| 01.2 | 01 Office of the Principal\01.2 Lead to Exceed | Dr. Mahmoud Ezzat |
| 01.3 | 01 Office of the Principal\01.3 Assess to Success (school-wide observations, teacher categories, staff evaluation, coaching) | Dr. Mahmoud Ezzat (initiative owner); Ms. Jameela Ebrahim (implementation) |
| 01.4 | 01 Office of the Principal\01.4 Train to Sustain (PD programme, training needs, certificates, impact) | Dr. Mahmoud Ezzat (initiative owner); Ms. Jameela Ebrahim (implementation) |
| 01.5 | 01 Office of the Principal\01.5 BQA and MOE Compliance | Dr. Mahmoud Ezzat |
| 01.6 | 01 Office of the Principal\01.6 Governance and Policies | Dr. Mahmoud Ezzat |
| 01.7 | 01 Office of the Principal\01.7 Brand and Calendars (Letterheads / Logos and Brand Guidelines / Calendars and Timetables) | Ms. Rose, Executive Secretary |
| 02.1 | 02 British Section\02.1 Academic Departments | Ms. Mariam Gulraiz |
| 02.2 | 02 British Section\02.2 Assessment and Examinations (IGCSE, AS/A Level, PIRLS) | Ms. Mariam Gulraiz |
| 02.3 | 02 British Section\02.3 SEN and Gifted | Ms. Mariam Gulraiz |
| 02.4 | 02 British Section\02.4 Activities and Projects | School Activities Coordinator |
| 02.5 | 02 British Section\02.5 Digital Space and Evidence | Ms. Mariam Gulraiz |
| 03.1 | 03 National Track\03.1 Teaching Quality (applies Assess to Success 01.3 to the National Track) | Mr. Ahmed Fathi |
| 03.2 | 03 National Track\03.2 Academic Departments | Mr. Ahmed Fathi |
| 03.3 | 03 National Track\03.3 Assessment and National Exams | Mr. Ahmed Fathi |
| 04.1 | 04 Admin and Financial Services\04.1 Finance and Accounts | Mr. Ahmed Fathi |
| 04.2 | 04 Admin and Financial Services\04.2 IT and Platforms | Mr. Ahmed Fathi |
| 04.3 | 04 Admin and Financial Services\04.3 Administration | Mr. Ahmed Fathi |
| 04.4 | 04 Admin and Financial Services\04.4 Labs and Library | Mr. Ahmed Fathi |
| 04.5 | 04 Admin and Financial Services\04.5 Operations and Safety (building supervisors, security, maintenance, clinic, transport, hall booking) | Mr. Ahmed Fathi |
| 05 | 05 Human Resources | Ms. Jameela Ebrahim |
| 06 | 06 Student Counselling Office (includes the building supervisors; decided 6 Dec 2026) | Head of Student Counselling Office (post vacant; the Principal is acting head; do not name the former holder) |
| 07 | 07 Admissions and Registration (incl. marketing, welcome package, parent lists, Bridges beyond boundary) | Ms. Najah Ali |
| 08 | 08 Kindergarten | KG Head |
| 99 | 99 Archive | Ms. Rose |

Standard subfolders in every unit (and in 05-08): `0 Originals` (copies of original files), `1 Protocols`, `2 Manuals`, `3 Forms`, `4 Records and Reports`, `5 Reference`. Empty folders hold `_Folder Guide.txt`. Keep folder and file names short: Windows paths must stay well under 260 characters.

A process shared by several departments is filed with the unit that owns it and linked to the others through the register.

## Naming
`[Unit]-[Type]-[No.] Title vX.Y.ext`, e.g. `01.3-PRO-02 Lesson Observation Protocol v1.0.docx`; departments without units: `06-PRO-01 Student Referral Protocol v1.0.docx`.
Types: PRO protocol/procedure/policy/framework/workflow; MAN user manual; FRM form/template/checklist; PLN plan; REP report; REC record; REF reference.
Versions: v0.x draft, v1.0 first approved, v1.1 minor, v2.0 major. Old versions go to 99 Archive.

## System folder and NVS Digital Space
- **System folder = departments.** Holds protocols, user manuals, blank forms, approved plans.
- **NVS Digital Space (SharePoint quality site) = BQA domains.** Holds completed evidence. Items numbered item.domain as in the approved NVS Digital Space Guide (02.5-MAN-01): 1.1-10.1 Academic Achievement; 1.2-13.2 Personal Development and Wellbeing; 1.3-5.3 Teaching, Learning and Assessment; 1.4-10.4 Leadership, Management and Governance; DL-1.4 to DL-12.4 Digital Learning project. Link: https://newvisionschoolbh.sharepoint.com/:f:/s/quality/IgBxkSXEB180Rp62dB9Mz-lGAR-R4GVQ0ywCd_wj4Zx8Muw?e=46OvnY
- Completed evidence is never kept in both places.
- **Link 1:** register column "Digital Space Ref" (refs separated by "; ", e.g. `3.4; DL-11.4`; "All"; "n/a"). Sheet "Digital Space Map" counts linked docs per item.
- **Link 2:** every protocol's section 7 states, for each form, the Digital Space item it is uploaded to, frequency and who uploads; the user manual repeats it.

## Register (00 System Hub\NVS Master Document Register.xlsx)
Sheet "Document Register" columns A-R: Code, Title, Unit (text, e.g. 01.3), Department*, Unit name*, Subfolder, Type, Status, Owner*, Version, Linked doc, Digital Space Ref, Date added, File name, Original name, Original location, Notes, Open file* (* = formula from sheet "Units": INDEX/MATCH on Unit; Open = HYPERLINK("..\"&Units path&"\"&Subfolder&"\"&File name), Subfolder "(root)" for files at unit root). Other sheets: How to Use, Units, Digital Space Map, Type Codes, Reference Folder Map, Change Log. Files in `0 Originals` are not registered individually.
Stage the register first and commit with expectedMtimeMs so the Principal's edits are not overwritten; preserve his edits when adding rows.

## Mandatory rules for every new deliverable
1. Every PRO must have a matching MAN with the same number, built from `00 System Hub\Templates\00-FRM-01 Protocol Template` and `00-FRM-02 User Manual Template` (including Digital Space Ref and the section 7 evidence table).
2. Word documents use the NVS internal letterhead (nvs-branding skill). Bilingual, English first then Arabic, formal, no emojis, no em dashes. Use the most appropriate Microsoft format.
3. Save to the correct unit subfolder (device_commit_files), add a register row and a Change Log line.
4. Files the Principal uploads in any chat are also saved into the right unit folder and registered.
5. Check the register for the next free number and related documents before creating anything; also check the unit's `0 Originals` folder for existing originals to build on.
6. Arabic file names in the original folder often use decomposed characters (e.g. ي + hamza U+0654). When staging originals, copy paths exactly from a device_list_dir result (JSON escapes), not retyped.

## Next-year system folder (created 6 December 2026)
`C:\Users\macez\OneDrive - new vision school\NVS 2027-28`: same departments, units and subfolders as `Nvs 2026-27 New` (including `0 Originals`), each with a 2027-28 `_Folder Guide.txt`; guides in the folders where a new-year prerequisite is saved say which prerequisite and which Annual Setup sheet it feeds (01.7 Calendars and Timetables; 01.1 Records; 01.3 Forms; 02.5 Manuals; 04.2 Records; 04.5 Reference; 05 Records; 07 Records). 00 System Hub holds 00-FRM-03 NVS Annual Setup Workbook 2027-28 v0.1, 00-MAN-01, its own NVS Master Document Register (7 rows: 00-MAN-01, 00-REC-01, 00-FRM-01..04, 06-REF-01; Units sheet paths relative to NVS 2027-28; 06 owner shown as Head of Student Counselling Office, acting Principal), Templates (00-FRM-01, 00-FRM-02, 00-FRM-04). Approved 2026-27 documents are carried into it at rollover, after review. Work on next-year items goes here; current-year work stays in `Nvs 2026-27 New`.

## Year-on-year design rules (decided 6 December 2026)
The system must run every year without being rebuilt; the Principal is preparing a full workflow matrix for every department for the next academic years. Final build of all units happens when staff return at the start of the next school year.
1. **Annual Setup Workbook (00-FRM-03, 00 System Hub):** single source for everything that changes each year: dates and holidays, bell schedules (event codes), buildings, classes and student numbers, roles and who holds them, targets and rules. Each June a copy is made for the next year; owners fill their sheets by staff return (sheet Prerequisites shows what is complete); then the year rollover regenerates forms, workbooks, registers and Outlook calendars from it.
2. **Roles, not names:** forms, protocols, manuals, emails and workflow matrices refer to role codes (sheet Roles, e.g. ATT_CHECKER, HEAD_SCO). Names appear only in the Setup Workbook or an appendix generated from it.
3. **Times as event codes:** daily routines are tied to bell events plus an offset (sheet Bell Schedules and the unit's Routine sheet), never to typed clock times.
4. **Targets as codes:** KPIs reference sheet Targets and Rules (e.g. RATE_ABSENCE, VERIFY_MATCH).
5. **All forms digital and printable:** every form is completed digitally and formatted to print cleanly (A4, NVS letterhead) so each unit keeps a printed file; nothing is filled in twice.
6. **Unit Workflow Matrix (00-FRM-04 template):** every unit produces one, saved in its 5 Reference folder; 06-REF-01 (building supervision) is the model. Columns: stage, time (event code), task EN/AR, JD item, review goal, school objective, Digital Space item, form code, where recorded, responsible role, checker role, KPI (target code), escalation; plus Daily Routine, Verification, KPIs, Forms and Documents sheets.

7. **Start of year stage (Principal, 11 Dec 2026):** every department or unit workflow has a "Start of year" stage for the tasks done when all staff return in August, including the start-of-year programme for all staff (Train to Sustain; source folder `NVS 2026-27\Ahlam\3. Progessional development program (Train to Sustain)`) and the unit's own start-of-year tasks.
8. **Full-workflow assignment letter (Principal, 11 Dec 2026):** every role in a workflow signs one assignment letter covering its whole workflow (all stages and tasks) and naming its designated area (building, grade, section or unit). Letters are generated each year from the Annual Setup Workbook, signed in August after start-of-year training, collected by the Executive Secretary, filed in the staff file and recorded in the unit's training and receipt record. Model: 06-REF-03.
9. **Yearly action plan in August (Principal, 11 Dec 2026):** every department prepares its yearly action plan in August, aligned to the school's specific objectives (01.1-REP-01) and the SIP, reviewed and approved through the six-stage action planning framework (Lead to Exceed 4.6.5) before the first day for students, then uploaded to NVS Digital Space.
Rules 7 to 9 are built into 00-FRM-04 v0.2 (required rows 6 to 8 of the Workflow Matrix) and 00-FRM-05 v0.2 (Read me, Roles, Annual Calendar, Attachments).

## Already in the system (5 Dec 2026)
00-MAN-01 User Guide; 00-REC-01 Register; 00-FRM-01/02 templates; 01.1-PLN-01 Strategic Plan; 01.1-PLN-02/03 SIP EN/AR; 01.1-REP-01 Performance Analysis 2026-27; 01.1-REF-01 Principal priorities; 01.2-PLN-01/02 Lead to Exceed action plans; 01.2-REC-01 Leadership profile; 01.2-FRM-01 Monthly SLT PD session form; 01.2-FRM-02 Leaders weekly feedback form; 01.2-REF-01..06 SLT and hierarchy charts; 01.3-PRO-01 Teachers Categories (manual 01.3-MAN-01 pending); 01.5-REP-01 Response to review report (rebuilt); 01.5-REP-02 Draft summary review report; 01.5-REF-01/02 BQA handbook EN/AR; 01.5-REF-03 sample BQA report; 01.7-FRM-01/02 letterheads; 01.7-REF-01..05 brand guidelines, uniform, badges, calendar 2026-27; 02.5-PRO-01 Evidence evaluation criteria; 02.5-MAN-01 Evidence records guide. 00-FRM-03 NVS Annual Setup Workbook 2026-27 v0.1 (registered 6 Dec 2026, 00 System Hub root). 06-REF-01 Building Supervision Full Workflow Matrix v1.0 APPROVED 6 Dec 2026 (registered in both Nvs 2026-27 New and NVS 2027-28, 06 Student Counselling Office\5 Reference; formerly 04.5-REF-15; not live yet; old copies in 04.5\5 Reference to be deleted by the Principal). 06-REF-02 Building Supervisor Document Pack v1.0 (both years, 06\5 Reference): index with links to every document supervisors use, wherever filed, plus training and receipt record; supervisor documents keep 04.5 codes until the final build, when they are rebuilt with 06 codes and the old versions go to 99 Archive (facilities and duty documents stay in 04.5). 00-FRM-05 Department Workflow Information Template v0.1 (draft, 10 Dec 2026; Templates in both years): filled in by each head of department before the department's workflow chat (sheets: Department, Roles and People, Documents and Systems, Daily and Weekly Routine, Annual Calendar, Targets, Checks and Escalation, Digital Space Evidence, Attachments, Completion). Draft awaiting approval: 00-FRM-04 Unit Workflow Matrix Template v0.1 (in NVS 2027-28 Templates only). Added 11 Dec 2026 (applying the Principal's adjustments): 06-REF-01 v1.1 (Start of year stage, daily camera monitoring); 06-REF-02 v1.1; 06-REF-03 Building Supervisor Full Workflow Assignment Letters 2026-27 v1.0 (one per supervisor, 06\5 Reference); 06-FRM-03 Building Readiness Checklist v1.0 (06\3 Forms, both years); 00-FRM-04 v0.2; 00-FRM-05 v0.2; 00-FRM-03 prerequisites extended (final bus rosters, start-of-year programme, action plans, camera access, readiness checklists, full-workflow letters). Adjustment notes: `claude/Building Supervision Workflow Adjustments.md`.
