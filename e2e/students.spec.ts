import { expect, test, type Page } from "@playwright/test";
import { readStudentImport } from "../src/lib/students/parse";
import { TEST_ROUTES, testStudents } from "../src/lib/students/test-students";
import type { CheckContext, StudentRow } from "../src/lib/students/types";
import { buildStudentWorkbook } from "../src/lib/students/workbook";
import { byTestId, openMenu, signIn, USERS, visible } from "./helpers";

// Invented students only (src/lib/students/test-students.ts), development project only.
// Students stay in the development project between runs, so each run adds its own, with a
// run mark in their English names, and the checks look at this run's students only.
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CLASSES = ["1A", "5A", "6A"];
const mine = (s: StudentRow) => s.nameEn.endsWith(` ${RUN}`);
const emptyContext: CheckContext = { classes: new Map(), buildings: new Map(), existing: new Map(), knownNumbers: new Set() };

async function upload(page: Page, name: string, bytes: Uint8Array) {
  await page.goto("/en/admin/students");
  await visible(page.getByLabel("Workbook file (.xlsx, up to 5 MB)")).setInputFiles({ name, mimeType: XLSX, buffer: Buffer.from(bytes) });
  await visible(page.getByRole("button", { name: "Check the workbook" })).click();
  await expect(byTestId(page, "batch")).toContainText(name);
}

async function applyUpload(page: Page) {
  await visible(page.getByRole("button", { name: "Apply this upload" })).click();
  await expect(byTestId(page, "flash")).toHaveText("The upload has been applied.");
  await expect(byTestId(page, "batch-status")).toHaveText("Applied");
}

/** The current list, as downloaded by the Registration Office. */
async function currentList(page: Page) {
  const response = await page.request.get("/api/students/workbook?kind=current&lang=en");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe(XLSX);
  return readStudentImport(new Uint8Array(await response.body()), emptyContext).rows;
}

test.describe.configure({ mode: "serial" });

// One mark per run and screen size (desktop and phone runs each add their own students).
let RUN = "";
test.beforeAll(({}, info) => {
  RUN = `${Date.now().toString(36)}${info.project.name[0]}`;
});

test("Registration Office uploads new students, then changes a class and records a leaver", async ({ page }) => {
  await signIn(page, USERS.registration);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Student import" })).click();
  await expect(visible(page.getByRole("heading", { name: "Student import", level: 1 }))).toBeVisible();

  const blank = await page.request.get("/api/students/workbook?kind=blank&lang=en");
  expect(blank.status()).toBe(200);
  expect(blank.headers()["content-disposition"]).toContain("00-FRM-06");

  // A file with an ID number is refused.
  const withId = testStudents().map((s) => ({ ...s, nameEn: `${s.nameEn} ${RUN}` }));
  withId[0] = { ...withId[0], nameEn: `Test Pupil 123456789 ${RUN}` };
  await upload(page, "with-id.xlsx", buildStudentWorkbook({ yearName: "2026-2027", classes: CLASSES, routes: TEST_ROUTES, students: withId }));
  await expect(byTestId(page, "has-errors")).toBeVisible();
  await expect(byTestId(page, "issues")).toContainText("looks like an ID (CPR) number");
  await expect(visible(page.getByRole("button", { name: "Apply this upload" }))).toHaveCount(0);

  // This run's invented students, appended to whatever the app already holds.
  const before = await currentList(page);
  const added = testStudents().map((s) => ({ ...s, nameEn: `${s.nameEn} ${RUN}` }));
  await upload(
    page,
    "students-new.xlsx",
    buildStudentWorkbook({ yearName: "2026-2027", classes: CLASSES, routes: TEST_ROUTES, students: [...before.students, ...added] }),
  );
  await expect(byTestId(page, "batch-status")).toHaveText("Checked, not applied");
  await expect(byTestId(page, "diff-added")).toContainText("New students: 6");
  await applyUpload(page);
  await expect(byTestId(page, "summary")).toContainText("New students: 6");

  // Download the current list (numbers filled in), move Alpha to 5A, record Beta as a leaver.
  const list = await currentList(page);
  const ours = list.students.filter(mine);
  expect(ours).toHaveLength(6);
  expect(ours.every((s) => /^S\d{5,}$/.test(s.no ?? ""))).toBe(true);
  const changed = list.students.map((s) =>
    !mine(s) ? s : s.nameEn.startsWith("Test Pupil Alpha") ? { ...s, classCode: "5A" } : s.nameEn.startsWith("Test Pupil Beta") ? { ...s, status: "left" as const, leftOn: "2026-12-10" } : s,
  );
  await upload(page, "students-changed.xlsx", buildStudentWorkbook({ yearName: "2026-2027", classes: CLASSES, routes: list.routes, students: changed }));
  const diffChanged = byTestId(page, "diff-changed");
  await diffChanged.locator("summary").click();
  await expect(diffChanged).toContainText(`Test Pupil Alpha ${RUN}: class`);
  await byTestId(page, "diff-left").locator("summary").click();
  await expect(byTestId(page, "diff-left")).toContainText(`Test Pupil Beta ${RUN}`);
  await applyUpload(page);

  // Uploading the current list again changes nothing.
  await upload(page, "students-same.xlsx", buildStudentWorkbook({ yearName: "2026-2027", classes: CLASSES, routes: list.routes, students: (await currentList(page)).students }));
  await expect(byTestId(page, "no-changes")).toBeVisible();
});

