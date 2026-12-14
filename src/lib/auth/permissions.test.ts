import { describe, expect, it } from "vitest";
import { buildingsFor, can, type Subject } from "./permissions";

const subject = (roles: Subject["roles"], active = true): Subject => ({ active, roles });

const supervisorB7 = subject([{ code: "BUILDING_SUPERVISOR", buildingCode: "B7" }]);
const counsellorB7 = subject([{ code: "SOCIAL_COUNSELLOR", buildingCode: "B7" }]);
const headSco = subject([{ code: "HEAD_SCO", buildingCode: null }]);
const principal = subject([{ code: "PRINCIPAL", buildingCode: null }]);
const appAdmin = subject([{ code: "CLASSERA_ADMIN", buildingCode: null }]);
const teacher = subject([{ code: "TEACHER", buildingCode: null }]);

describe("building supervisor", () => {
  it("acts on their own building only", () => {
    expect(can(supervisorB7, "building.write", { buildingCode: "B7" })).toBe(true);
    expect(can(supervisorB7, "attendance.take", { buildingCode: "B7" })).toBe(true);
    expect(can(supervisorB7, "building.read", { buildingCode: "B8" })).toBe(false);
    expect(can(supervisorB7, "attendance.take", { buildingCode: "B2" })).toBe(false);
  });
  it("needs a building for building actions", () => {
    expect(can(supervisorB7, "building.read")).toBe(false);
  });
  it("cannot manage staff", () => {
    expect(can(supervisorB7, "staff.manage")).toBe(false);
  });
  it("lists only their building", () => {
    expect(buildingsFor(supervisorB7, "building.read")).toEqual(["B7"]);
  });
});

describe("confidential register (supervisor of the building, counsellors, Head of Office only)", () => {
  it("is open to the building's supervisor and counsellor", () => {
    expect(can(supervisorB7, "confidential.read", { buildingCode: "B7" })).toBe(true);
    expect(can(counsellorB7, "confidential.read", { buildingCode: "B7" })).toBe(true);
  });
  it("is closed to another building's supervisor", () => {
    expect(can(supervisorB7, "confidential.read", { buildingCode: "B4" })).toBe(false);
  });
  it("is open to the Head of Office in every building", () => {
    expect(can(headSco, "confidential.read", { buildingCode: "B2" })).toBe(true);
  });
  it("is closed to the Principal role alone, the app administrator and teachers", () => {
    expect(can(principal, "confidential.read", { buildingCode: "B7" })).toBe(false);
    expect(can(appAdmin, "confidential.read", { buildingCode: "B7" })).toBe(false);
    expect(can(teacher, "confidential.read", { buildingCode: "B7" })).toBe(false);
  });
});

describe("school-wide roles", () => {
  it("Principal reads every building", () => {
    expect(can(principal, "building.read", { buildingCode: "B5" })).toBe(true);
    expect(buildingsFor(principal, "building.read")).toBe("all");
    expect(can(principal, "building.write", { buildingCode: "B5" })).toBe(false);
  });
  it("app administrator manages staff only", () => {
    expect(can(appAdmin, "staff.manage")).toBe(true);
    expect(can(appAdmin, "building.read", { buildingCode: "B7" })).toBe(false);
  });
  it("Head of Office manages staff and writes in any building", () => {
    expect(can(headSco, "staff.manage")).toBe(true);
    expect(can(headSco, "building.write", { buildingCode: "B6" })).toBe(true);
  });
});

describe("combined and inactive", () => {
  it("combines roles (Principal acting as Head of Office)", () => {
    const acting = subject([
      { code: "PRINCIPAL", buildingCode: null },
      { code: "HEAD_SCO", buildingCode: null },
    ]);
    expect(can(acting, "confidential.read", { buildingCode: "B7" })).toBe(true);
  });
  it("supervisor of two buildings gets both", () => {
    const two = subject([
      { code: "BUILDING_SUPERVISOR", buildingCode: "B5" },
      { code: "BUILDING_SUPERVISOR", buildingCode: "B6" },
    ]);
    expect(buildingsFor(two, "attendance.take")).toEqual(["B5", "B6"]);
  });
  it("inactive staff can do nothing", () => {
    expect(can(subject(headSco.roles, false), "building.read", { buildingCode: "B7" })).toBe(false);
    expect(buildingsFor(subject(headSco.roles, false), "building.read")).toEqual([]);
  });
  it("no roles means no access", () => {
    expect(can(subject([]), "building.read", { buildingCode: "B7" })).toBe(false);
  });
});
