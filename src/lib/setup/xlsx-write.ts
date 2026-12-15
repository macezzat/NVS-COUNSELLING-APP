import { strToU8, zipSync } from "fflate";

/**
 * Minimal .xlsx writer on fflate (no Excel library): text and numbers, a few fixed styles,
 * column widths, frozen heading rows and drop-down lists. Enough for the workbooks the app
 * hands out (for example 00-FRM-06); the reader is ./xlsx.ts.
 */

/** Fixed cell styles (index into cellXfs below). */
export const STYLE = {
  normal: 0,
  title: 1,
  heading: 2,
  /** Cells people type in: blue text on light yellow (NVS workbook convention). */
  input: 3,
  note: 4,
} as const;
export type Style = (typeof STYLE)[keyof typeof STYLE];

export type WriteValue = string | number | null | undefined;
export interface WriteCell {
  value: WriteValue;
  style?: Style;
}

export interface WriteSheet {
  name: string;
  /** rows[r][c], 0-based; a plain value has the normal style. */
  rows: (WriteValue | WriteCell)[][];
  /** Column widths in characters, by column (0-based). */
  widths?: number[];
  /** Rows kept in view at the top when scrolling. */
  freezeRows?: number;
  /** Drop-down lists: range such as "D5:D1004" and a formula such as "Lists!$A$2:$A$40". */
  lists?: { range: string; formula: string }[];
  /** Ranges styled as input cells even when empty, e.g. "A5:T1004". */
  inputRanges?: string[];
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function colName(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function parseRef(ref: string) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new Error(`Invalid cell reference ${ref}`);
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col, row: Number(m[2]) };
}

function cellXml(ref: string, cell: WriteCell): string {
  const s = cell.style ? ` s="${cell.style}"` : "";
  const v = cell.value;
  if (v === null || v === undefined || v === "") return cell.style ? `<c r="${ref}"${s}/>` : "";
  if (typeof v === "number") return `<c r="${ref}"${s}><v>${v}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

function sheetXml(sheet: WriteSheet): string {
  // Cells by row, then column (1-based); input ranges first, values on top.
  const grid = new Map<number, Map<number, WriteCell>>();
  const put = (r: number, c: number, cell: WriteCell) => {
    if (!grid.has(r)) grid.set(r, new Map());
    grid.get(r)!.set(c, cell);
  };
  for (const range of sheet.inputRanges ?? []) {
    const [a, b] = range.split(":").map(parseRef);
    for (let r = a.row; r <= b.row; r++) for (let c = a.col; c <= b.col; c++) put(r, c, { value: null, style: STYLE.input });
  }
  sheet.rows.forEach((cells, i) =>
    cells.forEach((v, j) => {
      const cell: WriteCell = v !== null && typeof v === "object" ? v : { value: v };
      const under = grid.get(i + 1)?.get(j + 1);
      put(i + 1, j + 1, { value: cell.value, style: cell.style ?? under?.style });
    }),
  );
  const rows = [...grid.keys()]
    .sort((a, b) => a - b)
    .map((r) => {
      const cols = grid.get(r)!;
      const cs = [...cols.keys()]
        .sort((a, b) => a - b)
        .map((c) => cellXml(`${colName(c)}${r}`, cols.get(c)!))
        .join("");
      return `<row r="${r}">${cs}</row>`;
    })
    .join("");
  const views = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : "";
  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const lists = sheet.lists?.length
    ? `<dataValidations count="${sheet.lists.length}">${sheet.lists
        .map(
          (l) =>
            `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${l.range}"><formula1>${esc(l.formula)}</formula1></dataValidation>`,
        )
        .join("")}</dataValidations>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${views}${cols}<sheetData>${rows}</sheetData>${lists}</worksheet>`;
}

// Fonts: 0 normal, 1 bold large navy, 2 bold white, 3 blue, 4 grey italic.
// Fills: 0 none, 1 gray125 (required), 2 navy, 3 light yellow.
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF12284C"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF0000FF"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12284C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF9DB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="49" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`;

/** Builds the .xlsx file. */
export function writeWorkbook(sheets: WriteSheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
        .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s))));
  return zipSync(files);
}
