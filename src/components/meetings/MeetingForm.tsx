"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { button, buttonLight, input } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { checkCalendars, proposeMeeting, type Plan } from "@/app/[lang]/meetings/actions";
import { LENGTHS } from "@/lib/meetings/rules";
import type { MeetingStrings } from "./text";

export interface Person {
  id: string;
  name: string;
  posts: string;
}
export interface Group {
  key: string;
  label: string;
  people: string[];
}

const EMPTY: Plan = { times: [], states: {} };

/**
 * A new meeting: who, when, where. The calendars are read on the server, which answers only with free, on duty
 * or busy. `about`: the staff member of an escalation, always required.
 */
export function MeetingForm({ m, lang, me, people, groups, weekdays, today, warning, about, note }: {
  m: MeetingStrings; lang: string; me: string; people: Person[]; groups: Group[]; weekdays: string[]; today: string; warning?: string; about?: string; note: string;
}) {
  const [error, send, sending] = useActionState(proposeMeeting, null);
  // Sent with onSubmit, not `action`: React resets a form after an action, and the selects would then show
  // their first choice again although the fields above still hold what was chosen.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => send(data));
  };
  const [chosen, setChosen] = useState<Record<string, boolean>>(about ? { [about]: true } : {});
  const [search, setSearch] = useState("");
  const [v, setV] = useState({ subject: "", notes: "", place: "", date: "", time: "", minutes: 30 });
  const [plan, setPlan] = useState<Plan>(EMPTY);
  const [searched, setSearched] = useState(false);
  const [checking, check] = useTransition();
  const latest = useRef(0);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const names = (ids: string[]) => ids.map((id) => (id === me ? m.you : (byId.get(id)?.name ?? ""))).join(lang === "ar" ? "، " : ", ");
  const required = Object.keys(chosen).filter((id) => chosen[id]);
  const optional = Object.keys(chosen).filter((id) => !chosen[id]);

  const look = (withTimes: boolean) => {
    const n = ++latest.current;
    check(async () => {
      const next = await checkCalendars({ required, optional, minutes: v.minutes, date: v.date, time: v.time, search: withTimes });
      if (n !== latest.current) return; // an older answer that arrived late
      setPlan((old) => ({ times: withTimes ? next.times : old.times, states: next.states }));
      if (withTimes) setSearched(true);
    });
  };
  // Who is busy at the chosen time, a moment after the last change.
  const key = `${Object.entries(chosen).join()}|${v.date}|${v.time}|${v.minutes}`;
  const lookRef = useRef(look);
  useEffect(() => {
    lookRef.current = look;
  });
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}\|\d{2}:\d{2}/.test(key.slice(key.indexOf("|") + 1))) return;
    const timer = setTimeout(() => lookRef.current(false), 400);
    return () => clearTimeout(timer);
  }, [key]);

  const changePeople = (next: Record<string, boolean>) => {
    setChosen(next);
    setPlan(EMPTY); // the free times were for other people
    setSearched(false);
  };
  const found = search.trim().length > 1 ? people.filter((p) => p.id !== me && !(p.id in chosen) && `${p.name} ${p.posts}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: k === "minutes" ? Number(e.target.value) : e.target.value });
  const state = (id: string) => {
    const s = v.date && v.time ? plan.states[id] : undefined;
    return s && <span className={`rounded-full px-2 py-0.5 text-xs ${s === "busy" ? "bg-nvs-red text-white" : s === "duty" ? "bg-amber-100 text-amber-900" : "bg-gray-200 text-gray-700"}`}>{m.available[s]}</span>;
  };
  const errors = m.errors as Record<string, string>;
  const someBusy = !!v.date && !!v.time && Object.values(plan.states).includes("busy");

  return (
    <form onSubmit={submit} className="space-y-5" data-testid="meeting-form">
      <input type="hidden" name="lang" value={lang} />
      {warning && <input type="hidden" name="warning" value={warning} />}
      {required.map((id) => (
        <input key={id} type="hidden" name="required" value={id} />
      ))}
      {optional.map((id) => (
        <input key={id} type="hidden" name="optional" value={id} />
      ))}
      <section className="rounded-leaf space-y-3 border border-nvs-line bg-white p-5 text-sm">
        {!warning && (
          <label className="flex flex-col gap-1">
            {m.subject}
            <input name="subject" required maxLength={200} value={v.subject} onChange={set("subject")} className={input} dir="auto" />
          </label>
        )}
        <div className="flex flex-wrap gap-3">
          <label className="flex min-w-52 flex-1 flex-col gap-1">
            {m.place}
            <input name="place" required maxLength={200} value={v.place} onChange={set("place")} className={input} dir="auto" />
          </label>
          <label className="flex flex-col gap-1">
            {m.length}
            <select name="minutes" value={v.minutes} onChange={(e) => { set("minutes")(e); setPlan(EMPTY); setSearched(false); }} className={input}>
              {LENGTHS.map((n) => (
                <option key={n} value={n}>
                  {fill(m.minutesN, { n })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1">
          {m.notes}
          <textarea name="notes" rows={2} maxLength={2000} value={v.notes} onChange={set("notes")} className={input} dir="auto" />
        </label>
      </section>

      <section className="rounded-leaf space-y-3 border border-nvs-line bg-white p-5 text-sm">
        <h2 className="text-base font-medium">{m.people}</h2>
        <div className="flex flex-wrap gap-3">
          <label className="flex min-w-52 flex-1 flex-col gap-1">
            {m.searchPeople}
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className={input} />
          </label>
          <label className="flex flex-col gap-1">
            {m.addGroup}
            <select
              value=""
              onChange={(e) => {
                const g = groups.find((x) => x.key === e.target.value);
                if (g) changePeople({ ...Object.fromEntries(g.people.filter((id) => id !== me).map((id) => [id, true])), ...chosen });
              }}
              className={`${input} max-w-full`}
            >
              <option value="">-</option>
              {groups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {search.trim().length > 1 && (
          <ul className="space-y-1" data-testid="found">
            {found.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg bg-nvs-canvas px-3 py-2">
                <span className="min-w-0">
                  {p.name}
                  {p.posts && <span className="block text-xs text-nvs-grey">{p.posts}</span>}
                </span>
                <button type="button" className={buttonLight} aria-label={`${m.add}: ${p.name}`} onClick={() => { changePeople({ ...chosen, [p.id]: true }); setSearch(""); }}>
                  {m.add}
                </button>
              </li>
            ))}
            {!found.length && <li className="text-nvs-grey">{m.noMatch}</li>}
          </ul>
        )}
        <p className="font-medium">{fill(m.chosen, { n: Object.keys(chosen).length })}</p>
        {!Object.keys(chosen).length && <p className="text-nvs-grey">{m.nobody}</p>}
        <ul className="space-y-2" data-testid="chosen">
          {Object.keys(chosen).map((id) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 border-b border-nvs-line pb-2">
              <span className="min-w-0 flex-1">
                {byId.get(id)?.name} {state(id)}
                <span className="block text-xs text-nvs-grey">{byId.get(id)?.posts}</span>
              </span>
              {id === about ? (
                <span className="text-nvs-grey">{m.required}</span>
              ) : (
                <span className="flex items-center gap-2">
                  <select aria-label={byId.get(id)?.name} value={chosen[id] ? "1" : "0"} onChange={(e) => changePeople({ ...chosen, [id]: e.target.value === "1" })} className={input}>
                    <option value="1">{m.required}</option>
                    <option value="0">{m.optional}</option>
                  </select>
                  <button type="button" className="underline" aria-label={`${m.remove}: ${byId.get(id)?.name}`} onClick={() => changePeople(Object.fromEntries(Object.entries(chosen).filter(([k]) => k !== id)))}>
                    {m.remove}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-nvs-grey">{m.requiredNote}</p>
      </section>

      <section className="rounded-leaf space-y-3 border border-nvs-line bg-white p-5 text-sm">
        <h2 className="text-base font-medium">{m.time}</h2>
        <button type="button" className={`${buttonLight} disabled:opacity-50`} disabled={!required.length || checking} onClick={() => look(true)}>
          {checking ? m.searching : m.findTimes}
        </button>
        {searched && !plan.times.length && <p role="status">{m.noFree}</p>}
        {plan.times.length > 0 && (
          <div role="group" aria-label={m.freeTimes} className="flex flex-wrap gap-2" data-testid="free-times">
            {plan.times.map((x) => {
              const on = v.date === x.date && v.time === x.start;
              return (
                <button
                  key={`${x.date}${x.start}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setV({ ...v, date: x.date, time: x.start })}
                  className={`rounded-lg border px-3 py-2 text-start ${on ? "border-nvs-blue bg-nvs-blue text-white" : "border-nvs-line bg-white"}`}
                >
                  <span className="block text-xs">
                    {weekdays[new Date(`${x.date}T00:00:00Z`).getUTCDay()]} <bdi>{x.date}</bdi>
                  </span>
                  <bdi dir="ltr" className="font-medium">
                    {x.start}&ndash;{x.end}
                  </bdi>
                  {x.onDuty.length > 0 && <span className="block text-xs">{fill(m.onDutyThen, { names: names(x.onDuty) })}</span>}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            {m.date}
            <input type="date" name="date" required min={today} value={v.date} onChange={set("date")} className={input} />
          </label>
          <label className="flex flex-col gap-1">
            {m.time}
            <input type="time" name="time" required value={v.time} onChange={set("time")} className={input} />
          </label>
          {plan.states[me] && v.date && v.time && (
            <span className="pb-2">
              {m.you}: {state(me)}
            </span>
          )}
        </div>
        {someBusy && (
          <p data-testid="busy-note" className="text-nvs-red">
            {names(Object.keys(plan.states).filter((id) => plan.states[id] === "busy"))}: {m.available.busy}. {m.busyNote}
          </p>
        )}
      </section>

      {error && (
        <p role="alert" data-testid="form-error" className="rounded-lg border border-nvs-red p-3">
          {errors[error] ?? errors.invalid}
        </p>
      )}
      <button type="submit" className={`${button} disabled:opacity-50`} disabled={sending || !required.length}>
        {m.send}
      </button>
      <p className="text-xs text-nvs-grey">{note}</p>
    </form>
  );
}
