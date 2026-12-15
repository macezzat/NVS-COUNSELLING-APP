import { dateParam } from "@/components/attendance/text";
import { classesOf } from "@/lib/followup/load";
import { CONTACT_REASONS } from "@/lib/followup/rules";
import type { Building, YearSetup } from "@/lib/setup/types";

const FORTNIGHT = 13;

/** The contact log's filters from the address: last two weeks by default. Open only ignores the dates. */
export function contactFilter(params: Record<string, string | string[] | undefined>, buildings: Building[], setup: YearSetup, today: string) {
  const building = buildings.find((b) => b.code === params.building) ?? buildings[0];
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - FORTNIGHT);
  const from = dateParam(params.from, start.toISOString().slice(0, 10));
  const to = dateParam(params.to, today);
  const classes = building ? classesOf(setup, building.code) : [];
  const cls = classes.find((c) => c === params.class) ?? "";
  const reason = CONTACT_REASONS.find((r) => r === params.reason) ?? "";
  const openOnly = params.open === "1";
  return {
    building, classes, from, to, cls, reason, openOnly,
    query: { classes: cls ? [cls] : classes, from: openOnly ? undefined : from, to: openOnly ? undefined : to, reason: reason || undefined, openOnly },
    address: new URLSearchParams({ building: building?.code ?? "", from, to, ...(cls && { class: cls }), ...(reason && { reason }), ...(openOnly && { open: "1" }) }).toString(),
  };
}
