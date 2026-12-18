import { crc32, deflateRawSync } from "node:zlib";

/**
 * A small Excel (.xlsx) writer: sheets of rows with a styled header row, frozen header,
 * filters, column widths, number formats and links. An .xlsx file is a zip of XML files;
 * this builds both with Node alone (no dependency). SERVER ONLY.
 */

export type CellFormat = "text" | "int" | "decimal" | "money" | "percent" | "date";
export type CellStyle = "title" | "subtitle" | "bold" | "muted" | "indent1" | "indent2";
export type CellValue = string | number | boolean | Date | null | undefined;
/** A plain value, or a value with a link and/or a style for this one cell. */
export type Cell = CellValue | { v: CellValue; link?: string; style?: CellStyle; format?: CellFormat };

export type Column = { header: string; width?: number; format?: CellFormat };

export type Sheet = {
  name: string;
  /** With columns: a header row, frozen, with filters. Without: free-form rows (e.g. a summary). */
  columns?: Column[];
  /** Widths for a free-form sheet. */
  widths?: number[];
  rows: Cell[][];
};

// ---- styles ---------------------------------------------------------------------
// Fonts: 0 normal · 1 bold · 2 header (bold white) · 3 link · 4 title · 5 muted · 6 subtitle
// Each cell style (xf) below is referenced by its index.

const XF = {
  default: 0,
  header: 1,
  int: 2,
  decimal: 3,
  money: 4,
  percent: 5,
  date: 6,
  link: 7,
  title: 8,
  subtitle: 9,
  bold: 10,
  muted: 11,
  indent1: 12,
  indent2: 13,
  boldInt: 14,
  boldMoney: 15,
} as const;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/><numFmt numFmtId="166" formatCode="#,##0.0#"/></numFmts>
<fonts count="7">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><u/><sz val="11"/><color rgb="FF1D4D43"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF10302A"/><name val="Calibri"/><family val="2"/></font>
<font><sz val="10"/><color rgb="FF6B7C77"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="12"/><color rgb="FF1D4D43"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D4D43"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="16">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment indent="2"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment indent="4"/></xf>
<xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// ---- cells ----------------------------------------------------------------------

const esc = (s: string) =>
  s
    // characters XML 1.0 does not allow
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Column letters: 0 → A, 25 → Z, 26 → AA. */
export function col_name(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Excel stores dates as days since 1899-12-30. */
const excel_date = (d: Date) => d.getTime() / 86_400_000 + 25569;

function style_index(value: CellValue, format: CellFormat | undefined, style: CellStyle | undefined, link: boolean): number {
  if (link) return XF.link;
  if (style === "bold" && typeof value === "number") return format === "money" ? XF.boldMoney : XF.boldInt;
  if (style) return XF[style];
  if (value instanceof Date) return XF.date;
  if (typeof value === "number") return format && format !== "text" ? XF[format] : Number.isInteger(value) ? XF.int : XF.decimal;
  return XF.default;
}

function cell_xml(ref: string, cell: Cell, format: CellFormat | undefined, links: { ref: string; url: string }[]): string {
  const o = cell !== null && typeof cell === "object" && !(cell instanceof Date) ? cell : { v: cell as CellValue };
  const v = o.v;
  const url = "link" in o && o.link && /^(https?:|mailto:)/i.test(o.link) ? o.link : undefined;
  if (url) links.push({ ref, url });
  if (v === null || v === undefined || v === "") {
    const s = "style" in o && o.style ? XF[o.style] : 0;
    return s ? `<c r="${ref}" s="${s}"/>` : "";
  }
  const s = style_index(v, ("format" in o && o.format) || format, "style" in o ? o.style : undefined, Boolean(url));
  const s_attr = s ? ` s="${s}"` : "";
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${s_attr}><v>${v}</v></c>` : "";
  if (typeof v === "boolean") return `<c r="${ref}"${s_attr} t="b"><v>${v ? 1 : 0}</v></c>`;
  if (v instanceof Date) return `<c r="${ref}"${s_attr}><v>${excel_date(v)}</v></c>`;
  // Excel allows 32,767 characters in a cell.
  return `<c r="${ref}"${s_attr} t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32_000))}</t></is></c>`;
}

function sheet_xml(sheet: Sheet): { xml: string; links: { ref: string; url: string }[] } {
  const links: { ref: string; url: string }[] = [];
  const cols = sheet.columns;
  const rows: Cell[][] = cols ? [cols.map((c) => ({ v: c.header })), ...sheet.rows] : sheet.rows;
  const width = Math.max(1, cols?.length ?? 0, ...rows.map((r) => r.length));

  const body = rows
    .map((row, r) => {
      const is_header = cols && r === 0;
      const cells = row
        .map((cell, c) => {
          const ref = `${col_name(c)}${r + 1}`;
          if (is_header) return `<c r="${ref}" s="${XF.header}" t="inlineStr"><is><t>${esc(String((cell as { v: string }).v))}</t></is></c>`;
          return cell_xml(ref, cell, cols?.[c]?.format, links);
        })
        .join("");
      return `<row r="${r + 1}"${is_header ? ' ht="22" customHeight="1"' : ""}>${cells}</row>`;
    })
    .join("");

  const widths = cols ? cols.map((c) => c.width ?? 14) : (sheet.widths ?? []);
  const cols_xml = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const view = cols
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>`;
  const last = `${col_name(width - 1)}${Math.max(1, rows.length)}`;
  const filter = cols && sheet.rows.length ? `<autoFilter ref="A1:${last}"/>` : "";
  const hyperlinks = links.length
    ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join("")}</hyperlinks>`
    : "";

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<dimension ref="A1:${last}"/>${view}<sheetFormatPr defaultRowHeight="15"/>${cols_xml}<sheetData>${body}</sheetData>${filter}${hyperlinks}` +
    `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
  return { xml, links };
}

/** Sheet names: at most 31 characters, none of []:*?/\ and unique. */
function sheet_names(sheets: Sheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((s, i) => {
    const base = s.name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || `Sheet${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 28)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** Builds the .xlsx file. */
