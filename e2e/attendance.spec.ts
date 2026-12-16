import { expect, test, type Page } from "@playwright/test";
import { byTestId, importTodaySetup, openMenu, signIn, today, USERS, visible } from "./helpers";

// Invented pupils and an invented "medical note" only, development project only. The register of
// the day stays between runs, so each run admits its own pupils and checks those. The register
// opens at 7:30 Bahrain time, so these tests cannot run on a school morning before then.
const clock = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", timeStyle: "short" }).format(new Date());
const NOTE = Buffer.from("%PDF-1.4\n% Invented medical note (test file)\n%%EOF\n");

test.describe.configure({ mode: "serial" });

let RUN = "";
const no: Record<string, string> = {};

async function admit(page: Page, name: string, classCode: string, bus: boolean) {
  await page.goto("/en/students/new");
  const form = byTestId(page, "student-form");
  await form.getByLabel("Name (English)").fill(`Att ${name} ${RUN}`);
  await form.getByLabel("Name (Arabic)").fill("طالب تجريبي للحضور");
  await form.getByLabel("Class").selectOption(classCode);
  if (bus) {
    await form.getByLabel("Bus student").check();
    await form.getByLabel("Bus route").selectOption("R1");
  }
  const g1 = byTestId(page, "guardian-1");
  await g1.getByLabel("Name").fill(`Test Parent ${name}`);
  await g1.getByLabel("Phone").fill("3000 0088");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(byTestId(page, "student-name")).toHaveText(`Att ${name} ${RUN}`);
  no[name] = new URL(page.url()).pathname.split("/").at(-1)!;
}

const row = (page: Page, name: string) => byTestId(page, `mark-${no[name]}`);
const mark = (page: Page, name: string, status: string) => row(page, name).getByText(status, { exact: true }).click();
const save = (page: Page) => visible(page.getByRole("button", { name: "Save", exact: true })).click();

test.beforeAll(({}, info) => {
  test.skip(clock() < "07:31", "The register opens at 7:30 Bahrain time.");
  RUN = `${Date.now().toString(36)}${info.project.name[0]}`;
});

test("the day is set up with this run's pupils", async ({ page }) => {
  await signIn(page, USERS.head);
  await importTodaySetup(page);
  await page.context().clearCookies();
  await signIn(page, USERS.registration);
  await admit(page, "Absent", "1A", false);
  await admit(page, "Excused", "1A", false);
  await admit(page, "Late", "1A", false);
  await admit(page, "Bus", "5A", true);
});

