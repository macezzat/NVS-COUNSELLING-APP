/**
 * Reads the task list from the workflow matrix 06-REF-01 (sheet "Workflow Matrix"), the source of
 * truth for every task. `npm run gen:tasks` writes src/lib/control/matrix-tasks.ts from it; a unit
 * test checks the two still agree.
 */
import { readWorkbook, type CellValue, type WorkbookData } from "@/lib/setup/xlsx";

export const MATRIX_FILE = "docs/spec/workflow/06-REF-01 Building Supervision Full Workflow Matrix v1.2.xlsx";

export type Stage = "Start of year" | "Daily" | "Weekly" | "Monthly" | "Termly" | "Annual";
export interface MatrixTask {
  no: number;
  stage: Stage;
  /** Evaluation domains A-H, "PD", "All" or "n/a", as written. */
  domains: string[];
  titleEn: string;
  titleAr: string;
}

const str = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).trim());

export function readMatrixTasks(data: WorkbookData): MatrixTask[] {
  const grid = data.get("Workflow Matrix");
  if (!grid) throw new Error('Sheet "Workflow Matrix" is missing.');
  const header = grid.findIndex((r) => r && str(r[1]) === "No." && str(r[4]) === "Task");
  if (header < 0) throw new Error("Matrix headings not found.");
  const tasks: MatrixTask[] = [];
  for (const row of grid.slice(header + 1)) {
    if (!row) continue;
    const no = Number(str(row[1]));
    if (!Number.isInteger(no) || no <= 0) continue;
    tasks.push({
      no,
      stage: str(row[2]) as Stage,
      domains: str(row[7]).split(",").map((d) => d.trim()).filter(Boolean),
      titleEn: str(row[4]),
      titleAr: str(row[5]),
    });
  }
  return tasks;
}

export const readMatrixFile = (bytes: Uint8Array) => readMatrixTasks(readWorkbook(bytes));
