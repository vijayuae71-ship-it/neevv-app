import React from 'react';

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** An estimate, 10% either side. */
export const rupeeRange = (n: number) => `₹${Math.round(n * 0.9).toLocaleString('en-IN')} – ${Math.round(n * 1.1).toLocaleString('en-IN')}`;
const PER: Record<string, string> = { LS: 'lump sum', nos: 'each', sqft: 'per sq ft', rft: 'per running foot', Rmt: 'per running metre', MT: 'per tonne', points: 'per point' };
const UNIT: Record<string, string> = { nos: '', sqft: 'sq ft', rft: 'ft', Rmt: 'm' };
const perUnit = (unit: string) => PER[unit] ?? `per ${unit}`;

/** A block of a neevv studio screen, with a line under it. */
export const Block = ({ title, note, children }: { title?: string; note?: React.ReactNode; children: React.ReactNode }) => (
  <section className="border-b border-studio-ink px-4 py-6 md:px-7">
    {title && <h2 className="!text-[21px] font-bold !tracking-[-0.01em]">{title}</h2>}
    {note && <p className="mt-1 max-w-[72ch] text-[15px] text-studio-body">{note}</p>}
    <div className={title || note ? 'mt-3' : ''}>{children}</div>
  </section>
);

export interface FactRow { label: string; value: React.ReactNode; note?: string; /** 0 to 1: draws a thin bar under the row */ share?: number; strong?: boolean }
/** A name on the left, a figure on the right, one per line. */
export const Facts = ({ rows }: { rows: FactRow[] }) => (
  <dl className="max-w-[760px]">
    {rows.map((r) => (
      <div key={r.label} className={`border-t py-2.5 ${r.strong ? 'border-studio-ink font-bold' : 'border-studio-line'}`}>
        <div className="flex items-baseline justify-between gap-5"><dt className="min-w-0">{r.label}</dt><dd className="shrink-0 text-right font-semibold tabular-nums">{r.value}</dd></div>
        {r.note && <p className="text-[15px] text-studio-body">{r.note}</p>}
        {r.share !== undefined && <div aria-hidden className="mt-2 h-[3px] bg-studio-line"><div className="h-full bg-studio-brand" style={{ width: `${Math.max(0.5, r.share * 100)}%` }} /></div>}
      </div>
    ))}
  </dl>
);

/** A group that opens and closes, with its total: the same as on Rates. */
export const Fold = ({ title, note, sum, open, children }: { title: string; note?: string; sum?: string; open?: boolean; children: React.ReactNode }) => (
  <details open={open} className="group border-b border-studio-ink">
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 hover:text-studio-brand md:px-7 [&::-webkit-details-marker]:hidden">
      <span className="min-w-0"><b className="text-[19px]">{title}</b>{note && <span className="block text-[15px] text-studio-body">{note}</span>}</span>
      <span className="flex shrink-0 items-center gap-3 tabular-nums">{sum && <b>{sum}</b>}<span aria-hidden className="w-10 text-right text-[15px] underline underline-offset-4"><span className="group-open:hidden">Open</span><span className="hidden group-open:inline">Close</span></span></span>
    </summary>
    <div className="px-4 pb-5 md:px-7">{children}</div>
  </details>
);

export interface CostItem { name: string; quantity: number; unit: string; rate: number; amount: number; note?: string }
/** Quantity, rate and amount of each item. On a phone the quantity and the rate sit under the name. */
export const CostItems = ({ items }: { items: CostItem[] }) => (
  <>
    <div aria-hidden className="hidden grid-cols-[1fr_140px_150px_130px] gap-x-6 pb-2 text-[15px] text-studio-body md:grid"><span>Item</span><span className="text-right">Quantity</span><span className="text-right">Rate</span><span className="text-right">Amount</span></div>
    <ul>
      {items.map((it, i) => {
        const quantity = it.unit === 'LS' ? 'Lump sum' : `${it.quantity.toLocaleString('en-IN')} ${UNIT[it.unit] ?? it.unit}`.trim(), rate = `${rupees(it.rate)} ${perUnit(it.unit)}`;
        return (
          <li key={i} className="grid grid-cols-[1fr_auto] gap-x-5 border-t border-studio-line py-2.5 tabular-nums md:grid-cols-[1fr_140px_150px_130px] md:gap-x-6">
            <span className="min-w-0 break-words"><b className="font-semibold">{it.name}</b>
              <span className="block text-[15px] text-studio-body md:hidden">{it.unit === 'LS' ? 'Lump sum' : `${quantity} at ${rate}`}</span>
              {it.note && <span className="block text-[15px] text-studio-body">{it.note}</span>}</span>
            <span className="hidden text-right md:block">{quantity}</span>
            <span className="hidden text-right md:block">{it.unit === 'LS' ? '' : rate}</span>
            <span className="text-right font-semibold">{rupees(it.amount)}</span>
          </li>
        );
      })}
    </ul>
  </>
);
