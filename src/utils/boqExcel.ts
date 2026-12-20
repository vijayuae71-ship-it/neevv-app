import * as XLSX from 'xlsx';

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

/**
 * Exports any BOQ as an Excel workbook. Quantity and Rate are plain values the user can edit;
 * Amount is a live formula (Qty × Rate) and the total is a SUM over the Amount column, so editing
 * a rate in Excel recalculates the line and the total.
 */
export function downloadBOQExcel(
  lines: BOQExcelLine[],
  fileName: string,
  sheetName = 'BOQ',
  /** Optional contingency added on top of the lines, e.g. 0.03 for 3%. Written as a formula on the line total. */
  contingency?: { pct: number; label: string },
): void {
  const header = ['S.No', 'Category', 'Room / area', 'Description', 'Qty', 'Unit', 'Rate (₹) — editable', 'Amount (₹)', 'Remark'];
  const aoa: (string | number)[][] = [
    header,
    ...lines.map((l) => [l.sno, l.category, l.area ?? '', l.description, l.quantity, l.unit, l.rate, 0, l.remark ?? '']),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const first = 2;
  const last = lines.length + 1;

  lines.forEach((l, i) => {
    const r = first + i;
    ws[`H${r}`] = { t: 'n', f: `E${r}*G${r}`, v: l.amount };
  });

  let sumEnd = last;
  let grand = lines.reduce((s, l) => s + l.amount, 0);
  let totalRow = last + 1;
  if (contingency) {
    const contRow = last + 1;
    const contAmount = Math.round(grand * contingency.pct);
    ws[`A${contRow}`] = { t: 's', v: '' };
    ws[`B${contRow}`] = { t: 's', v: 'Contingency' };
    ws[`D${contRow}`] = { t: 's', v: contingency.label };
    ws[`H${contRow}`] = { t: 'n', f: `SUM(H${first}:H${last})*${contingency.pct}`, v: contAmount };
    grand += contAmount;
    sumEnd = contRow;
    totalRow = contRow + 1;
  }
  ws[`D${totalRow}`] = { t: 's', v: 'Total' };
  ws[`H${totalRow}`] = { t: 'n', f: `SUM(H${first}:H${sumEnd})`, v: grand };

  ws['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 16 }, { wch: 44 }, { wch: 10 }, { wch: 8 }, { wch: 18 }, { wch: 16 }, { wch: 28 }];
  ws['!ref'] = `A1:I${totalRow}`;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, fileName);
}
