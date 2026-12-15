import { text, toIsoDate } from "@/lib/setup/parse-workbook";
import { readWorkbook, WorkbookReadError, type CellValue, type Grid } from "@/lib/setup/xlsx";
import {
  englishKey,
  FIRST_DATA_ROW,
  GUARDIAN_SLOTS,
  HEADING_ROW,
  RELATION_VALUES,
  ROUTE_COLUMNS,
  SHEET,
  STUDENT_COLUMNS,
} from "./layout";
import { looksLikeIdNumber, normalisePhone } from "./phone";
import {
  RELATIONS,
  type BusRoute,
  type CheckContext,
  type GuardianRow,
  type Issue,
  type Relation,
  type StudentImport,
  type StudentParseResult,
  type StudentRow,
} from "./types";

/**
 * Reads 00-FRM-06 (Students and Bus routes sheets) and checks it against the year in the app.
 * Pure: the app's classes, buildings and students are passed in. Errors stop the import;
 * warnings are shown only. Message keys: students.issueText.<code>.
 */

export const STUDENT_NO = /^S\d{5,}$/;
export const ROUTE_CODE = /^[A-Z0-9][A-Z0-9-]{0,11}$/;
const MAX_NAME = 120;

type Push = (level: Issue["level"], sheet: string, code: string, params?: Issue["params"], row?: number) => void;

/** Column numbers by the English part of each heading on the heading row. */
function columns(grid: Grid, wanted: readonly { key: string; heading: string }[]) {
  const found = new Map<string, number>();
  const headings = grid[HEADING_ROW] ?? [];
  for (const col of wanted) {
    const key = englishKey(col.heading);
    const at = headings.findIndex((h) => englishKey(h) === key);
    if (at > 0) found.set(col.key, at);
  }
  return found;
}

function yesNo(v: CellValue | undefined): boolean | null | "invalid" {
  const k = englishKey(v);
  if (k === "") return null;
  if (["yes", "y", "نعم"].includes(k)) return true;
  if (["no", "n", "لا"].includes(k)) return false;
  return "invalid";
}

function relation(v: CellValue | undefined): Relation | null {
  const s = text(v);
  if (!s) return null;
  const hit = RELATION_VALUES.findIndex((r) => r.toLowerCase() === s.toLowerCase() || r.split(" / ").some((p) => p.toLowerCase() === s.toLowerCase()));
  return hit < 0 ? null : RELATIONS[hit];
}