test("the supervisor marks absences, uploads a document and completes the class", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Attendance", exact: true })).click();
  await expect(visible(page.getByRole("heading", { name: "Attendance", level: 1 }))).toBeVisible();
  await expect(byTestId(page, "bus-none")).toBeVisible(); // Building 7 has no bus students
  await byTestId(page, "class-1A").getByRole("link", { name: "Open register" }).click();
  await expect(visible(page.getByRole("heading", { name: "Class register 1A" }))).toBeVisible();

  // An excused absence needs its reason.
  await mark(page, "Absent", "Absent");
  await mark(page, "Excused", "Absent, excused");
  await save(page);
  await expect(byTestId(page, "form-error")).toContainText("Write the reason for each excused absence");

  await mark(page, "Absent", "Absent");
  await mark(page, "Excused", "Absent, excused");
  await row(page, "Excused").getByLabel("Reason for the excused absence").fill("Invented fever");
  await save(page);
  await expect(byTestId(page, "flash")).toHaveText("Saved.");
  await expect(row(page, "Absent").getByRole("radio", { name: "Absent", exact: true })).toBeChecked();

  // The document: only a real PDF or picture is accepted.
  const doc = byTestId(page, `doc-${no.Excused}`);
  await expect(doc.getByTestId("doc-state")).toHaveText("Document to follow");
  await doc.getByLabel("Photo or PDF").setInputFiles({ name: "note.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>not a pdf</html>") });
  await doc.getByRole("button", { name: "Upload" }).click();
  await expect(byTestId(page, "form-error")).toContainText("Use a PDF, JPG or PNG file.");
  await byTestId(page, `doc-${no.Excused}`).getByLabel("Photo or PDF").setInputFiles({ name: "invented-note.pdf", mimeType: "application/pdf", buffer: NOTE });
  await byTestId(page, `doc-${no.Excused}`).getByRole("button", { name: "Upload" }).click();
  await expect(byTestId(page, "flash")).toHaveText("The document has been uploaded.");
  await expect(byTestId(page, `doc-${no.Excused}`).getByTestId("doc-state")).toHaveText("Document attached");

  // After 8:00 a change needs a reason, and it is shown.
  if (clock() > "08:00") {
    await mark(page, "Absent", "Absent, excused");
    await row(page, "Absent").getByLabel("Reason for the excused absence").fill("Invented appointment");
    await save(page);
    await expect(byTestId(page, "form-error")).toContainText("Write the reason for the change");
    await mark(page, "Absent", "Present");
    await visible(page.getByLabel("Reason for the change")).fill("Found in the library");
    await save(page);
    await expect(row(page, "Absent")).toContainText("Changed: Found in the library");
    await mark(page, "Absent", "Absent");
    await visible(page.getByLabel("Reason for the change")).fill("Marked the wrong pupil");
    await save(page);
    await expect(row(page, "Absent")).toContainText("Changed: Marked the wrong pupil");
  }

  const complete = visible(page.getByRole("button", { name: "Register complete" }));
  if (await complete.count()) {
    await complete.click();
    await expect(byTestId(page, "flash")).toHaveText("The register is complete.");
  }
  await expect(byTestId(page, "register-state")).toContainText("Complete at");

  // Task 22 of the building is closed by the register, not by a Confirm button.
  await page.goto("/en/today?building=B7");
  const task = byTestId(page, "task-22");
  // Missed when the first run of the day is after 3:30 pm: a register completed later than that stays missed.
  await expect(task.getByTestId("state")).toHaveText(/^(Done on time|Done late|Missed)$/);
  await expect(task.getByRole("link", { name: "Open register" })).toBeVisible();
  await expect(task.getByRole("button", { name: "Confirm" })).toHaveCount(0);

  // Another building's register is not available.
  await page.goto("/en/attendance/5A");
  await expect(byTestId(page, "not-found")).toBeVisible();

  await page.goto(`/en/attendance/print/register?class=1A&date=${today}`);
  await expect(byTestId(page, "signed-foot").getByTestId("signature")).toHaveCount(1);
  await expect(byTestId(page, "print-register")).toContainText("Invented fever");
  await expect(byTestId(page, "print-register")).toContainText("غائب بعذر");
});

