'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Menu, X } from 'lucide-react';
import type { NavItem, NavMove } from './AppNav';
import { StudioLogo } from './StudioLogo';

type Slots = { top: HTMLElement | null; foot: HTMLElement | null; rename?: (name: string | null) => void; hideNext?: (hide: boolean) => void };
const SlotContext = createContext<Slots>({ top: null, foot: null });
export type MenuLink = { label: string; onSelect: () => void; disabled?: boolean };

/** What a screen puts in the frame: the cost and its main button. In the top bar on laptops, fixed at the bottom on phones. */
export function FrameAction({ cost, tag, note, label, onClick, disabled, goesNext = false }: { cost?: string; /** a word that says what the cost is of */ tag?: string; note?: string; label: string; onClick: () => void; disabled?: boolean; /** the button opens the same screen as Next, so Next is not shown */ goesNext?: boolean }) {
  const { top, foot, hideNext } = useContext(SlotContext);
  useEffect(() => { if (!goesNext) return; hideNext?.(true); return () => hideNext?.(false); }, [goesNext, hideNext]);
  const button = (cls: string) => <button type="button" onClick={onClick} disabled={disabled} className={`min-h-12 shrink-0 bg-studio-brand px-5 font-semibold text-white hover:bg-studio-ink disabled:bg-[#667080] ${cls}`}>{label}</button>;
  const says = [tag, note].filter(Boolean).join(', ');
  const money = cost && <span className="whitespace-nowrap text-[19px] font-extrabold tracking-[-0.02em] tabular-nums" aria-live="polite">{cost}</span>;
  return (<>
    {top && createPortal(<>{cost && tag ? <span className="flex items-baseline gap-2.5"><span className="text-[15px] text-studio-body">{tag}</span>{money}</span> : money}{button('')}</>, top)}
    {foot && createPortal(
      <div className="flex items-center justify-between gap-3 border-t border-studio-ink bg-sand px-4 py-2.5">
        {(cost || says) && <div className="min-w-0 leading-tight">{money}{says && <span className="block text-[13px] text-studio-body">{says}</span>}</div>}
        {button(cost || says ? '!shrink leading-tight' : 'flex-1')}
      </div>, foot)}
  </>);
}

/** The project's name while it is still being typed in a brief. */
export function FrameTitle({ name }: { name: string }) {
  const { rename } = useContext(SlotContext);
  useEffect(() => { rename?.(name); return () => rename?.(null); }, [name, rename]);
  return null;
}

interface Props {
  title: string;
  /** what the list of steps is called; "Project steps" unless said otherwise */
  menu?: string;
  items: NavItem[];
  onSelect: (id: string, childId?: string) => void;
  back?: NavMove;
  next?: NavMove;
  /** shown under the steps while most of them are still closed */
  hint?: string;
  /** projects, saving, signing in and so on, under the steps */
  links: MenuLink[];
  onHome: () => void;
  children: React.ReactNode;
}

