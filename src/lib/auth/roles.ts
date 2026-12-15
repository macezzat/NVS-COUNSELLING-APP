import type { RoleCode } from "./permissions";

/**
 * Role names, English and Arabic. Codes and names from sheet Roles (00-FRM-03), with the
 * Classera wording replaced by the app; plus the phase 1 roles. The Arabic names of
 * BUILDING_SUPERVISOR, SOCIAL_COUNSELLOR, TEACHER, RECEPTION, CLASSERA_ADMIN, NURSE and CLINIC_HEAD await the
 * Principal's check. Written to the database by supabase/reference/roles.sql (npm run gen:reference).
 */
export const ROLE_NAMES: Record<RoleCode, { en: string; ar: string }> = {
  PRINCIPAL: { en: "Principal", ar: "مدير المدرسة" },
  HEAD_SCO: { en: "Head of Social Counselling Office", ar: "رئيس مكتب الإرشاد الاجتماعي" },
  UNIT_OWNER_045: { en: "Owner, unit 04.5 Operations and Safety", ar: "مسؤول الوحدة 04.5" },
  HR_HEAD: { en: "Head of HR", ar: "رئيس الموارد البشرية" },
  EXEC_SEC: { en: "Executive Secretary", ar: "السكرتيرة التنفيذية" },
  SUBSTITUTIONS: { en: "Substitutions and cover", ar: "الاحتياط والتغطية" },
  COVER_1: { en: "Cover staff 1", ar: "موظف تغطية 1" },
  COVER_2: { en: "Cover staff 2", ar: "موظف تغطية 2" },
  COVER_3: { en: "Cover staff 3", ar: "موظف تغطية 3" },
  ATT_CHECKER: { en: "Attendance checker", ar: "مدقق الحضور" },
  CALL_SAMPLER: { en: "Parent call sampler", ar: "مدقق الاتصالات بالعينة" },
  BUS_COLLECTOR: { en: "Bus roster collector", ar: "مستلم كشوف الحافلات" },
  SAFETY_CHECKER: { en: "Safety checker", ar: "مدقق السلامة" },
  REGISTRATION: { en: "Registration Office", ar: "مكتب التسجيل" },
  CLASSERA_ADMIN: { en: "App data administrator", ar: "مسؤول بيانات التطبيق" },
  TIMETABLER: { en: "Timetable coordinator", ar: "منسق الجداول" },
  DUTY_COORD: { en: "Duty coordinator", ar: "منسق المناوبات" },
  BUILDING_SUPERVISOR: { en: "Building supervisor", ar: "مشرف المبنى" },
  SOCIAL_COUNSELLOR: { en: "Social counsellor", ar: "الأخصائي الاجتماعي" },
  TEACHER: { en: "Teacher", ar: "المعلم" },
  RECEPTION: { en: "Reception", ar: "الاستقبال" },
  NURSE: { en: "School nurse", ar: "ممرض المدرسة" },
  HOD: { en: "Head of department", ar: "رئيس القسم" },
  VICE_PRINCIPAL: { en: "Vice Principal", ar: "نائب المدير" },
  CLINIC_HEAD: { en: "Head of the clinic", ar: "رئيس العيادة المدرسية" },
};
