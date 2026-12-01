/**
 * Units import / export as an Excel file (.xlsx), in the browser, without a library:
 * an .xlsx is a zip of XML files. Reading inflates the first sheet with the browser's
 * DecompressionStream; writing builds an uncompressed zip. CSV and the old JSON still work.
 */

export type SheetUnit = {
  id: string;
  displayId: string;
  type: 1 | 2 | 3;
  model: string;
  status: "available" | "reserved" | "sold";
  surface: number;
  rooms: number;
  floor: number;
  price: number;
  planImage: string;
};

/** Columns of the Excel file, in order (the header row of the downloaded file). */
const COLUMNS = ["Villa", "Type", "Model", "Area (m²)", "Rooms", "Floor", "Price", "Status", "3D ID", "Plan"] as const;

/** Header text → field. Matching ignores case, spaces and signs (English, French, Arabic). */
const ALIASES: Record<keyof SheetUnit, string[]> = {
  displayId: ["villa", "id", "villaid", "displayid", "unit", "unitid", "name", "nom", "ref", "reference", "الفيلا", "رقمالفيلا", "رقم", "الوحدة"],
  id: ["3did", "meshid", "mesh", "3d", "modelid", "objet3d"],
  type: ["type", "النوع"],
  model: ["model", "modele", "النموذج", "الطراز"],
  surface: ["area", "aream", "aream2", "areasqm", "surface", "surfacem", "surfacem2", "sqm", "m2", "المساحة", "المساحةم", "المساحةم2"],
  rooms: ["rooms", "room", "chambres", "pieces", "bedrooms", "الغرف", "عددالغرف"],
  floor: ["floor", "floors", "etage", "etages", "levels", "الطوابق", "الطابق", "الأدوار"],
  price: ["price", "prix", "السعر"],
  status: ["status", "statut", "etat", "الحالة"],
  planImage: ["plan", "planimage", "المخطط"],
};

const norm = (s: string) => s.toLowerCase().replace(/[\s_\-().:²/\\]+/g, "").replace(/[^\p{L}\p{N}]/gu, "");

function fieldOf(header: string): keyof SheetUnit | null {
  const h = norm(header);
  if (!h) return null;
  for (const [field, names] of Object.entries(ALIASES) as [keyof SheetUnit, string[]][]) {
    if (names.includes(h)) return field;
  }
  return null;
}

const num = (v: string) => {
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

function statusOf(v: string): SheetUnit["status"] {
  const s = norm(v);
  if (["reserved", "reserve", "réservé", "محجوز", "محجوزة"].map(norm).includes(s)) return "reserved";
  if (["sold", "vendu", "مباع", "مباعة"].map(norm).includes(s)) return "sold";
  return "available";
}

/** Rows (first row = headers) → units. Rows without a villa name are skipped. */
export function unitsFromRows(rows: string[][]): { units: SheetUnit[]; error: string } {
  const headerAt = rows.findIndex((r) => r.some((c) => fieldOf(c) === "displayId"));
  if (headerAt < 0) return { units: [], error: `The first row must name the columns: ${COLUMNS.join(", ")}.` };
  const fields = rows[headerAt].map(fieldOf);
  const units: SheetUnit[] = [];
  for (const row of rows.slice(headerAt + 1)) {
    const get = (f: keyof SheetUnit) => {
      const i = fields.indexOf(f);
      return i >= 0 ? String(row[i] ?? "").trim() : "";
    };
    const displayId = get("displayId");
    if (!displayId) continue;
    const model = get("model").toUpperCase();
    const typeRaw = num(get("type")) || num(model.charAt(0));
    const type = (typeRaw === 2 || typeRaw === 3 ? typeRaw : 1) as 1 | 2 | 3;
    units.push({
      id: get("id") || displayId,
      displayId,
      type,
      model: /^[123][AB]$/.test(model) ? model : `${type}A`,
      status: statusOf(get("status")),
      surface: num(get("surface")),
      rooms: num(get("rooms")),
      floor: num(get("floor")),
      price: num(get("price")),
      planImage: get("planImage"),
    });
  }
  if (!units.length) return { units, error: "No villas in that file (the Villa column is empty)." };
  return { units, error: "" };
}

// ------------------------------------------------------------------ reading

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** name → file bytes, for the files of a zip we ask for. */
async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const b = new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count && u32(b, p) === 0x02014b50; n++) {
    const method = u16(b, p + 10);
    const size = u32(b, p + 20);
    const nameLen = u16(b, p + 28);
    const extraLen = u16(b, p + 30);
    const commentLen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const raw = b.subarray(start, start + size);
    out.set(name, method === 0 ? raw : await inflate(raw));
  }
  return out;
}

const tags = (el: Document | Element, name: string) => Array.from(el.getElementsByTagNameNS("*", name));

