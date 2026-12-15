import type { Issue } from "@/lib/setup/types";

export type { Issue };

/** Relations offered in the import workbook (the English part is stored). */
export const RELATIONS = ["Father", "Mother", "Other relative", "Other guardian"] as const;
export type Relation = (typeof RELATIONS)[number];

export interface GuardianRow {
  name: string;
  relation: Relation;
  /** E.164, e.g. "+97336000001". */
  phone: string;
  /** May collect the student (early leave, dismissal). */
  mayCollect: boolean;
}

export type StudentStatus = "enrolled" | "left";

/** One student as in the Students sheet, or as held by the app for the year. */
export interface StudentRow {
  /** App-made student number (S00001); null for a new student in an upload. */
  no: string | null;
  nameEn: string;
  nameAr: string;
  classCode: string;
  bus: boolean;
  routeCode: string | null;
  status: StudentStatus;
  leftOn: string | null;
  /** Up to three, in the order of the sheet. */
  guardians: GuardianRow[];
  /** Row in the Students sheet (uploads only). */
  row?: number;
}

export interface BusRoute {
  code: string;
  nameEn: string;
  nameAr: string;
  notes: string | null;
}

export interface StudentImport {
  students: StudentRow[];
  routes: BusRoute[];
}

/** What the checks need to know about the app (passed in: the checks stay pure). */
export interface CheckContext {
  /** Classes of the year: code -> building code and the workbook's student count. */
  classes: Map<string, { buildingCode: string; students: number | null }>;
  /** Buildings of the year: code -> has bus students. */
  buildings: Map<string, { hasBus: boolean }>;
  /** Students the app already holds for the year, by number. */
  existing: Map<string, StudentRow>;
  /** Student numbers the app has given out (any year). */
  knownNumbers: Set<string>;
}

export interface StudentParseResult {
  /** Null when errors prevent applying. The rows are still returned for display. */
  data: StudentImport | null;
  rows: StudentImport;
  issues: Issue[];
}
