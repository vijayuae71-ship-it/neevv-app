'use client';

import React, { useEffect, useState } from 'react';
import { Check, Lock, Menu, X } from 'lucide-react';

export type NavItem = {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** done: finished; current: where you are; open: can be opened; locked: not available yet */
  state: 'done' | 'current' | 'open' | 'locked';
  /** shown under this item while it is the current one (e.g. the Interior tabs) */
  children?: { id: string; label: string; active: boolean }[];
};

interface Props {
  enabled?: boolean;
  items: NavItem[];
  /** called with the item id, and the child id when a child was chosen */
  onSelect: (id: string, childId?: string) => void;
  /** the phone bar's text, e.g. "Step 3 of 8 · 3D View" */
  here: string;
  /** a short line under it on phones (e.g. the plot size), replacing a separate bar */
  context?: string;
  children: React.ReactNode;
}

/** A list of the steps: a left panel on laptops, a menu (☰) that opens from the left on phones. */
function NavList({ items, onSelect, after }: { items: NavItem[]; onSelect: Props['onSelect']; after?: () => void }) {
  return (
    <ol className="space-y-0.5">
      {items.map((it, i) => (
        <li key={it.id}>
          <button
            type="button"
            disabled={it.state === 'locked'}
            aria-current={it.state === 'current' ? 'step' : undefined}
            onClick={() => { onSelect(it.id); after?.(); }}
            className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-left transition-colors ${
              it.state === 'current' ? 'bg-blue-600 text-white font-semibold'
                : it.state === 'locked' ? 'text-gray-400 cursor-not-allowed'
                : 'text-gray-700 hover:bg-gray-200'
            }`}
          >
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
              it.state === 'current' ? 'bg-white/25' : it.state === 'done' ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'
            }`}>
              {it.state === 'done' ? <Check size={12} /> : it.state === 'locked' ? <Lock size={10} /> : i + 1}
            </span>
            <span className="truncate">{it.label}</span>
          </button>
          {it.state === 'current' && it.children && it.children.length > 0 && (
            <ul className="ml-5 mt-0.5 mb-1 border-l border-gray-300 pl-2 space-y-0.5">
              {it.children.map(c => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => { onSelect(it.id, c.id); after?.(); }}
                    className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] ${c.active ? 'bg-blue-100 text-blue-800 font-semibold' : 'text-gray-600 hover:bg-gray-200'}`}
                  >
                    {c.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function AppNav({ enabled = true, items, onSelect, here, context, children }: Props) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!enabled) return <>{children}</>;
  return (
    <div className="flex flex-1 min-h-0">
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-gray-200 bg-gray-50 overflow-y-auto p-3" aria-label="Project steps">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Your project</p>
        <NavList items={items} onSelect={onSelect} />
      </aside>

      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        <div className="md:hidden flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-2 py-1.5 shrink-0">
          <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-200" aria-label="Open the steps menu" aria-expanded={open}>
            <Menu size={20} className="shrink-0" /> <span className="min-w-0 text-left"><span className="block truncate">{here}</span>{context && <span className="block truncate text-[11px] font-normal text-gray-500">{context}</span>}</span>
          </button>
        </div>
        {children}
      </div>

      {open && (
        <div className="md:hidden fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Project steps">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85%] bg-white shadow-2xl flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <span className="text-sm font-semibold text-gray-800">Your project</span>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-gray-100" aria-label="Close the menu"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <NavList items={items} onSelect={onSelect} after={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
