import { stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { noBreak } from "@/components/print/Both";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import type { Signed } from "@/lib/signature/load";

/** Under a form's save button: what saving means. */
export async function SignNote({ className = "" }: { className?: string }) {
  const t = await getDictionary();
  return <p className={`text-xs text-nvs-grey ${className}`}>{t.signature.note}</p>;
}

const picture = (s: Signed, height: string) => (
  // eslint-disable-next-line @next/next/no-img-element -- comes with the record, never a public file
  <img src={s.picture} alt={fill(en.signature.by, { name: s.name_en, posts: s.posts_en ?? "", date: stampDate(s.signed_at), time: stamp(s.signed_at) })} data-testid="signature" className={`${height} max-w-full object-contain object-left`} />
);

/** On a screen: one line for each signature, with what was signed. */
export async function SignedLines({ items }: { items: { what?: string; signed: Signed }[] }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  if (!items.length) return null;
  const arabic = locale === "ar";
  return (
    <ul className="space-y-2 text-sm" data-testid="signed-lines">
      {items.map(({ what, signed: s }) => (
        <li key={s.code} className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {picture(s, "h-8")}
          <span className="text-nvs-grey">
            {what && <span className="font-medium text-nvs-blue">{what}: </span>}
            {fill(t.signature.by, {
              name: (arabic && s.name_ar) || s.name_en,
              posts: (arabic ? s.posts_ar : s.posts_en) ?? "",
              date: noBreak(stampDate(s.signed_at)),
              time: stamp(s.signed_at),
            })}
            {" · "}
            <span className="whitespace-nowrap">{fill(t.signature.code, { code: "" })}<bdi dir="ltr">{s.code}</bdi></span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * At the foot of a printed form: the signature, name, post, date, time and check code of everyone who signed
 * the record in the app, or a blank line to sign by hand when nobody has.
 */
export function SignedFoot({ signed, className = "mt-6" }: { signed: (Signed | undefined)[]; className?: string }) {
  const list = signed.filter((s) => s !== undefined);
  if (!list.length) {
    return (
      <div className={className}>
        {en.attendance.signature}: ____________________
        <span className="ar block">{ar.attendance.signature}: ____________________</span>
      </div>
    );
  }
  return (
    <div className={`${className} flex flex-wrap gap-x-8 gap-y-3`} data-testid="signed-foot">
      {list.map((s) => (
        <div key={s.code} className="w-[58mm] break-inside-avoid text-[7.5pt] leading-snug">
          <div className="flex h-10 items-end border-b border-gray-500">{picture(s, "h-9")}</div>
          <SignedText s={s} />
        </div>
      ))}
    </div>
  );
}

/** Name, post, date and check code under a printed signature, in both languages. */
export function SignedText({ s, posts = true }: { s: Signed; posts?: boolean }) {
  return (
    <>
      <p className="font-medium">
        {s.name_en}
        {s.name_ar && (
          <>
            {" / "}
            <bdi className="ar">{s.name_ar}</bdi>
          </>
        )}
      </p>
      {posts && s.posts_en && (
        <p>
          {s.posts_en} / <bdi className="ar">{s.posts_ar}</bdi>
        </p>
      )}
      <p className="text-gray-600">
        {noBreak(stampDate(s.signed_at))}, {stamp(s.signed_at)} · {s.code}
      </p>
    </>
  );
}

/** A printed signature in a table cell. */
export const SignedPicture = ({ s }: { s: Signed }) => picture(s, "h-6");
