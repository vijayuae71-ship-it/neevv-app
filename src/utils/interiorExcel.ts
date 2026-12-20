import * as XLSX from 'xlsx';
import { InteriorBOQItem } from '../types';

/**
 * Exports the interior BOQ as an Excel workbook. Quantity and Rate are plain values the user can edit;
 * Amount is a live formula (Qty × Rate) and the total is a SUM over the Amount column, so editing a
 * rate in Excel recalculates the line and the total.
 */
export function downloadInteriorBOQExcel(items: InteriorBOQItem[], fileName = 'interior-boq.xlsx'): void {
  const header = ['S.No', 'Category', 'Room', 'Description', 'Qty', 'Unit', 'Rate (₹) — editable', 'Amount (₹)'];
  const rows: (string | number)[][] = items.map((it) => [it.sno, it.category, it.room, it.description, it.quantity, it.unit, it.rate, 0]);
  const aoa: (string | number | null)[][] = [header, ...rows];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const first = 2;
  const last = items.length + 1;

  items.forEach((it, i) => {
    const r = first + i; // Excel row number (1-based, header on row 1)
    const addr = `H${r}`;
    ws[addr] = { t: 'n', f: `E${r}*G${r}`, v: it.amount };
  });

  const totalRow = last + 1;
  const totalAmount = items.reduce((s, it) => s + it.amount, 0);
  ws[`D${totalRow}`] = { t: 's', v: 'Total' };
  ws[`H${totalRow}`] = { t: 'n', f: `SUM(H${first}:H${last})`, v: totalAmount };

  ws['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 18 }, { wch: 44 }, { wch: 10 }, { wch: 8 }, { wch: 18 }, { wch: 16 }];
  ws['!ref'] = `A1:H${totalRow}`;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Interior BOQ');
  XLSX.writeFile(wb, fileName);
}
