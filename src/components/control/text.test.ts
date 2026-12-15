import { expect, it } from "vitest";
import { fill } from "./text";

it("keeps dates in year-month-day order inside Arabic text", () => {
  expect(fill("بتاريخ {date}", { date: "2026-11-28" })).toBe("بتاريخ \u20662026-11-28\u2069");
  expect(fill("{n} / {time}", { n: 3, time: "07:15" })).toBe("3 / 07:15");
});
