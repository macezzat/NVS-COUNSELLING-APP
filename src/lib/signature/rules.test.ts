import { describe, expect, it } from "vitest";
import { checkSignature, inkBox, lastPerPerson, pngSize, removePaper, signedField, type Pixels, type SignedEntry } from "./rules";

const png = (width: number, height: number, length = 100) => {
  const b = new Uint8Array(length);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
};

describe("the signature picture", () => {
  it("reads the size of a PNG and refuses other files", () => {
    expect(pngSize(png(300, 120))).toEqual({ width: 300, height: 120 });
    expect(checkSignature(new TextEncoder().encode("<svg onload=alert(1)>".padEnd(60)))).toBe("image_type");
    expect(checkSignature(new Uint8Array([0xff, 0xd8, 0xff]))).toBe("image_type");
  });
  it("accepts sizes up to the limits only", () => {
    expect(checkSignature(png(1200, 600))).toBeNull();
    expect(checkSignature(png(1201, 600))).toBe("image_size");
    expect(checkSignature(png(39, 100))).toBe("image_size");
    expect(checkSignature(png(300, 100, 200 * 1024))).toBeNull();
    expect(checkSignature(png(300, 100, 200 * 1024 + 1))).toBe("image_size");
  });
});

/** Paper that gets darker to the right (a shadow), with a line of ink. */
const photo = (ink: boolean): Pixels => {
  const [width, height] = [240, 80];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const paper = 240 - x * 0.5;
      const v = ink && y >= 38 && y < 42 && x >= 50 && x < 200 ? paper * 0.25 : paper;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  return { data, width, height };
};

describe("taking the paper away", () => {
  it("keeps the ink and drops a shadow", () => {
    const p = photo(true);
    removePaper(p);
    expect(inkBox(p)).toEqual({ x: 50, y: 38, width: 150, height: 4 });
  });
  it("finds nothing on blank paper", () => {
    const p = photo(false);
    removePaper(p);
    expect(inkBox(p)).toBeNull();
  });
  it("does not take a dot for a signature", () => {
    const p: Pixels = { data: new Uint8ClampedArray(100 * 100 * 4), width: 100, height: 100 };
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) p.data[(y * 100 + x) * 4 + 3] = 255;
    expect(inkBox(p)).toBeNull();
  });
});

describe("signatures of a form", () => {
  const e = (staff_id: string, signed_at: string, fields: string[]): SignedEntry => ({ entity_id: "r", staff_id, signature_id: staff_id, signed_at, fields });
  const list = [e("a", "2026-12-16T05:00", ["completed_at"]), e("b", "2026-12-16T06:00", ["completed_at"]), e("a", "2026-12-16T07:00", ["confirmed_at"])];
  it("takes the last person who wrote the field", () => {
    expect(signedField(list, "completed_at")?.staff_id).toBe("b");
    expect(signedField(list, "hr_at")).toBeUndefined();
  });
  it("shows each person once with the last time", () => {
    expect(lastPerPerson(list).map((x) => [x.staff_id, x.signed_at.slice(11)])).toEqual([["a", "07:00"], ["b", "06:00"]]);
  });
});