test("gate duty records a late arrival with its slip; the register shows Late", async ({ page }) => {
  await signIn(page, USERS.counsellor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Late arrivals" })).click();
  await expect(byTestId(page, "on-duty")).toBeVisible();
  // Gate duty finds students of every building.
  await visible(page.getByRole("searchbox")).fill(`Att Bus ${RUN}`);
  await visible(page.getByRole("button", { name: "Find" })).click();
  await expect(byTestId(page, "results")).toContainText(`Att Bus ${RUN}`);

  await page.goto(`/en/late?q=${encodeURIComponent(`Att Late ${RUN}`)}`);
  await byTestId(page, "results").getByRole("link", { name: "Choose" }).click();
  await expect(byTestId(page, "chosen")).toContainText(`Att Late ${RUN}`);
  const fillForm = async (time: string) => {
    await visible(page.getByLabel("Arrival time")).fill(time);
    await visible(page.locator("select[name=reason]")).selectOption({ label: "Traffic" });
    await visible(page.getByLabel("Who brought the student")).selectOption({ label: "Test Parent Late (Father)" });
    await visible(page.getByLabel("A parent was informed")).check();
    await visible(page.getByRole("button", { name: "Record late arrival" })).click();
  };
  await fillForm("07:10");
  await expect(byTestId(page, "form-error")).toContainText("not after the start of assembly");
  await fillForm("07:20");
  await expect(byTestId(page, "flash")).toHaveText("The late arrival has been recorded.");
  await visible(page.getByRole("link", { name: "Print the late slip" })).first().click();
  const slip = byTestId(page, "print-slip");
  await expect(slip).toContainText(`Att Late ${RUN}`);
  await expect(slip).toContainText("07:20");
  await expect(slip).toContainText("ازدحام مروري");

  await page.goto("/en/attendance/1A");
  await expect(row(page, "Late").getByTestId("status")).toContainText("Late");
  await expect(row(page, "Late")).toContainText("07:20");

  // Recorded by mistake: cancelled with a reason.
  await page.goto("/en/late");
  const entry = byTestId(page, `late-${no.Late}`);
  await entry.locator("summary").click();
  await entry.getByLabel("Reason for cancelling").fill("Wrong pupil");
  await entry.getByRole("button", { name: "Cancel" }).click();
  await expect(byTestId(page, "flash")).toContainText("The late arrival was cancelled.");
  await expect(byTestId(page, `late-${no.Late}`)).toHaveCount(0);
});

test("bus students first: the building completes the check and the collector confirms it", async ({ page }) => {
  await signIn(page, USERS.head); // attendance.take for every building
  await page.goto("/en/attendance?building=B6");
  const complete = visible(page.getByRole("button", { name: "Bus check complete" }));
  if (await complete.count()) {
    await byTestId(page, `bus-${no.Bus}`).getByText("Absent", { exact: true }).click();
    await complete.click();
    // After 8:00, another run's earlier marks could need a reason; a first check does not.
    await expect(byTestId(page, "flash")).toHaveText("Saved.");
  } else {
    await page.goto("/en/attendance/5A");
    await mark(page, "Bus", "Absent");
    await save(page);
    await expect(byTestId(page, "flash")).toHaveText("Saved.");
    await page.goto("/en/attendance?building=B6");
  }
  await expect(byTestId(page, "bus-state")).toContainText("Bus check completed at");
  await expect(byTestId(page, `bus-${no.Bus}`).getByTestId("status")).toHaveText("Absent");
  await page.goto("/en/today?building=B6");
  await expect(byTestId(page, "task-20").getByTestId("state")).toHaveText(/^(Done on time|Done late|Missed|Excused)$/);

  await page.context().clearCookies();
  await signIn(page, USERS.collector);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Bus rosters" })).click();
  const roster = byTestId(page, "roster-B6");
  await expect(roster.getByTestId("bus-absent")).toContainText(`Att Bus ${RUN}`);
  const confirm = roster.getByRole("button", { name: "Confirm received" });
  if (await confirm.count()) await confirm.click();
  await expect(byTestId(page, "roster-B6").getByTestId("roster-state")).toContainText("Roster confirmed by the bus roster collector at");
});

test("the attendance checker sees open classes and reports; the report prints", async ({ page }) => {
  await signIn(page, USERS.checker);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Attendance check", exact: true })).click();
  await expect(byTestId(page, "check-B7").getByTestId("open-classes")).toHaveText("All classes completed");
  await expect(byTestId(page, "check-B6").getByTestId("open-classes")).toContainText("6A"); // never completed by these tests
  await expect(byTestId(page, "rates")).toContainText("target at most 0.5%");
  const report = visible(page.getByRole("button", { name: "Report to the Head of Office" }));
  if (await report.count()) await report.click();
  await expect(byTestId(page, "report-state")).toContainText("Reported to the Head of Office at");

  // The 8:00 alert lists the classes not completed.
  if (clock() > "08:00" && clock() < "15:30") {
    await page.goto("/en/alerts");
    const listed = byTestId(page, "open-classes");
    if (await listed.count()) await expect(listed.first()).toContainText("6A");
  }
  await page.goto("/en/attendance/print/report");
  await expect(byTestId(page, "print-report")).toContainText("Attendance report");
  await expect(byTestId(page, "print-report")).toContainText("تقرير الحضور");
  await page.goto("/ar/attendance/check");
  await expect(visible(page.getByRole("heading", { name: "تدقيق الحضور", level: 1 }))).toBeVisible();
});

test("the nurse opens the document; reception cannot; the student page shows the history", async ({ page }) => {
  await signIn(page, USERS.nurse);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Absence documents" })).click();
  const item = byTestId(page, "documents").getByRole("listitem").filter({ hasText: `Att Excused ${RUN}` });
  const href = (await item.getByRole("link", { name: "Open the document" }).getAttribute("href"))!;
  const opened = await page.request.get(href);
  expect(opened.status()).toBe(200);
  expect((await opened.body()).toString()).toBe(NOTE.toString());

  await page.context().clearCookies();
  await signIn(page, USERS.reception);
  expect((await page.request.get(href)).status()).toBe(403);
  await page.goto("/en/attendance/documents");
  await expect(visible(page.getByText("Your role does not give access to this page."))).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, USERS.supervisor);
  await page.goto(`/en/students/${no.Excused}`);
  await expect(byTestId(page, "history")).toContainText("Invented fever");
  await page.goto("/ar/attendance/1A");
  await expect(visible(page.getByRole("heading", { name: "سجل حضور الصف 1A" }))).toBeVisible();
});
