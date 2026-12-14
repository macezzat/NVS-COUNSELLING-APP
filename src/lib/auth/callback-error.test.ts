import { describe, expect, it } from "vitest";
import { safeNext, signInErrorCode } from "./callback-error";

describe("signInErrorCode", () => {
  it("reports the staff-list refusal", () => {
    const p = new URLSearchParams({ error: "server_error", error_description: "Database error saving new user" });
    expect(signInErrorCode(p)).toBe("not_on_staff_list");
  });
  it("reports other failures as unknown, and nothing when there is no error", () => {
    expect(signInErrorCode(new URLSearchParams({ error: "access_denied" }))).toBe("unknown");
    expect(signInErrorCode(new URLSearchParams({ code: "abc" }))).toBeNull();
  });
});

describe("safeNext", () => {
  it("accepts app pages and refuses other sites", () => {
    expect(safeNext("/ar/admin/staff", "/en")).toBe("/ar/admin/staff");
    expect(safeNext("https://evil.example", "/en")).toBe("/en");
    expect(safeNext("//evil.example", "/en")).toBe("/en");
    expect(safeNext(null, "/en")).toBe("/en");
  });
});
