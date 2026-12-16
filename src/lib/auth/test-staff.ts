/** INVENTED test staff for the development Supabase project. Reserved .test domain: never real. */
export const TEST_STAFF: { email: string; name: string; nameAr: string; role: string; building: string | null }[] = [
  { email: "head.office@nvs-dev.test", name: "Test Head of Office", nameAr: "رئيس المكتب (تجريبي)", role: "HEAD_SCO", building: null },
  { email: "principal@nvs-dev.test", name: "Test Principal", nameAr: "المدير (تجريبي)", role: "PRINCIPAL", building: null },
  { email: "supervisor.b7@nvs-dev.test", name: "Test Supervisor B7", nameAr: "مشرف المبنى 7 (تجريبي)", role: "BUILDING_SUPERVISOR", building: "B7" },
  { email: "counsellor.b7@nvs-dev.test", name: "Test Counsellor B7", nameAr: "أخصائي المبنى 7 (تجريبي)", role: "SOCIAL_COUNSELLOR", building: "B7" },
  { email: "teacher@nvs-dev.test", name: "Test Teacher", nameAr: "معلم (تجريبي)", role: "TEACHER", building: null },
  { email: "teacher.two@nvs-dev.test", name: "Test Teacher Two", nameAr: "معلم ثانٍ (تجريبي)", role: "TEACHER", building: null },
  { email: "hod.math@nvs-dev.test", name: "Test Head of Mathematics", nameAr: "رئيس قسم الرياضيات (تجريبي)", role: "HOD", building: null },
  { email: "vice.principal@nvs-dev.test", name: "Test Vice Principal", nameAr: "نائب المدير (تجريبي)", role: "VICE_PRINCIPAL", building: null },
  { email: "hr.head@nvs-dev.test", name: "Test Head of HR", nameAr: "رئيس الموارد البشرية (تجريبي)", role: "HR_HEAD", building: null },
  { email: "app.admin@nvs-dev.test", name: "Test App Administrator", nameAr: "مسؤول التطبيق (تجريبي)", role: "CLASSERA_ADMIN", building: null },
  { email: "substitutions@nvs-dev.test", name: "Test Substitutions Officer", nameAr: "مسؤول الاحتياط (تجريبي)", role: "SUBSTITUTIONS", building: null },
  { email: "registration@nvs-dev.test", name: "Test Registration Officer", nameAr: "مسؤول التسجيل (تجريبي)", role: "REGISTRATION", building: null },
  { email: "reception@nvs-dev.test", name: "Test Receptionist", nameAr: "موظف الاستقبال (تجريبي)", role: "RECEPTION", building: null },
  { email: "checker@nvs-dev.test", name: "Test Attendance Checker", nameAr: "مدقق الحضور (تجريبي)", role: "ATT_CHECKER", building: null },
  { email: "bus.collector@nvs-dev.test", name: "Test Bus Collector", nameAr: "مستلم كشوف الحافلات (تجريبي)", role: "BUS_COLLECTOR", building: null },
  { email: "nurse@nvs-dev.test", name: "Test Nurse", nameAr: "ممرض المدرسة (تجريبي)", role: "NURSE", building: null },
  // Used only by the e2e test that closes and restores access.
  { email: "cover.b8@nvs-dev.test", name: "Test Cover B8", nameAr: "موظف تغطية 8 (تجريبي)", role: "COVER_1", building: "B8" },
];
