"use client";

import { useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import type en from "@/i18n/dictionaries/en.json";
import { buttonLight } from "@/components/attendance/text";
import { inkBox, removePaper } from "@/lib/signature/rules";

type Strings = Pick<(typeof en)["signature"], "draw" | "photo" | "drawHint" | "photoHint" | "canvas" | "choose" | "clear" | "preview" | "previewNone" | "noInk" | "badPhoto">;

const [WIDTH, HEIGHT] = [900, 300];
const [OUT_WIDTH, OUT_HEIGHT] = [600, 220];

/** The ink of a canvas, cut out and at most 600 x 220, as base64 PNG; null when there is no signature on it. */
function cutOut(source: HTMLCanvasElement, photo: boolean): string | null {
  const ctx = source.getContext("2d", { willReadFrequently: true })!;
  const pixels = ctx.getImageData(0, 0, source.width, source.height);
  if (photo) {
    removePaper(pixels);
    ctx.putImageData(pixels, 0, 0);
  }
  const box = inkBox(pixels);
  if (!box) return null;
  const scale = Math.min(1, OUT_WIDTH / box.width, OUT_HEIGHT / box.height);
  const out = document.createElement("canvas");
  out.width = Math.max(48, Math.round(box.width * scale) + 8);
  out.height = Math.max(24, Math.round(box.height * scale) + 8);
  out.getContext("2d")!.drawImage(source, box.x, box.y, box.width, box.height, (out.width - box.width * scale) / 2, (out.height - box.height * scale) / 2, box.width * scale, box.height * scale);
  return out.toDataURL("image/png").split(",")[1];
}

/** Draw a signature, or take it from a photo. Everything happens in the browser; the form sends the small cut-out picture. */
export function SignaturePad({ strings: t }: { strings: Strings }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<"drawn" | "photo">("drawn");
  const [image, setImage] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const start = (next: "drawn" | "photo") => {
    setMode(next);
    setImage("");
    setProblem(null);
    canvas.current?.getContext("2d")?.clearRect(0, 0, WIDTH, HEIGHT);
  };
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * WIDTH, y: ((e.clientY - r.top) / r.height) * HEIGHT };
  };
  const line = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const to = point(e);
    ctx.strokeStyle = "#12284c";
    ctx.lineWidth = 6;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    last.current = to;
  };
  const lift = () => {
    if (!last.current || !canvas.current) return;
    last.current = null;
    setImage(cutOut(canvas.current, false) ?? "");
  };
  const readPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImage("");
    setProblem(null);
    if (!file) return;
    try {
      const picture = await createImageBitmap(file);
      const scale = Math.min(1, 1400 / Math.max(picture.width, picture.height));
      const c = document.createElement("canvas");
      c.width = Math.round(picture.width * scale);
      c.height = Math.round(picture.height * scale);
      c.getContext("2d", { willReadFrequently: true })!.drawImage(picture, 0, 0, c.width, c.height);
      const found = cutOut(c, true);
      if (found) setImage(found);
      else setProblem(t.noInk);
    } catch {
      setProblem(t.badPhoto);
    }
  };
  const tab = (value: "drawn" | "photo", label: string) => (
    <button type="button" aria-pressed={mode === value} onClick={() => start(value)} className={`rounded-full border border-nvs-blue px-4 py-2 text-sm ${mode === value ? "bg-nvs-blue text-white" : ""}`}>
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <input type="hidden" name="image" value={image} />
      <input type="hidden" name="method" value={mode} />
      <div className="flex flex-wrap gap-2">
        {tab("drawn", t.draw)}
        {tab("photo", t.photo)}
      </div>
      {mode === "drawn" ? (
        <>
          <p className="text-sm text-nvs-grey">{t.drawHint}</p>
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label={t.canvas}
            data-testid="signature-canvas"
            className="w-full cursor-crosshair touch-none rounded-lg border border-dashed border-nvs-grey bg-white"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              last.current = point(e);
            }}
            onPointerMove={line}
            onPointerUp={lift}
            onPointerCancel={lift}
          />
          <button type="button" onClick={() => start("drawn")} className={buttonLight}>
            {t.clear}
          </button>
        </>
      ) : (
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-nvs-grey">{t.photoHint}</span>
          {t.choose}
          <input type="file" accept="image/png,image/jpeg" onChange={readPhoto} className="text-sm" />
        </label>
      )}
      {problem && (
        <p role="alert" className="rounded-lg border border-nvs-red p-3 text-sm">
          {problem}
        </p>
      )}
      <div className="text-sm">
        <p className="text-nvs-grey">{t.preview}</p>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser, not a file to optimise
          <img src={`data:image/png;base64,${image}`} alt={t.preview} data-testid="signature-preview" className="mt-1 h-16 max-w-full object-contain" />
        ) : (
          <p className="mt-1">{t.previewNone}</p>
        )}
      </div>
    </div>
  );
}
