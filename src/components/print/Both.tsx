/** English, then Arabic below it: printed forms are bilingual whatever the screen language. */
export function Both({ en, ar }: { en: string; ar: string }) {
  return (
    <>
      {en}
      {ar && <span className="ar block">{ar}</span>}
    </>
  );
}

/** English and Arabic on one line, for forms that must fit one sheet; a long text wraps in its own half. */
export function Pair({ en, ar }: { en: string; ar: string }) {
  return (
    <span className="flex justify-between gap-3">
      <span>{en}</span>
      {ar && (
        <span className="ar" dir="rtl">
          {ar}
        </span>
      )}
    </span>
  );
}

/** A date that does not break over two lines. */
export const noBreak = (iso: string) => iso.replaceAll("-", "\u2011");
