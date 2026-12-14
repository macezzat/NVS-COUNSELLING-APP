/**
 * Development seed: role list, a current academic year, and INVENTED test staff for the
 * development sign-in. No real names or emails. Safe to re-run (upserts).
 * Real roles and the year come from the Annual Setup Workbook import (build step 3).
 */
import { config } from "dotenv";

// Development settings (DEV_LOGIN_PASSWORD) live in .env.development.local.
config({ path: [".env.development.local", ".env"], quiet: true });
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") throw new Error("The development seed must not run in production.");
const password = process.env.DEV_LOGIN_PASSWORD;
if (!password) throw new Error("Set DEV_LOGIN_PASSWORD in .env before seeding.");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

/** Role codes and names from sheet Roles (00-FRM-03), Classera wording replaced by the app; plus phase 1 roles. */
const ROLES: [code: string, en: string, ar: string][] = [
  ["PRINCIPAL", "Principal", "مدير المدرسة"],
  ["HEAD_SCO", "Head of Social Counselling Office", "رئيس مكتب الإرشاد الاجتماعي"],
  ["UNIT_OWNER_045", "Owner, unit 04.5 Operations and Safety", "مسؤول الوحدة 04.5"],
  ["HR_HEAD", "Head of HR", "رئيس الموارد البشرية"],
  ["EXEC_SEC", "Executive Secretary", "السكرتيرة التنفيذية"],
  ["SUBSTITUTIONS", "Substitutions and cover", "الاحتياط والتغطية"],
  ["COVER_1", "Cover staff 1", "موظف تغطية 1"],
  ["COVER_2", "Cover staff 2", "موظف تغطية 2"],
  ["COVER_3", "Cover staff 3", "موظف تغطية 3"],
  ["ATT_CHECKER", "Attendance checker", "مدقق الحضور"],
  ["CALL_SAMPLER", "Parent call sampler", "مدقق الاتصالات بالعينة"],
  ["BUS_COLLECTOR", "Bus roster collector", "مستلم كشوف الحافلات"],
  ["SAFETY_CHECKER", "Safety checker", "مدقق السلامة"],
  ["REGISTRATION", "Registration Office", "مكتب التسجيل"],
  ["CLASSERA_ADMIN", "App data administrator", "مسؤول بيانات التطبيق"],
  ["TIMETABLER", "Timetable coordinator", "منسق الجداول"],
  ["DUTY_COORD", "Duty coordinator", "منسق المناوبات"],
  ["BUILDING_SUPERVISOR", "Building supervisor", "مشرف المبنى"],
  ["SOCIAL_COUNSELLOR", "Social counsellor", "الأخصائي الاجتماعي"],
  ["TEACHER", "Teacher", "المعلم"],
  ["RECEPTION", "Reception", "الاستقبال"],
];

/** Invented test staff. Emails use the reserved .test domain so they can never be real. */
const TEST_STAFF: { email: string; name: string; nameAr: string; roles: [string, string | null][] }[] = [
  { email: "head.office@nvs-dev.test", name: "Test Head of Office", nameAr: "رئيس المكتب (تجريبي)", roles: [["HEAD_SCO", null]] },
  { email: "principal@nvs-dev.test", name: "Test Principal", nameAr: "المدير (تجريبي)", roles: [["PRINCIPAL", null]] },
  { email: "supervisor.b7@nvs-dev.test", name: "Test Supervisor B7", nameAr: "مشرف المبنى 7 (تجريبي)", roles: [["BUILDING_SUPERVISOR", "B7"]] },
  { email: "counsellor.b7@nvs-dev.test", name: "Test Counsellor B7", nameAr: "أخصائي المبنى 7 (تجريبي)", roles: [["SOCIAL_COUNSELLOR", "B7"]] },
  { email: "teacher@nvs-dev.test", name: "Test Teacher", nameAr: "معلم (تجريبي)", roles: [["TEACHER", null]] },
  { email: "app.admin@nvs-dev.test", name: "Test App Administrator", nameAr: "مسؤول التطبيق (تجريبي)", roles: [["CLASSERA_ADMIN", null]] },
  // Used only by the e2e test that closes and restores access.
  { email: "cover.b8@nvs-dev.test", name: "Test Cover B8", nameAr: "موظف تغطية 8 (تجريبي)", roles: [["COVER_1", "B8"]] },
];

async function main() {
  for (const [code, nameEn, nameAr] of ROLES) {
    await db.role.upsert({ where: { code }, update: { nameEn, nameAr }, create: { code, nameEn, nameAr } });
  }

  // Placeholder year with the 2026-27 key dates (sheet Year) until the workbook import exists.
  const year = await db.academicYear.upsert({
    where: { name: "2026-2027" },
    update: { isCurrent: true },
    create: {
      name: "2026-2027",
      staffReturn: new Date("2026-08-16"),
      firstDay: new Date("2026-08-30"),
      lastDay: new Date("2027-06-24"),
      isCurrent: true,
    },
  });

  const hash = await hashPassword(password!);
  for (const s of TEST_STAFF) {
    const user = await db.user.upsert({
      where: { email: s.email },
      update: { name: s.name, nameAr: s.nameAr, active: true },
      create: { id: randomUUID(), email: s.email, name: s.name, nameAr: s.nameAr, emailVerified: true },
    });
    const account = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" } });
    if (account) await db.account.update({ where: { id: account.id }, data: { password: hash } });
    else
      await db.account.create({
        data: { id: randomUUID(), userId: user.id, accountId: user.id, providerId: "credential", password: hash },
      });

    for (const [roleCode, buildingCode] of s.roles) {
      const exists = await db.roleAssignment.findFirst({
        where: { userId: user.id, roleCode, buildingCode, academicYearId: year.id, endsOn: null },
      });
      if (!exists)
        await db.roleAssignment.create({
          data: { userId: user.id, roleCode, buildingCode, academicYearId: year.id, startsOn: year.staffReturn },
        });
    }
  }
  console.log(`Seeded ${ROLES.length} roles, year ${year.name}, ${TEST_STAFF.length} test staff.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
