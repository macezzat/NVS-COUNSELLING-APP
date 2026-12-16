import { GUARDIAN_SLOTS } from "@/lib/students/layout";
import { RELATIONS, type BusRoute, type StudentRow } from "@/lib/students/types";
import { SignNote } from "@/components/signature/Signed";

type Strings = {
  nameEn: string;
  nameAr: string;
  class: string;
  bus: string;
  route: string;
  busRouteNone: string;
  status: string;
  enrolled: string;
  left: string;
  leftOn: string;
  guardians: string;
  guardian: string;
  guardianName: string;
  relation: string;
  phone: string;
  mayCollect: string;
  relations: Record<string, string>;
  save: string;
};

const field = "rounded-lg border border-nvs-line bg-white px-3 py-2 text-sm";
const label = "flex flex-col gap-1 text-sm";

/** New admission or change of a student (no client script: a plain form posted to the server action). */
export function StudentForm({
  action,
  lang,
  s,
  student,
  classes,
  routes,
}: {
  action: (form: FormData) => Promise<void>;
  lang: string;
  s: Strings;
  student: StudentRow | null;
  classes: string[];
  routes: BusRoute[];
}) {
  return (
    <form action={action} className="space-y-5" data-testid="student-form">
      <input type="hidden" name="lang" value={lang} />
      {student?.no && <input type="hidden" name="no" value={student.no} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          {s.nameEn}
          <input name="nameEn" required maxLength={120} defaultValue={student?.nameEn} className={field} dir="ltr" />
        </label>
        <label className={label}>
          {s.nameAr}
          <input name="nameAr" required maxLength={120} defaultValue={student?.nameAr} className={field} dir="rtl" />
        </label>
        <label className={label}>
          {s.class}
          <select name="classCode" required defaultValue={student?.classCode ?? ""} className={field}>
            <option value="" disabled>
              -
            </option>
            {classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" name="bus" defaultChecked={student?.bus} />
            {s.bus}
          </label>
          <label className={label}>
            {s.route}
            <select name="routeCode" defaultValue={student?.routeCode ?? ""} className={field}>
              <option value="">{s.busRouteNone}</option>
              {routes.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} {r.nameEn}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={label}>
          {s.status}
          <select name="status" defaultValue={student?.status ?? "enrolled"} className={field}>
            <option value="enrolled">{s.enrolled}</option>
            <option value="left">{s.left}</option>
          </select>
        </label>
        <label className={label}>
          {s.leftOn}
          <input type="date" name="leftOn" defaultValue={student?.leftOn ?? ""} className={field} />
        </label>
      </div>

      <fieldset className="space-y-4">
        <legend className="font-medium">{s.guardians}</legend>
        {Array.from({ length: GUARDIAN_SLOTS }, (_, i) => {
          const g = student?.guardians[i];
          const n = i + 1;
          return (
            <div key={n} className="grid gap-3 rounded-lg border border-nvs-line p-3 sm:grid-cols-4" data-testid={`guardian-${n}`}>
              <p className="text-sm font-medium sm:col-span-4">{s.guardian.replace("{n}", String(n))}</p>
              <label className={label}>
                {s.guardianName}
                <input name={`g${n}Name`} maxLength={120} defaultValue={g?.name} className={field} />
              </label>
              <label className={label}>
                {s.relation}
                <select name={`g${n}Relation`} defaultValue={g?.relation ?? "Father"} className={field}>
                  {RELATIONS.map((r) => (
                    <option key={r} value={r}>
                      {s.relations[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                {s.phone}
                <input name={`g${n}Phone`} inputMode="tel" defaultValue={g?.phone} className={field} dir="ltr" />
              </label>
              <label className="flex items-center gap-2 py-2 text-sm">
                <input type="checkbox" name={`g${n}Collect`} defaultChecked={g?.mayCollect} />
                {s.mayCollect}
              </label>
            </div>
          );
        })}
      </fieldset>
      <button type="submit" className="rounded-full bg-nvs-blue px-5 py-2 text-white">
        {s.save}
      </button>
      <SignNote />
    </form>
  );
}