/** "First Last" with single spaces, for comparing names. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

function readRoutes(grid: Grid | undefined, push: Push): BusRoute[] {
  const routes: BusRoute[] = [];
  if (!grid) return routes;
  const col = columns(grid, ROUTE_COLUMNS);
  for (const c of ROUTE_COLUMNS.slice(0, 3)) if (!col.has(c.key)) push("error", SHEET.routes, "missing_column", { column: c.heading });
  if (col.size < 3) return routes;
  const seen = new Set<string>();
  for (let r = FIRST_DATA_ROW; r < grid.length; r++) {
    const row = grid[r];
    if (!row || row.every((v) => text(v) === null)) continue;
    const code = text(row[col.get("code")!])?.toUpperCase() ?? null;
    const nameEn = text(row[col.get("nameEn")!]);
    const nameAr = text(row[col.get("nameAr")!]);
    if (!code || !ROUTE_CODE.test(code)) {
      push("error", SHEET.routes, "route_code_invalid", { value: code ?? "" }, r);
      continue;
    }
    if (seen.has(code)) push("error", SHEET.routes, "route_duplicate", { route: code }, r);
    seen.add(code);
    if (!nameEn || !nameAr) push("error", SHEET.routes, "route_name_missing", { route: code }, r);
    routes.push({ code, nameEn: nameEn ?? "", nameAr: nameAr ?? "", notes: text(row[col.get("notes") ?? -1]) });
  }
  return routes;
}

function readStudents(grid: Grid | undefined, push: Push): StudentRow[] {
  const students: StudentRow[] = [];
  if (!grid) {
    push("error", "", "missing_sheet", { sheet: SHEET.students });
    return students;
  }
  const col = columns(grid, STUDENT_COLUMNS);
  const required = ["no", "nameEn", "nameAr", "class", "bus", "route", "status", "leftOn", "g1Name", "g1Relation", "g1Phone", "g1Collect"];
  for (const c of STUDENT_COLUMNS) {
    if (required.includes(c.key) && !col.has(c.key)) push("error", SHEET.students, "missing_column", { column: c.heading });
  }
  if (required.some((k) => !col.has(k))) return students;
  const get = (row: CellValue[], key: string) => (col.has(key) ? row[col.get(key)!] : undefined);

  for (let r = FIRST_DATA_ROW; r < grid.length; r++) {
    const row = grid[r];
    if (!row || row.every((v) => text(v) === null)) continue;
    const err = (code: string, params?: Issue["params"]) => push("error", SHEET.students, code, params, r);

    const no = text(get(row, "no"))?.toUpperCase() ?? null;
    if (no !== null && !STUDENT_NO.test(no)) err("number_invalid", { value: no });
    const nameEn = text(get(row, "nameEn"))?.replace(/\s+/g, " ") ?? "";
    const nameAr = text(get(row, "nameAr"))?.replace(/\s+/g, " ") ?? "";
    if (!nameEn) err("name_en_missing");
    if (!nameAr) err("name_ar_missing");
    if (nameEn.length > MAX_NAME || nameAr.length > MAX_NAME) err("name_too_long");
    const classCode = text(get(row, "class"))?.toUpperCase() ?? "";
    if (!classCode) err("class_missing");

    const busValue = yesNo(get(row, "bus"));
    if (busValue === "invalid") err("yes_no_invalid", { column: "Bus student" });
    const bus = busValue === true;
    const routeCode = text(get(row, "route"))?.toUpperCase() ?? null;
    if (bus && !routeCode) err("bus_without_route");

    const statusKey = englishKey(get(row, "status"));
    let status: StudentRow["status"] = "enrolled";
    if (statusKey === "left" || statusKey === "غادر") status = "left";
    else if (!["", "enrolled", "مسجل"].includes(statusKey)) err("status_invalid", { value: String(get(row, "status")) });
    const leftRaw = get(row, "leftOn");
    const leftOn = toIsoDate(leftRaw);
    if (text(leftRaw) !== null && leftOn === null) err("date_invalid", { value: String(leftRaw) });
    if (status === "left" && !leftOn) err("left_without_date");

    const guardians: GuardianRow[] = [];
    for (let g = 1; g <= GUARDIAN_SLOTS; g++) {
      const name = text(get(row, `g${g}Name`))?.replace(/\s+/g, " ") ?? null;
      const relRaw = get(row, `g${g}Relation`);
      const phoneRaw = text(get(row, `g${g}Phone`));
      const collectRaw = get(row, `g${g}Collect`);
      if (!name && text(relRaw) === null && !phoneRaw && text(collectRaw) === null) continue;
      if (!name) {
        err("guardian_name_missing", { guardian: g });
        continue;
      }
      const rel = relation(relRaw);
      if (!rel) err("relation_invalid", { guardian: g, value: String(relRaw ?? "") });
      const phone = phoneRaw ? normalisePhone(phoneRaw) : null;
      if (!phoneRaw) err("phone_missing", { guardian: g });
      else if (!phone) err("phone_invalid", { guardian: g, value: phoneRaw });
      const collect = yesNo(collectRaw);
      if (collect === "invalid") err("yes_no_invalid", { column: `Guardian ${g} may collect` });
      guardians.push({ name, relation: rel ?? "Other guardian", phone: phone ?? "", mayCollect: collect === true });
    }

    students.push({ no, nameEn, nameAr, classCode, bus, routeCode, status, leftOn: status === "left" ? leftOn : null, guardians, row: r });
  }
  return students;
}

/** Errors and warnings that need the app's data (classes, buildings, students already held). */
export function checkAgainstApp(data: StudentImport, ctx: CheckContext): Issue[] {
  const issues: Issue[] = [];
  const push: Push = (level, sheet, code, params, row) => issues.push({ level, sheet, code, params, row });
  const routes = new Set(data.routes.map((r) => r.code));
  const numbers = new Map<string, number>();
  const nameInClass = new Map<string, number>();
  const used = new Set<string>();
  const perClass = new Map<string, number>();

  for (const s of data.students) {
    const S = SHEET.students;
    if (s.no) {
      if (numbers.has(s.no)) push("error", S, "number_duplicate", { no: s.no, other: numbers.get(s.no)! }, s.row);
      else numbers.set(s.no, s.row ?? 0);
      if (!ctx.knownNumbers.has(s.no)) push("error", S, "number_unknown", { no: s.no }, s.row);
    }
    const klass = ctx.classes.get(s.classCode);
    if (s.classCode && !klass) push("error", S, "class_unknown", { class: s.classCode }, s.row);
    if (s.routeCode && !routes.has(s.routeCode)) push("error", S, "route_unknown", { route: s.routeCode }, s.row);
    if (s.routeCode) used.add(s.routeCode);
    if (s.status === "left") continue;

    perClass.set(s.classCode, (perClass.get(s.classCode) ?? 0) + 1);
    if (s.bus && klass && ctx.buildings.get(klass.buildingCode)?.hasBus === false) {
      push("warning", S, "bus_in_no_bus_building", { class: s.classCode, building: klass.buildingCode }, s.row);
    }
    if (s.guardians.length > 0 && !s.guardians.some((g) => g.mayCollect)) push("warning", S, "no_guardian_may_collect", {}, s.row);
    if (s.guardians.length === 0) push("warning", S, "no_guardian", {}, s.row);

    const key = `${s.classCode}|${nameKey(s.nameEn)}`;
    if (nameInClass.has(key)) push("warning", S, "possible_duplicate", { name: s.nameEn, other: nameInClass.get(key)! }, s.row);
    else nameInClass.set(key, s.row ?? 0);
    if (!s.no) {
      const twin = [...ctx.existing.values()].find((e) => e.classCode === s.classCode && nameKey(e.nameEn) === nameKey(s.nameEn));
      if (twin) push("warning", S, "already_in_app", { name: s.nameEn, no: twin.no ?? "" }, s.row);
    }
  }

  for (const r of data.routes) if (!used.has(r.code)) push("warning", SHEET.routes, "route_unused", { route: r.code });
  for (const [code, c] of [...ctx.classes].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) {
    const n = perClass.get(code) ?? 0;
    if (c.students !== null && n !== c.students) push("warning", SHEET.students, "class_count_differs", { class: code, file: n, setup: c.students });
  }
  const inFile = new Set(data.students.map((s) => s.no).filter(Boolean));
  for (const e of ctx.existing.values()) {
    if (e.status === "enrolled" && e.no && !inFile.has(e.no)) {
      push("warning", SHEET.students, "missing_from_file", { no: e.no, name: e.nameEn });
    }
  }
  return issues;
}

