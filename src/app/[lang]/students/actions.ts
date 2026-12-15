"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requirePermission } from "@/lib/auth/session";
import { GUARDIAN_SLOTS } from "@/lib/students/layout";
import { STUDENT_NO } from "@/lib/students/parse";
import { looksLikeIdNumber, normalisePhone } from "@/lib/students/phone";
import { RELATIONS, type GuardianRow, type Relation } from "@/lib/students/types";
import { createClient } from "@/lib/supabase/server";

// app.save_student checks the permission, class, route and phones again and writes the audit log.
const KNOWN = [
  "not_authorised",
  "name_required",
  "class_unknown",
  "route_required",
  "route_unknown",
  "date_required",
  "phone_invalid",
  "guardian_incomplete",
  "not_found",
];

export async function saveStudent(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requirePermission(lang, "students.manage");
  const field = (n: string) => String(form.get(n) ?? "").trim().replace(/\s+/g, " ");
  const no = field("no").toUpperCase();
  const existing = STUDENT_NO.test(no) ? no : null;
  const back = existing ? `/${lang}/students/${existing}?edit=1` : `/${lang}/students/new`;
  const fail = (code: string): never => redirect(`${back}${back.includes("?") ? "&" : "?"}error=${KNOWN.includes(code) || code === "id_number" ? code : "invalid"}`);

  const texts = [...form.entries()].filter(([k]) => k !== "lang").map(([, v]) => String(v));
  if (texts.some((v) => looksLikeIdNumber(v) && !normalisePhone(v))) fail("id_number");

  const guardians: GuardianRow[] = [];
  for (let g = 1; g <= GUARDIAN_SLOTS; g++) {
    const name = field(`g${g}Name`);
    const phoneRaw = field(`g${g}Phone`);
    if (!name && !phoneRaw) continue;
    if (!name || !phoneRaw) fail("guardian_incomplete");
    const phone = normalisePhone(phoneRaw);
    if (!phone) fail("phone_invalid");
    const relation = (RELATIONS as readonly string[]).includes(field(`g${g}Relation`)) ? (field(`g${g}Relation`) as Relation) : "Other guardian";
    guardians.push({ name, relation, phone: phone!, mayCollect: form.get(`g${g}Collect`) === "on" });
  }
  const status = field("status") === "left" ? "left" : "enrolled";
  const leftOn = /^\d{4}-\d{2}-\d{2}$/.test(field("leftOn")) ? field("leftOn") : null;
  if (!field("nameEn") || !field("nameAr")) fail("name_required");
  if (status === "left" && !leftOn) fail("date_required");
  const bus = form.get("bus") === "on";
  if (bus && !field("routeCode")) fail("route_required");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_student", {
    p_student_no: existing,
    p_data: {
      nameEn: field("nameEn"),
      nameAr: field("nameAr"),
      classCode: field("classCode").toUpperCase(),
      bus,
      routeCode: field("routeCode") || null,
      status,
      leftOn: status === "left" ? leftOn : null,
      guardians: guardians.map((g) => ({ ...g })),
    },
  });
  if (error || !data) fail(error?.message ?? "invalid");
  redirect(`/${lang}/students/${data}?saved=1`);
}
