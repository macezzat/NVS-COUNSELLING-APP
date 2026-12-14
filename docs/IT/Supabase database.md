# Supabase: database, sign-in and access rules

The app keeps its data, its sign-in and its access rules in Supabase (decision of 14 Dec 2026, `docs/DECISIONS.md`). The web pages themselves (Next.js) run on a separate host, still to be chosen.

## Projects

| Project | Ref | Use | Sign-in | Data |
|---|---|---|---|---|
| NVS Counselling App | `tudrgzthchkaeekevvbu` | pilot, later live | Microsoft only (school tenant) | invented only, until approval |
| NVS Counselling App (dev) | `feiluzerqzibazjuoocu` | development and automated tests | email and password for the invented test staff | invented only, always |

Both are in region ap-south-1 (Mumbai, India), on the free plan.

## What the app needs

Only two public values per project: the project address (`https://<ref>.supabase.co`) and its **publishable** key. No database password, service key or certificate is used by the app. Settings files: see `.env.example`.

Public values are safe because every table has Row Level Security: without signing in, nothing can be read or changed; signed-in people see and change only what their roles allow. The automated access-rule tests (`npm run test:rls`) check this on the development project.

## How the database is changed

- All tables, rules and triggers are SQL files in `supabase/migrations/` (in the code repository, the only source).
- `supabase/reference/roles.sql` holds the roles and the permission table. It is generated from the app's rules (`npm run gen:reference`); a unit test fails if the two differ.
- Each change is applied to the development project first, tested, then applied to the pilot.
- Every new table must enable Row Level Security and get explicit access rules.

## Security built into the database

- **Staff-list gate:** a sign-in account is created only for an active person on the app's staff list. Anyone else is refused ("not on the staff list").
- **Closing access** (Staff and roles screen) ends the person's open sessions at once and hides all data from them. Nobody can close their own access.
- **Audit log:** every change to the staff list and role assignments, and every sign-in and sign-out, is recorded automatically. Only the Principal and the Head of Office can read it.
- The Supabase security check (Advisors) showed no warnings on the pilot project on 14 Dec 2026.

## Still to do

1. **Microsoft sign-in (IT):** register the app (see `Microsoft sign-in registration.md`), then enter the Directory (tenant) ID, client ID and secret in the pilot project: Authentication > Sign In / Providers > Azure. Use the tenant URL `https://login.microsoftonline.com/<tenant ID>` so only school accounts work. Then set the app setting `NEXT_PUBLIC_MICROSOFT_SIGN_IN="true"`.
2. **Pilot project settings (Principal, in the Supabase dashboard):** switch off the Email provider (Microsoft only); under URL Configuration set the Site URL to the app's address and add `http://localhost:3000/api/auth/callback` (testing) and later `https://<app address>/api/auth/callback`.
3. **First staff member on the pilot:** the staff list is empty, so nobody can sign in yet. The Principal is added as the first Head of Office; after that, staff are added from the Staff and roles screen.
4. **Before any real data (PDPL, Law No. 30 of 2018):** approve the data location (Mumbai) and backups. The Pro plan (about 25 USD a month) adds daily backups, stops the project pausing after a week without use, and allows a 12-hour limit on sessions (on the free plan, sessions last until sign-out).
5. Rename the pilot project in the dashboard to "NVS Counselling App" (Settings > General).
