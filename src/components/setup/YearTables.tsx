import type { ReactNode } from "react";
import type { YearSetup } from "@/lib/setup/types";
import { type BellTable, type Schedule, eventTime, formatClock } from "@/lib/time/bell";
import en from "@/i18n/dictionaries/en.json";

/**
 * Read-only tables of an imported year. The same tables serve the screen (one language) and the
 * A4 printout (English / Arabic): the caller passes how to show a heading and a bilingual name.
 */
export type YearKey = Exclude<keyof typeof en.year, "tabs" | "items" | "weekdays">;
export interface TableText {
  /** Column heading. */
  h: (key: YearKey) => string;
  /** Key date label. */
  item: (key: keyof typeof en.year.items) => string;
  /** A name held in English and Arabic. */
  name: (en: string, ar: string) => ReactNode;
  weekdays: string[];
}

const cell = "border border-nvs-line p-1.5 align-top";
const head = "border border-nvs-blue bg-nvs-blue p-1.5 text-start font-medium text-white";

function Table({ heads, rows, testId }: { heads: string[]; rows: ReactNode[][]; testId?: string }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full border-collapse bg-white text-sm print:text-[9pt]" data-testid={testId}>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} className={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={cell}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ltr = (v: ReactNode) => <span dir="ltr">{v}</span>;

export function KeyDatesTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  const y = setup.year;
  const dates: ReactNode[][] = (["adminReturn", "staffReturn", "firstDay", "t1Start", "t1End", "t2Start", "t2End", "lastDay", "staffLast"] as const).map(
    (k) => [t.item(k), ltr(y[k] || "-")],
  );
  dates.push([t.item("weekend"), y.weekendDays.map((d) => t.weekdays[d]).join(", ")]);
  dates.push([t.item("schoolDays"), y.schoolDays ?? "-"]);
  return <Table heads={[t.h("item"), t.h("date")]} rows={dates} testId="key-dates" />;
}

export function CalendarTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  return (
    <Table
      testId="calendar"
      heads={[t.h("from"), t.h("to"), t.h("name"), t.h("type"), t.h("noSchool")]}
      rows={setup.calendar.map((e) => [ltr(e.from), ltr(e.to), t.name(e.nameEn, e.nameAr), e.kind, e.noSchool ? t.h("yes") : t.h("no")])}
    />
  );
}

export function BellsTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  return (
    <Table
      testId="bells"
      heads={[t.h("code"), t.h("event"), t.h("scheduleA"), t.h("scheduleB")]}
      rows={setup.bells.map((b) => [ltr(b.code), t.name(b.nameEn, b.nameAr), ltr(b.timeA ?? "-"), ltr(b.timeB ?? "-")])}
    />
  );
}

export function BuildingsTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  return (
    <Table
      testId="buildings"
      heads={[t.h("building"), t.h("grades"), t.h("schedule"), t.h("bus"), t.h("supervisor"), t.h("counsellor"), t.h("cleaner")]}
      rows={setup.buildings.map((b) => [
        b.name,
        b.grades,
        ltr(b.schedule),
        b.hasBus ? t.h("yes") : t.h("no"),
        b.supervisorName ?? "-",
        b.counsellorName ?? "-",
        b.cleanerName ?? "-",
      ])}
    />
  );
}

export function ClassesTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  return (
    <Table
      testId="classes"
      heads={[t.h("class"), t.h("grade"), t.h("building"), t.h("room"), t.h("schedule"), t.h("students"), t.h("classTeacher")]}
      rows={setup.classes.map((c) => [
        ltr(c.code),
        c.grade,
        ltr(c.buildingCode),
        c.room ?? "-",
        ltr(c.schedule),
        c.students ?? "-",
        c.classTeacher ?? "-",
      ])}
    />
  );
}

export function TargetsTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  return (
    <Table
      testId="targets"
      heads={[t.h("code"), t.h("name"), t.h("value")]}
      rows={setup.targets.map((x) => [ltr(x.code), t.name(x.nameEn, x.nameAr), x.valueText])}
    />
  );
}

export function RoutineTable({ setup, t }: { setup: YearSetup; t: TableText }) {
  const table: BellTable = Object.fromEntries(
    setup.bells.map((b) => [b.code, { ...(b.timeA ? { A: b.timeA } : {}), ...(b.timeB ? { B: b.timeB } : {}) }]),
  );
  const at = (code: string, s: Schedule, offset: number) => {
    try {
      const m = eventTime(table, code, s, offset);
      return m === null ? null : `${s} ${formatClock(m)}`;
    } catch {
      return null; // an unknown code or a time past midnight: show the event and offset only
    }
  };
  return (
    <Table
      testId="routine"
      heads={[t.h("order"), t.h("action"), t.h("time"), t.h("duration"), t.h("appliesTo"), t.h("recordedIn")]}
      rows={setup.routine.map((r) => {
        const sign = r.offsetMinutes >= 0 ? "+" : "-";
        const times = (["A", "B"] as const)
          .filter((s) => r.appliesTo === "All" || r.appliesTo === "Bus" || r.appliesTo === s)
          .map((s) => at(r.eventCode, s, r.offsetMinutes))
          .filter(Boolean)
          .join(" · ");
        return [
          r.order,
          t.name(r.actionEn, r.actionAr),
          <span key="t" dir="ltr">
            {r.eventCode} {sign} {Math.abs(r.offsetMinutes)}
            {times && <span className="block text-xs text-nvs-grey">{times}</span>}
          </span>,
          r.durationMinutes,
          ltr(r.appliesTo),
          r.recordedIn || "-",
        ];
      })}
    />
  );
}
