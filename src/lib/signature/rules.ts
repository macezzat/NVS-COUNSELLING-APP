/**
 * Staff signatures, pure: checking the picture, taking the paper away from a photo, and choosing the
 * signatures of a printed form. The database (supabase/migrations/20261216150000_staff_signatures.sql)
 * checks the picture again and is the one that signs.
 */
export const SIGNATURE = { maxBytes: 200 * 1024, minWidth: 40, minHeight: 15, maxWidth: 1200, maxHeight: 600 };

/** Width and height of a PNG from its header; null when the bytes are not a PNG. */
export function pngSize(b: Uint8Array): { width: number; height: number } | null {
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 33 || !magic.every((x, i) => b[i] === x) || String.fromCharCode(...b.slice(12, 16)) !== "IHDR") return null;
  const v = new DataView(b.buffer, b.byteOffset);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}

/** Error code of a signature picture, or null when it can be used. */
export function checkSignature(b: Uint8Array): "image_type" | "image_size" | null {
  const size = pngSize(b);
  if (!size) return "image_type";
  const { width, height } = size;
  const ok = b.length <= SIGNATURE.maxBytes && width >= SIGNATURE.minWidth && height >= SIGNATURE.minHeight && width <= SIGNATURE.maxWidth && height <= SIGNATURE.maxHeight;
  return ok ? null : "image_size";
}

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Makes the paper of a photo transparent and keeps the ink. Each pixel is compared with the paper around
 * it, not with white, so shadows and yellow light do not become ink. Changes `data` in place.
 */
export function removePaper({ data, width, height }: Pixels): void {
  const block = Math.max(8, Math.round(Math.max(width, height) / 24));
  const cols = Math.ceil(width / block);
  const rows = Math.ceil(height / block);
  const light = new Float32Array(width * height);
  const paper = new Float32Array(cols * rows);
  for (let i = 0; i < light.length; i++) {
    const a = data[i * 4 + 3] / 255;
    light[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) * a + 255 * (1 - a);
    const c = Math.floor((i % width) / block) + cols * Math.floor(Math.floor(i / width) / block);
    paper[c] = Math.max(paper[c], light[i]);
  }
  for (let i = 0; i < light.length; i++) {
    const cx = Math.floor((i % width) / block);
    const cy = Math.floor(Math.floor(i / width) / block);
    let around = 1;
    for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++)
      for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) around = Math.max(around, paper[y * cols + x]);
    const ratio = light[i] / around;
    data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (0.72 - ratio) / 0.22)));
  }
}

/** The smallest rectangle that holds the ink; null when there is none (an empty drawing or a blank photo). */
export function inkBox({ data, width, height }: Pixels): { x: number; y: number; width: number; height: number } | null {
  let [x0, y0, x1, y1, n] = [width, height, -1, -1, 0];
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4 + 3] < 96) continue;
    n++;
    const x = i % width;
    const y = Math.floor(i / width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  // A dot or a short slip of the finger is not a signature.
  if (n < 40 || x1 - x0 < 24) return null;
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** One signed entry of a record, as `record_signatures` returns it. */
export interface SignedEntry {
  entity_id: string;
  staff_id: string;
  signature_id: string;
  signed_at: string;
  fields: string[];
}

/** The last signed entry in which a field was written (e.g. who completed the register); undefined when none. */
export const signedField = <T extends SignedEntry>(entries: T[], field: string): T | undefined =>
  entries.filter((e) => e.fields.includes(field)).sort((a, b) => a.signed_at.localeCompare(b.signed_at)).at(-1);

/** The last signed entry of each person, in the order they first signed: for lists with several signers. */
export function lastPerPerson<T extends SignedEntry>(entries: T[]): T[] {
  const last = new Map<string, T>();
  for (const e of [...entries].sort((a, b) => a.signed_at.localeCompare(b.signed_at))) last.set(e.staff_id, e);
  return [...last.values()];
}
