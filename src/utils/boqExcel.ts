import JSZip from 'jszip';
import { RATE_COVERS } from './studioPricing';

/** One BOQ line as exported. `area` is the room or zone when the BOQ has one; otherwise leave it empty. */
export interface BOQExcelLine {
  sno: number;
  category: string;
  area?: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  remark?: string;
}

const HEADER = ['S.No', 'Category', 'Room / area', 'Description', 'Qty', 'Unit', 'Rate (₹) — editable', 'Amount (₹)', 'Remark'];
const COL_WIDTHS = [6, 16, 16, 44, 10, 8, 18, 16, 28];
const STYLE_NORMAL = 0;
const STYLE_BOLD = 1;

const xmlEscape = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const colLetter = (index: number): string => String.fromCharCode(65 + index); // 0 → A

type Cell =
  | { kind: 'text'; value: string; style?: number }
  | { kind: 'number'; value: number; style?: number }
  | { kind: 'formula'; formula: string; value: number; style?: number };

function cellXml(ref: string, cell: Cell): string {
  switch (cell.kind) {
    case 'text': {
      const s = cell.style ? ` s="${cell.style}"` : '';
      return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xmlEscape(cell.value)}</t></is></c>`;
    }
    case 'number': {
      const s = cell.style ? ` s="${cell.style}"` : '';
      return `<c r="${ref}"${s}><v>${cell.value}</v></c>`;
    }
    case 'formula': {
      const s = cell.style ? ` s="${cell.style}"` : '';
      return `<c r="${ref}"${s}><f>${xmlEscape(cell.formula)}</f><v>${cell.value}</v></c>`;
    }
  }
}

/**
 * Exports any BOQ as an Excel workbook, written directly as .xlsx (no spreadsheet library).
 * Quantity and Rate are plain values the user can edit; Amount is a live formula (Qty × Rate) and the
 * total is a SUM over the Amount column, so editing a rate in Excel recalculates the line and the total.
 */
export async function downloadBOQExcel(
  lines: BOQExcelLine[],
  fileName: string,
  sheetName = 'BOQ',
  /** Optional contingency added on top of the lines, e.g. 0.03 for 3%. Written as a formula on the line total. */
  contingency?: { pct: number; label: string },
  /** What the prices are, on its own line under the total. */
  priceNote?: string,
): Promise<void> {
  const rows: Cell[][] = [];
  rows.push(HEADER.map((h) => ({ kind: 'text', value: h, style: STYLE_BOLD }) as Cell));

  const first = 2;
  lines.forEach((l, i) => {
    const r = first + i;
    rows.push([
      { kind: 'number', value: l.sno },
      { kind: 'text', value: l.category },
      { kind: 'text', value: l.area ?? '' },
      { kind: 'text', value: l.description },
      { kind: 'number', value: l.quantity },
      { kind: 'text', value: l.unit },
      { kind: 'number', value: l.rate },
      { kind: 'formula', formula: `E${r}*G${r}`, value: l.amount },
      { kind: 'text', value: l.remark ?? '' },
    ]);
  });

  const last = first + lines.length - 1;
  let grand = lines.reduce((s, l) => s + l.amount, 0);
  let sumEnd = last;
  if (contingency) {
    const contRow = last + 1;
    const contAmount = Math.round(grand * contingency.pct);
    const blank: Cell[] = HEADER.map(() => ({ kind: 'text', value: '' }) as Cell);
    blank[1] = { kind: 'text', value: 'Contingency' };
    blank[3] = { kind: 'text', value: contingency.label };
    blank[7] = { kind: 'formula', formula: `SUM(H${first}:H${last})*${contingency.pct}`, value: contAmount };
    rows.push(blank);
    grand += contAmount;
    sumEnd = contRow;
  }
  const totalRow = rows.length + 1;
  const totalCells: Cell[] = HEADER.map(() => ({ kind: 'text', value: '' }) as Cell);
  totalCells[3] = { kind: 'text', value: 'Total', style: STYLE_BOLD };
  totalCells[7] = { kind: 'formula', formula: `SUM(H${first}:H${sumEnd})`, value: grand, style: STYLE_BOLD };
  rows.push(totalCells);
  if (priceNote) rows.push(HEADER.map((_, i) => ({ kind: 'text', value: i === 3 ? priceNote : '' }) as Cell));

  const sheetRows = rows
    .map((cells, ri) => {
      const r = ri + 1;
      const xml = cells
        .map((c, ci) => (c.kind === 'text' && c.value === '' ? '' : cellXml(`${colLetter(ci)}${r}`, c)))
        .join('');
      return `<row r="${r}">${xml}</row>`;
    })
    .join('');
  const lastCol = colLetter(HEADER.length - 1);
  const cols = COL_WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:${lastCol}${rows.length}"/>` +
    `<cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;

  const safeName = sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'BOQ';
  const zip = new JSZip();
  const put = (name: string, data: string) => zip.file(name, data, { createFolders: false });
  put('[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `</Types>`,
  );
  put('_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
  );
  put('xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="${xmlEscape(safeName)}" sheetId="1" r:id="rId1"/></sheets>` +
      `<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
  );
  put('xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`,
  );
  put('xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
      `</styleSheet>`,
  );
  put('xl/worksheets/sheet1.xml', sheetXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** The building BOQ as a workbook, the same file from every screen that offers it. */
export const downloadBuildingBOQ = (boq: { lineItems: BOQExcelLine[]; pricing?: { priceYear?: number } }) =>
  downloadBOQExcel(
    boq.lineItems.map((li) => ({ sno: li.sno, category: li.category, description: li.description, quantity: li.quantity, unit: li.unit, rate: li.rate, amount: li.amount, remark: li.remark })),
    'neevv-building-boq.xlsx', 'Building BOQ', { pct: 0.03, label: '3% contingency (as in the app total)' },
    boq.pricing?.priceYear ? `Prices for ${boq.pricing.priceYear}. ${RATE_COVERS}` : undefined,
  );
