import "server-only";
import { cache } from "react";
import { can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { loadYearSetup } from "@/lib/setup/load";
import type { Building, YearSetup } from "@/lib/setup/types";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes, schoolToday } from "@/lib/time/school-date";
import { attendanceConfirmations } from "@/lib/attendance/rules";
import { type ActiveAlert, type DayItem, dayPlan, isTeachingDay, receives } from "./engine";

export const isoToday = () => schoolToday().toISOString().slice(0, 10);

/** Minutes now for a date: Infinity for a past day, -Infinity for a future day. */
export function nowFor(date: string, today = isoToday(), minutes = schoolMinutes()): number {
  return date < today ? Infinity : date > today ? -Infinity : minutes;
}

/** The current year's setup, read once per request. */
export const currentSetup = cache(async (): Promise<{ yearId: string; setup: YearSetup } | null> => {
  const supabase = await createClient();
  const { data: year } = await supabase.from("academic_years").select("*").eq("is_current", true).maybeSingle();
  if (!year) return null;
  return { yearId: year.id, setup: await loadYearSetup(supabase, year, isoToday()) };
});

export interface Absence {
  id: string;
  staffId: string;
  reason: string;
  coverStaffId: string | null;
  coverAssignedAt: string | null;
}

export interface BuildingDay {
  building: Building;
  items: DayItem[];
  absence: Absence | null;
}

/** Buildings a person follows: all for the Head of Office, Principal and school-wide alert roles; otherwise their own. */
export function followedBuildings(user: CurrentUser, setup: YearSetup): string[] {
  const all = setup.buildings.map((b) => b.code);
  if (can(user, "control.overview") || user.roles.some((r) => r.buildingCode === null && ["SUBSTITUTIONS", "HR_HEAD", "ATT_CHECKER", "BUS_COLLECTOR"].includes(r.code))) return all;
  return all.filter((code) => user.roles.some((r) => r.buildingCode === code));
}

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** Each building's tasks, states and alerts for a date, from the stored confirmations and absences. */
export async function loadControlDay(setup: YearSetup, date: string, codes: string[]): Promise<BuildingDay[]> {
  if (!codes.length) return [];
  const supabase = await createClient();
  const [{ data: confirmations }, { data: absences }, { data: progress }] = await Promise.all([
    supabase
      .from("task_confirmations")
      .select("on_date, building_code, task_no, slot, confirmed_at")
      .in("building_code", codes)
      .gte("on_date", monthStart(date))
      .lte("on_date", date),
    supabase
      .from("staff_absences")
      .select("id, on_date, building_code, staff_id, reason, cover_staff_id, cover_assigned_at")
      .in("building_code", codes)
      .gte("on_date", monthStart(date))
      .lte("on_date", date),
    supabase.rpc("attendance_progress", { p_date: date }),
  ]);
  const minutes = (iso: string) => schoolMinutes(new Date(iso));
  const today = isoToday();
  const now = schoolMinutes();

  const plan = (building: Building, day: string, earlierLateArrivals: number) => {
    const absence = (absences ?? []).find((a) => a.building_code === building.code && a.on_date === day) ?? null;
    const items = dayPlan({
      date: day,
      setup,
      building,
      confirmations: (confirmations ?? [])
        .filter((c) => c.building_code === building.code && c.on_date === day)
        .map((c) => ({ taskNo: c.task_no, slot: c.slot, atMinutes: minutes(c.confirmed_at) }))
        .concat(day === date ? attendanceConfirmations((progress ?? []).find((p) => p.building_code === building.code), (iso) => (schoolToday(new Date(iso)).toISOString().slice(0, 10) === day ? minutes(iso) : null)) : []),
      absence: absence ? { supervisorAbsent: true, coverAssignedAt: absence.cover_assigned_at && absence.on_date === day ? minutes(absence.cover_assigned_at) : null } : null,
      now: nowFor(day, today, now),
      earlierLateArrivals,
    });
    return { items, absence };
  };

  return codes.flatMap((code) => {
    const building = setup.buildings.find((b) => b.code === code);
    if (!building) return [];
    // Late or missed arrivals earlier this month, when the supervisor was not absent (task 17 repeat rule).
    let late = 0;
    for (let d = new Date(`${monthStart(date)}T00:00:00Z`); d.toISOString().slice(0, 10) < date; d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10);
      if (!isTeachingDay(day, setup)) continue;
      const arrival = plan(building, day, 0).items.find((i) => i.taskNo === 17);
      if (arrival?.state === "done_late" || arrival?.state === "missed") late++;
    }
    const { items, absence } = plan(building, date, late);
    return [
      {
        building,
        items,
        absence: absence
          ? { id: absence.id, staffId: absence.staff_id, reason: absence.reason, coverStaffId: absence.cover_staff_id, coverAssignedAt: absence.cover_assigned_at }
          : null,
      },
    ];
  });
}

export interface MyAlert extends ActiveAlert {
  buildingCode: string;
  item: DayItem;
  viewedAt: string | null;
  acknowledgedAt: string | null;
}

/** Today's open alerts that reach this person. */
export const myAlerts = cache(async (user: CurrentUser): Promise<MyAlert[]> => {
  const current = await currentSetup();
  if (!current) return [];
  const days = await loadControlDay(current.setup, isoToday(), followedBuildings(user, current.setup));
  const alerts = days.flatMap(({ building, items, absence }) => {
    const supervises = user.roles.some((r) => r.code === "BUILDING_SUPERVISOR" && r.buildingCode === building.code);
    const isAssignee = absence ? absence.coverStaffId === user.id : supervises;
    return items.flatMap((item) =>
      item.alerts
        .filter((a) => receives(a, { isAssignee, roles: user.roles }, building.code))
        .map((a) => ({ ...a, buildingCode: building.code, item, viewedAt: null as string | null, acknowledgedAt: null as string | null })),
    );
  });
  if (!alerts.length) return alerts;
  const supabase = await createClient();
  const { data: receipts } = await supabase
    .from("alert_receipts")
    .select("alert_key, viewed_at, acknowledged_at")
    .eq("staff_id", user.id)
    .in("alert_key", alerts.map((a) => a.key));
  for (const r of receipts ?? []) {
    const a = alerts.find((x) => x.key === r.alert_key);
    if (a) Object.assign(a, { viewedAt: r.viewed_at, acknowledgedAt: r.acknowledged_at });
  }
  return alerts;
});
