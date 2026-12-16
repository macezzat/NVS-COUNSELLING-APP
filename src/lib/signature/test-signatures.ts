/**
 * INVENTED signatures for the test staff of the development project: a wavy line drawn from the name, as a
 * PNG. Used by the access-rule and end-to-end tests through the app's own sign-up, never on the pilot.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { zlibSync } from "fflate";
import type { Database } from "@/lib/supabase/types";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b: Uint8Array) => (b.reduce((c, x) => crcTable[(c ^ x) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(data, 8);
  v.setUint32(data.length + 8, crc(out.subarray(4, data.length + 8)));
  return out;
}

/** A transparent PNG, 300 x 100, with a navy line whose shape depends on the name. */
export function inventedSignature(name: string): Uint8Array {
  const [w, h] = [300, 100];
  const raw = new Uint8Array((w * 4 + 1) * h);
  const seed = [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
  const [a, b, c] = [0.05 + (seed % 7) / 100, 0.11 + (seed % 11) / 120, seed % 6];
  const dot = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const [px, py] = [Math.round(x) + dx, Math.round(y) + dy];
        if (px >= 0 && px < w && py >= 0 && py < h && dx * dx + dy * dy <= 5) raw.set([0x12, 0x28, 0x4c, 255], py * (w * 4 + 1) + 1 + px * 4);
      }
  };
  for (let t = 0; t < 2600; t++) {
    const x = 12 + t / 9.6;
    dot(x + 7 * Math.sin(x * b * 1.7), 50 + 26 * Math.sin(x * a + c) * Math.cos(x * 0.013) + 13 * Math.sin(x * b * 2.1));
  }
  const header = new Uint8Array(13);
  const v = new DataView(header.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  header.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", zlibSync(raw)), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

/** Signs up the person signed in with this client when a signature or a text is missing. */
export async function ensureSignedUp(client: SupabaseClient<Database>, name: string): Promise<void> {
  const { data, error } = await client.rpc("signature_state");
  if (error) throw new Error(`${name}: ${error.message}`);
  const state = data[0];
  if (!state || (state.has_signature && !state.due.length)) return;
  const image = state.has_signature ? null : Buffer.from(inventedSignature(name)).toString("base64");
  const { error: failed } = await client.rpc("sign_up", { p_image: image, p_method: image && "drawn", p_texts: state.due, p_language: "en" });
  if (failed) throw new Error(`${name}: ${failed.message}`);
}