export function build_xlsx(sheets: Sheet[], meta: { title?: string; creator?: string } = {}): Buffer {
  const names = sheet_names(sheets);
  const files: { name: string; data: string }[] = [];
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  files.push({
    name: "[Content_Types].xml",
    data:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
      `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
      names
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("") +
      `</Types>`,
  });
  files.push({
    name: "_rels/.rels",
    data:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
      `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
      `</Relationships>`,
  });
  files.push({
    name: "docProps/core.xml",
    data:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${esc(meta.title ?? "")}</dc:title><dc:creator>${esc(meta.creator ?? "")}</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  });
  files.push({
    name: "docProps/app.xml",
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${esc(meta.creator ?? "")}</Application></Properties>`,
  });

  const filters: string[] = [];
  sheets.forEach((sheet, i) => {
    const { xml, links } = sheet_xml(sheet);
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: xml });
    if (links.length) {
      files.push({
        name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
        data:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          links
            .map(
              (l, n) =>
                `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(l.url)}" TargetMode="External"/>`,
            )
            .join("") +
          `</Relationships>`,
      });
    }
    if (sheet.columns && sheet.rows.length) {
      const last = `$${col_name(sheet.columns.length - 1)}$${sheet.rows.length + 1}`;
      filters.push(
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(names[i].replace(/'/g, "''"))}'!$A$1:${last}</definedName>`,
      );
    }
  });

  files.push({
    name: "xl/workbook.xml",
    data:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000"/></bookViews><sheets>` +
      names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      `</sheets>${filters.length ? `<definedNames>${filters.join("")}</definedNames>` : ""}</workbook>`,
  });
  files.push({
    name: "xl/_rels/workbook.xml.rels",
    data:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      names
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("") +
      `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`,
  });
  files.push({ name: "xl/styles.xml", data: STYLES_XML });

  return zip(files.map((f) => ({ name: f.name, data: Buffer.from(f.data, "utf8") })));
}

// ---- zip ------------------------------------------------------------------------

/** A plain zip archive (deflate), enough for Office files. */
export function zip(files: { name: string; data: Buffer }[]): Buffer {
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const packed = deflateRawSync(f.data);
    const crc = crc32(f.data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, packed);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // made by
    entry.writeUInt16LE(20, 6); // version needed
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(f.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);

    offset += local.length + name.length + packed.length;
  }

  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}