function colIndex(ref: string) {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function rowsFromXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/i.test(n));
  const xml = (name: string) => {
    const f = [...files.keys()].find((k) => k.toLowerCase() === name.toLowerCase());
    return f ? new DOMParser().parseFromString(new TextDecoder().decode(files.get(f)), "application/xml") : null;
  };
  // first sheet of the workbook (by its order in workbook.xml)
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = xml("xl/workbook.xml");
  const rels = xml("xl/_rels/workbook.xml.rels");
  const firstId = wb && tags(wb, "sheet")[0]?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const target = firstId && rels ? tags(rels, "Relationship").find((r) => r.getAttribute("Id") === firstId)?.getAttribute("Target") : null;
  if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  const sheet = xml(sheetPath) ?? xml("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("no sheet");

  const sst = xml("xl/sharedStrings.xml");
  const shared = sst ? tags(sst, "si").map((si) => tags(si, "t").map((t) => t.textContent ?? "").join("")) : [];

  const rows: string[][] = [];
  for (const r of tags(sheet, "row")) {
    const row: string[] = [];
    for (const c of tags(r, "c")) {
      const t = c.getAttribute("t");
      const v = tags(c, "v")[0]?.textContent ?? "";
      let text = v;
      if (t === "s") text = shared[Number(v)] ?? "";
      else if (t === "inlineStr") text = tags(c, "t").map((x) => x.textContent ?? "").join("");
      else if (t === "b") text = v === "1" ? "TRUE" : "FALSE";
      const ref = c.getAttribute("r");
      row[ref ? colIndex(ref) : row.length] = text;
    }
    rows.push(Array.from(row, (x) => x ?? ""));
  }
  return rows;
}

function rowsFromCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** Reads an Excel (.xlsx), CSV or the old units.json file. */
export async function readUnitsFile(file: File): Promise<{ units: SheetUnit[]; error: string }> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".json")) {
      const parsed = JSON.parse(await file.text()) as { units?: unknown } | unknown[];
      const list = Array.isArray(parsed) ? parsed : Array.isArray((parsed as { units?: unknown }).units) ? (parsed as { units: unknown[] }).units : [];
      return list.length ? { units: list as SheetUnit[], error: "" } : { units: [], error: "No units in that file" };
    }
    if (name.endsWith(".csv") || name.endsWith(".txt")) return unitsFromRows(rowsFromCsv((await file.text()).replace(/^﻿/, "")));
    if (name.endsWith(".xls")) return { units: [], error: "Old .xls file: in Excel choose File → Save As → Excel Workbook (.xlsx), then import it." };
    return unitsFromRows(await rowsFromXlsx(await file.arrayBuffer()));
  } catch {
    return { units: [], error: "Could not read that file. Use an Excel file (.xlsx)." };
  }
}

// ------------------------------------------------------------------ writing

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Zip without compression (Excel opens it like any .xlsx). */
function zip(files: { name: string; text: string }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = crc32(data);
    const head = new Uint8Array(30 + name.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); // UTF-8 names
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    head.set(name, 30);
    const cd = new Uint8Array(46 + name.length);
    const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    cd.set(name, 46);
    parts.push(head, data);
    central.push(cd);
    offset += head.length + data.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end] as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function colName(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** The units as an .xlsx file (header row + one row per villa). With no units: a one-row example. */
export function unitsToXlsx(units: SheetUnit[]): Blob {
  const list: SheetUnit[] = units.length
    ? units
    : [{ id: "", displayId: "T1-001", type: 1, model: "1A", status: "available", surface: 200, rooms: 4, floor: 2, price: 280000, planImage: "" }];
  const cell = (r: number, c: number, v: string | number, style = 0) =>
    typeof v === "number"
      ? `<c r="${colName(c)}${r}"${style ? ` s="${style}"` : ""}><v>${v}</v></c>`
      : `<c r="${colName(c)}${r}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t>${esc(v)}</t></is></c>`;
  const header = `<row r="1">${COLUMNS.map((h, i) => cell(1, i, h, 1)).join("")}</row>`;
  const body = list
    .map((u, i) => {
      const r = i + 2;
      const vals: (string | number)[] = [u.displayId, u.type, u.model, u.surface, u.rooms, u.floor, u.price, u.status, u.id === u.displayId ? "" : u.id, u.planImage || ""];
      return `<row r="${r}">${vals.map((v, c) => cell(r, c, v)).join("")}</row>`;
    })
    .join("");
  const widths = [14, 8, 9, 11, 9, 9, 12, 12, 24, 30].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${header}${body}</sheetData><dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="H2:H5000"><formula1>"available,reserved,sold"</formula1></dataValidation></dataValidations></worksheet>`;
  return zip([
    {
      name: "[Content_Types].xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Villas" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: "xl/styles.xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    },
    { name: "xl/worksheets/sheet1.xml", text: sheet },
  ]);
}