function Steps({ menu, items, onSelect, hint, links, after }: Pick<Props, 'menu' | 'items' | 'onSelect' | 'hint' | 'links'> & { after?: () => void }) {
  const groups: { name?: string; items: NavItem[] }[] = [];
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (last && last.name === it.group) last.items.push(it); else groups.push({ name: it.group, items: [it] });
  }
  return (
    <nav aria-label={menu} className="flex flex-col gap-5 text-base">
      {groups.map((g, i) => (
        <div key={g.name ?? i}>
          {g.name && <p className="mb-1 text-sm text-studio-body">{g.name}</p>}
          <ul>
            {g.items.map((it) => {
              const here = it.state === 'current';
              return (
                <li key={it.id}>
                  <button type="button" disabled={it.state === 'locked'} aria-current={here ? 'step' : undefined} onClick={() => { onSelect(it.id); after?.(); }}
                    className={`flex min-h-11 w-full items-center justify-between py-1.5 text-left ${here ? 'font-bold text-studio-brand' : it.state === 'locked' ? 'cursor-not-allowed font-medium text-[#667080]' : 'font-medium text-studio-ink hover:text-studio-brand'}`}>
                    <span className={here ? 'studio-picked' : ''}>{it.label}</span>
                    {it.state === 'done' && <span className="text-[13px] font-medium">Done</span>}
                  </button>
                  {here && it.children && it.children.length > 0 && (
                    <ul className="mb-1 border-l border-studio-line pl-3">
                      {it.children.map((c) => (
                        <li key={c.id}><button type="button" aria-pressed={c.active} onClick={() => { onSelect(it.id, c.id); after?.(); }}
                          className={`min-h-10 w-full py-1 text-left text-[15px] ${c.active ? 'font-bold text-studio-brand' : 'hover:text-studio-brand'}`}>{c.label}</button></li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {hint && <p className="text-sm leading-snug text-studio-body">{hint}</p>}
      <ul className="border-t border-studio-line pt-3 text-[15px]">
        {links.map((l) => <li key={l.label}><button type="button" disabled={l.disabled} onClick={() => { l.onSelect(); after?.(); }} className="min-h-10 w-full py-1 text-left hover:text-studio-brand disabled:text-[#667080]">{l.label}</button></li>)}
      </ul>
    </nav>
  );
}

const Move = ({ move, word }: { move?: NavMove; word: string }) => move
  ? <button type="button" onClick={move.go} aria-label={`${word}: ${move.label}`} title={move.label} className="min-h-11 shrink-0 px-1.5 text-[15px] font-semibold underline underline-offset-4 hover:text-studio-brand">{word}</button> : null;

/** The page every neevv studio project screen sits on: one drawing-sheet frame, with the top bar and the project steps. */
export default function StudioFrame({ title: given, menu = 'Project steps', items, onSelect, back, next, hint, links, onHome, children }: Props) {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState<HTMLElement | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [nextHidden, setNextHidden] = useState(false);
  const title = typed ?? given;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const steps = { menu, items, onSelect, hint, links };
  return (
    <SlotContext.Provider value={{ top, foot, rename: setTyped, hideNext: setNextHidden }}>
      <div className="studio-frame flex h-dvh flex-col bg-sand text-studio-ink md:p-[18px]">
        <div className="flex min-h-0 flex-1 flex-col border-studio-ink md:border-[1.5px]">
          <header className="flex shrink-0 items-center gap-x-2 border-b border-studio-ink px-4 py-1.5 md:min-h-[70px] md:gap-x-5 md:px-6">
            <button type="button" onClick={onHome} aria-label="neevv studio home" className="flex min-h-11 shrink-0 items-center"><StudioLogo /></button>
            <span className="hidden min-w-0 truncate font-semibold md:block">{title}</span>
            <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-3">
              <Move move={back} word="Back" /><Move move={nextHidden ? undefined : next} word="Next" />
              <button type="button" onClick={() => setOpen(true)} aria-label={`Open the ${menu.toLowerCase()}`} aria-expanded={open} className="-mr-2 flex h-11 w-11 items-center justify-center md:hidden"><Menu size={22} aria-hidden /></button>
            </div>
            <div ref={setTop} className="hidden shrink-0 items-center gap-5 empty:!hidden md:flex" />
          </header>
          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-[212px] shrink-0 overflow-y-auto border-r border-studio-ink p-6 md:block"><Steps {...steps} /></aside>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
          </div>
          <div ref={setFoot} className="shrink-0 md:hidden" />
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label={menu}>
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-0 flex h-full w-72 max-w-[85%] flex-col border-l border-studio-ink bg-sand">
            <div className="flex items-center justify-between gap-3 border-b border-studio-ink py-1.5 pl-5 pr-2">
              <span className="truncate font-semibold">{title}</span>
              <button type="button" onClick={() => setOpen(false)} aria-label={`Close the ${menu.toLowerCase()}`} className="flex h-11 w-11 shrink-0 items-center justify-center"><X size={20} aria-hidden /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-5"><Steps {...steps} after={() => setOpen(false)} /></div>
          </div>
        </div>
      )}
    </SlotContext.Provider>
  );
}
