# Request to IT: register the NVS Counselling App for Microsoft 365 sign-in

**From:** Principal's office (Student Counselling Office app)
**Purpose:** let staff sign in to the new Student Counselling Office app with their school Microsoft 365 accounts. The app uses Microsoft for sign-in only. It does not read mail, files, calendars or any other data, and it does not keep Microsoft access tokens.

## What to create in Microsoft Entra ID (school tenant)

1. **App registrations > New registration**
   - Name: `NVS Counselling App`
   - Supported account types: **Accounts in this organizational directory only (single tenant)**
   - Redirect URI, platform **Web**: `https://tudrgzthchkaeekevvbu.supabase.co/auth/v1/callback`
     (the app's sign-in service, Supabase; this one address works wherever the app is hosted)
2. **API permissions** (delegated, Microsoft Graph): `openid`, `profile`, `email`, `User.Read`. No other permissions. Admin consent for the organisation is recommended so staff are not asked individually.
3. **Certificates & secrets > New client secret**: description `NVS Counselling App`, expiry 12 or 24 months. Please note the expiry date: sign-in stops working when the secret expires, so it must be renewed before then.
4. Optional but recommended: **Enterprise applications > NVS Counselling App > Properties**: set "Assignment required" to Yes and assign only staff who use the app (supervisors, counsellors, office staff, teachers once per-period attendance starts). The app also keeps its own staff list, so anyone not on it is refused anyway.

## What to send back (securely, not by ordinary email)

| Value | Where to find it |
|---|---|
| Directory (tenant) ID | App registration > Overview |
| Application (client) ID | App registration > Overview |
| Client secret **value** | Shown once when the secret is created |

Alternatively, IT enters them directly in the app's Supabase project (Authentication > Sign In / Providers > Azure), with the Principal, so the secret never leaves IT. If they are sent, use a secure channel (for example a OneDrive file shared only with the Principal, deleted after use). They are stored only in Supabase, never in the code repository or the app's settings.

## Notes for IT

- Staff who leave: disabling their Microsoft account stops new sign-ins. The Head of the Student Counselling Office also closes their access in the app, which ends any open session at once.
- Where the app's pages will be hosted is still to be decided; this registration does not depend on it.
