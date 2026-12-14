import { unzipSync } from "fflate";

/**
 * Minimal, dependency-light reader for .xlsx files: cell values (text, numbers, booleans and
 * the cached results of formulas) per sheet. Enough for the Annual Setup Workbook; no styles,
 * no formula evaluation. Dates and times arrive as Excel serial numbers.
 */

export type CellValue = string | number | boolean | null;
/** grid[row][col], both 1-based; missing cells are undefined. */
export type Grid = CellValue[][];
export type WorkbookData = Map<string, Grid>;

export class WorkbookReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkbookReadError";
  }
}

/** Largest uncompressed part we accept (protects against zip bombs). */
const MAX_PART_BYTES = 20 * 1024 * 1024;

const decoder = new TextDecoder("utf-8");

export function decodeXml(text: string): string {
  return text
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&(#x[0-9A-Fa-f]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
      if (e === "amp") return "&";
      if (e === "lt") return "<";
      if (e === "gt") return ">";
      if (e === "quot") return '"';
      if (e === "apos") return "'";
      const code = e.startsWith("#x") ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCodePoint(code);
    });
}

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? decodeXml(m[1]) : undefined;
}

/** All text of <t> elements inside a fragment (rich text runs joined). */
function textOf(fragment: string): string {
  let out = "";
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += decodeXml(m[1] ?? "");
  return out;
}

/** "AB12" -> { col: 28, row: 12 } */
export function cellRef(ref: string): { col: number; row: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new WorkbookReadError(`Invalid cell reference ${ref}`);
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col, row: Number(m[2]) };
}

function parseSheet(xml: string, shared: string[]): Grid {
  const grid: Grid = [];
  let fallbackRow = 0;
  for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNo = Number(attr(rowMatch[1], "r") ?? fallbackRow + 1);
    fallbackRow = rowNo;
    let fallbackCol = 0;
    for (const c of (rowMatch[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], "r");
      const col = ref ? cellRef(ref).col : fallbackCol + 1;
      fallbackCol = col;
      const type = attr(c[1], "t");
      const inner = c[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value: CellValue = null;
      if (type === "inlineStr") value = textOf(inner);
      else if (v === undefined) value = null;
      else if (type === "s") value = shared[Number(v)] ?? null;
      else if (type === "str" || type === "e") value = decodeXml(v);
      else if (type === "b") value = v === "1";
      else value = Number(v);
      if (value === "") value = null;
      (grid[rowNo] ??= [])[col] = value;
    }
  }
  return grid;
}

/** Reads every worksheet of an .xlsx file. Throws WorkbookReadError for anything that is not one. */
export function readWorkbook(bytes: Uint8Array): WorkbookData {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) =>
        f.originalSize <= MAX_PART_BYTES &&
        (f.name === "xl/workbook.xml" ||
          f.name === "xl/_rels/workbook.xml.rels" ||
          f.name === "xl/sharedStrings.xml" ||
          /^xl\/worksheets\/[^/]+\.xml$/.test(f.name)),
    });
  } catch {
    throw new WorkbookReadError("The file is not an Excel workbook (.xlsx).");
  }
  const text = (name: string) => (files[name] ? decoder.decode(files[name]) : undefined);
  const workbookXml = text("xl/workbook.xml");
  const relsXml = text("xl/_rels/workbook.xml.rels");
  if (!workbookXml || !relsXml) throw new WorkbookReadError("The file is not an Excel workbook (.xlsx).");

  const targets = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], "Id");
    const target = attr(m[1], "Target");
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }

  const shared: string[] = [];
  const sharedXml = text("xl/sharedStrings.xml");
  if (sharedXml) for (const m of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));

  const data: WorkbookData = new Map();
  for (const m of workbookXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = attr(m[1], "name");
    const rid = attr(m[1], "r:id");
    const path = rid ? targets.get(rid) : undefined;
    const xml = path ? text(path) : undefined;
    if (name && xml) data.set(name, parseSheet(xml, shared));
  }
  return data;
}

/** Excel serial date (1900 system) -> "YYYY-MM-DD". */
export function serialToIsoDate(serial: number): string {
  const ms = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Fraction of a day (or a serial with a time part) -> minutes after midnight, rounded. */
export function serialToMinutes(serial: number): number {
  return Math.round((serial - Math.floor(serial)) * 1440) % 1440;
}
