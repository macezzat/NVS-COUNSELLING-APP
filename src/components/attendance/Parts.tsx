import { STATUS_CLASS } from "./text";

export function StatusPill({ status, label, time }: { status: string; label: string; time?: string | null }) {
  return (
    <span data-testid="status" className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASS[status] ?? ""}`}>
      {label}
      {time && (
        <bdi dir="ltr" className="ms-1">
          {time}
        </bdi>
      )}
    </span>
  );
}

export function Flash({ ok, error }: { ok?: string | null; error?: string | null }) {
  return (
    <>
      {ok && (
        <p role="status" data-testid="flash" className="mt-3">
          {ok}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="form-error" className="mt-3 rounded-lg border border-nvs-red p-3">
          {error}
        </p>
      )}
    </>
  );
}

/** One mark as a large tap target (phones first); the radio itself stays for keyboards and screen readers. */
export function MarkOption({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  const colours =
    value === "absent"
      ? "has-checked:border-nvs-red has-checked:bg-nvs-red has-checked:text-white"
      : "has-checked:border-nvs-blue has-checked:bg-nvs-blue has-checked:text-white";
  return (
    <label className={`relative cursor-pointer rounded-full border border-nvs-line bg-white px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-nvs-blue ${colours}`}>
      <input type="radio" name={name} value={value} defaultChecked={checked} className="sr-only" />
      {label}
    </label>
  );
}