test("a supervisor sees only their building's students, with guardians; others see what their role allows", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Students" })).click();
  await expect(visible(page.getByRole("heading", { name: "Students", level: 1 }))).toBeVisible();
  const table = byTestId(page, "students");
  await expect(table).toContainText(`Test Pupil Gamma ${RUN}`);
  await expect(table).not.toContainText(`Test Pupil Alpha ${RUN}`); // moved to 5A (Building 6)
  await expect(table).not.toContainText(`Test Pupil Delta ${RUN}`);
  await expect(table).toContainText(`Test Pupil Beta ${RUN}`); // left, still listed
  await expect(visible(table.getByRole("row").filter({ hasText: `Test Pupil Beta ${RUN}` }))).toContainText("Left 2026-12-10");

  await visible(table.getByRole("row").filter({ hasText: `Test Pupil Gamma ${RUN}` }).getByRole("link")).click();
  await expect(byTestId(page, "student-name")).toHaveText(`Test Pupil Gamma ${RUN}`);
  await expect(byTestId(page, "guardians")).toContainText("Test Parent Gamma");
  await expect(byTestId(page, "guardians")).toContainText("+973 3000 0004");
  await expect(visible(page.getByRole("link", { name: "Change this student" }))).toHaveCount(0);

  // The class list for the door, on A4.
  await page.goto("/en/students/print/class?class=1A");
  await expect(byTestId(page, "print-class")).toContainText(`Test Pupil Gamma ${RUN}`);
  await expect(byTestId(page, "print-class")).toContainText("طالب تجريبي جيم");

  // Arabic page.
  await page.goto("/ar/students?class=1A");
  await expect(visible(page.getByRole("heading", { name: "الطلبة", level: 1 }))).toBeVisible();
});

test("reception sees every building and the bus roster; staff without a student role see none", async ({ page }) => {
  await signIn(page, USERS.reception);
  await page.goto(`/en/students?q=${RUN}`);
  await expect(byTestId(page, "students")).toContainText(`Test Pupil Delta ${RUN}`);
  await page.goto("/en/students/print/bus?building=B6");
  await expect(byTestId(page, "route-R1")).toContainText(`Test Pupil Delta ${RUN}`);
  await expect(byTestId(page, "route-R2")).toContainText(`Test Pupil Epsilon ${RUN}`);
  await expect(byTestId(page, "print-bus")).toContainText("No ID numbers on this list.");

  await page.context().clearCookies();
  await signIn(page, USERS.substitutions); // the teacher test user may be covering a building today
  await openMenu(page);
  await expect(visible(page.getByRole("link", { name: "Students", exact: true }))).toHaveCount(0);
  await page.goto("/en/students");
  await expect(visible(page.getByText("Your role does not give access to this page."))).toBeVisible();
});

test("the Registration Office adds a new admission in the app", async ({ page }) => {
  await signIn(page, USERS.registration);
  await page.goto("/en/students/new");
  const form = byTestId(page, "student-form");
  await form.getByLabel("Name (English)").fill(`Test Pupil Admitted ${RUN}`);
  await form.getByLabel("Name (Arabic)").fill("طالب تجريبي مقبول");
  await form.getByLabel("Class").selectOption("6A");
  const g1 = byTestId(page, "guardian-1");
  await g1.getByLabel("Name").fill("Test Parent Admitted");
  await g1.getByLabel("Phone").fill("3000 0077");
  await g1.getByLabel("May collect the student").check();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(byTestId(page, "flash")).toHaveText("Saved.");
  await expect(byTestId(page, "student-name")).toHaveText(`Test Pupil Admitted ${RUN}`);
  await expect(byTestId(page, "guardians")).toContainText("+973 3000 0077");
});
