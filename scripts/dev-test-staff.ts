/**
 * DEVELOPMENT PROJECT ONLY. Prints SQL that adds the INVENTED test staff (email + password
 * sign-in with DEV_LOGIN_PASSWORD from .env.development.local) with their roles. The output
 * contains a password hash: apply it, never commit it.
 *   npx tsx scripts/dev-test-staff.ts > <scratch file>
 */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { config } from "dotenv";
import { TEST_STAFF } from "../src/lib/auth/test-staff";

config({ path: ".env.development.local", quiet: true });
const password = process.env.DEV_LOGIN_PASSWORD;
if (!password) throw new Error("Set DEV_LOGIN_PASSWORD in .env.development.local.");

const q = (v: string | null) => (v === null ? "null" : `'${v.replaceAll("'", "''")}'`);
const hash = bcrypt.hashSync(password, 10);
const out: string[] = ["begin;"];

for (const s of TEST_STAFF) {
  const id = randomUUID();
  out.push(
    `insert into public.staff (email, name_en, name_ar) values (${q(s.email)}, ${q(s.name)}, ${q(s.nameAr)})
  on conflict (email) do update set name_en = excluded.name_en, name_ar = excluded.name_ar, active = true;`,
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', ${q(id)}, 'authenticated', 'authenticated', ${q(s.email)}, ${q(hash)}, now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
where not exists (select 1 from auth.users where email = ${q(s.email)});`,
    `update auth.users set encrypted_password = ${q(hash)} where email = ${q(s.email)};`,
    `insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now()
from auth.users u where u.email = ${q(s.email)}
  and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');`,
    `update public.staff s set auth_user_id = u.id from auth.users u where u.email = s.email and s.email = ${q(s.email)};`,
    `insert into public.role_assignments (staff_id, role_code, building_code, academic_year_id, starts_on)
select s.id, ${q(s.role)}, ${q(s.building)}, y.id, y.staff_return
from public.staff s, public.academic_years y
where s.email = ${q(s.email)} and y.is_current
  and not exists (select 1 from public.role_assignments r where r.staff_id = s.id and r.role_code = ${q(s.role)} and r.ends_on is null);`,
  );
}
out.push("commit;");
console.log(out.join("\n"));