/** Reads the workbook bytes and runs every check. */
export function readStudentImport(bytes: Uint8Array, ctx: CheckContext): StudentParseResult {
  const issues: Issue[] = [];
  const push: Push = (level, sheet, code, params, row) => issues.push({ level, sheet, code, params, row });
  const empty: StudentImport = { students: [], routes: [] };
  let book;
  try {
    book = readWorkbook(bytes);
  } catch (e) {
    if (e instanceof WorkbookReadError) return { data: null, rows: empty, issues: [{ level: "error", sheet: "", code: "not_a_workbook" }] };
    throw e;
  }

  // The "no ID numbers" rule: any cell, any sheet we read.
  for (const name of [SHEET.students, SHEET.routes]) {
    const grid = book.get(name);
    grid?.forEach((row, r) => {
      if (r < FIRST_DATA_ROW || !row) return;
      if (row.some((v) => looksLikeIdNumber(v))) push("error", name, "id_number", {}, r);
    });
  }

  const rows: StudentImport = { routes: readRoutes(book.get(SHEET.routes), push), students: readStudents(book.get(SHEET.students), push) };
  if (rows.students.length === 0 && !issues.some((i) => i.level === "error")) push("error", SHEET.students, "no_students");
  issues.push(...checkAgainstApp(rows, ctx));
  const hasErrors = issues.some((i) => i.level === "error");
  return { data: hasErrors ? null : rows, rows, issues };
}
