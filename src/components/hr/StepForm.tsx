"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { button, input } from "@/components/attendance/text";
import { recordStep } from "@/app/[lang]/hr/actions";

export interface StepStrings {
  title: string;
  help: string;
  text: string;
  save: string;
  date: string;
  decision?: string;
  chooseDecision?: string;
  period?: string;
  letter?: string;
  errors: Record<string, string>;
}

/**
 * One step of an HR case. Sent with onSubmit, not `action`: React resets a form after an action, and a select
 * then shows its first choice again, so an error would lose what was chosen and typed. `decisions`: the choices of the decision step; `letter`: the told step by registered letter.
 */
export function StepForm({ lang, caseId, step, today, s, decisions, withText = true, letter = false, note }: {
  lang: string; caseId: string; step: string; today: string; s: StepStrings; decisions?: [string, string][]; withText?: boolean; letter?: boolean; note: ReactNode;
}) {
  const [error, send, sending] = useActionState(recordStep, null);
  const [v, setV] = useState({ body: "", decision: "", period: "", letter: "", on: today });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }));
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => send(data));
  };

  return (
    <form onSubmit={submit} className="mt-3 space-y-3" data-testid={`step-${step}`}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="step" value={step} />
      <h3 className="text-sm font-medium">{s.title}</h3>
      <p className="text-sm text-nvs-grey">{s.help}</p>
      {decisions && (
        <div className="flex flex-wrap gap-3">
          <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm">
            {s.decision}
            <select name="decision" required value={v.decision} onChange={set("decision")} className={input}>
              <option value="" disabled>
                {s.chooseDecision}
              </option>
              {decisions.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm">
            {s.period}
            <input name="period" maxLength={200} value={v.period} onChange={set("period")} className={input} />
          </label>
        </div>
      )}
      {letter && (
        <label className="flex flex-col gap-1 text-sm">
          {s.letter}
          <input name="letter" required maxLength={200} value={v.letter} onChange={set("letter")} className={input} />
        </label>
      )}
      {withText && (
        <label className="flex flex-col gap-1 text-sm">
          {s.text}
          <textarea name="body" required rows={5} maxLength={4000} value={v.body} onChange={set("body")} className={input} />
        </label>
      )}
      <label className="flex w-48 flex-col gap-1 text-sm">
        {s.date}
        <input type="date" name="on" required max={today} value={v.on} onChange={set("on")} className={input} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-nvs-red" data-testid="step-error">
          {s.errors[error] ?? s.errors.invalid}
        </p>
      )}
      <button type="submit" disabled={sending} className={button}>
        {s.save}
      </button>
      {note}
    </form>
  );
}
