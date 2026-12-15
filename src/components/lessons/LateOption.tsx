"use client";

import { useEffect, useRef } from "react";

/**
 * The Late button of one student. It remembers when it was tapped and, when the form is sent, adds
 * how many seconds ago that was (`t_<student>`). The minutes are worked out on the server from its own
 * clock, so a phone with a wrong clock makes no difference.
 */
export function LateOption({ student, label, checked }: { student: string; label: string; checked: boolean }) {
  const radio = useRef<HTMLInputElement>(null);
  const tappedAt = useRef<number | null>(null);
  useEffect(() => {
    const form = radio.current?.form;
    if (!form) return;
    const add = (e: FormDataEvent) => {
      if (radio.current?.checked && tappedAt.current !== null) {
        e.formData.set(`t_${student}`, String(Math.max(0, Math.round((performance.now() - tappedAt.current) / 1000))));
      }
    };
    form.addEventListener("formdata", add);
    return () => form.removeEventListener("formdata", add);
  }, [student]);
  return (
    <label className="relative cursor-pointer rounded-full border border-nvs-line bg-white px-3 py-2 text-sm has-checked:border-nvs-blue has-checked:bg-nvs-blue has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-nvs-blue">
      <input
        ref={radio}
        type="radio"
        name={`s_${student}`}
        value="late"
        defaultChecked={checked}
        onChange={() => (tappedAt.current = performance.now())}
        className="sr-only"
      />
      {label}
    </label>
  );
}
