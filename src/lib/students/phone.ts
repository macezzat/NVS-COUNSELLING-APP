/**
 * Phone numbers and the "no ID numbers" rule. Pure.
 * A Bahrain number has 8 digits (+973 is added); other numbers are written with their country
 * code (8 to 15 digits). A 9-digit number is what a Bahrain CPR (ID) number looks like.
 */

const digitsOf = (value: string) => value.replace(/[\s\-().]/g, "");

/** "3600 0001", "+973 3600 0001", "00973...": "+97336000001"; null if it is not a phone number. */
export function normalisePhone(value: string): string | null {
  let v = digitsOf(value.trim());
  if (v.startsWith("00")) v = `+${v.slice(2)}`;
  if (/^\d{8}$/.test(v)) return `+973${v}`;
  if (/^973\d{8}$/.test(v)) return `+${v}`;
  if (/^\+\d{8,15}$/.test(v) && !/^\+973(?!\d{8}$)/.test(v)) return v;
  return null;
}

/** Shown in the app: "+973 3600 0001". */
export function formatPhone(e164: string): string {
  const m = /^\+973(\d{4})(\d{4})$/.exec(e164);
  return m ? `+973 ${m[1]} ${m[2]}` : e164;
}

/** A cell that may hold a CPR (ID) number: 9 digits on their own, with or without spaces or dashes. */
export function looksLikeIdNumber(value: unknown): boolean {
  if (typeof value === "number") return Number.isInteger(value) && value >= 100_000_000 && value <= 999_999_999;
  if (typeof value !== "string") return false;
  return /(^|\D)\d{9}(\D|$)/.test(digitsOf(value)) && !digitsOf(value).startsWith("+");
}
