import type { BOQ, BudgetRange, Layout, ProjectRequirements } from '../types';
import { cleanNote } from './clientNote';
import { formatCostRange } from './projectEstimate';
import { planFloor } from './planSketch';
import type { ClientReply } from './clientReply';

/**
 * neevv studio: every plan sent to a client is a version. It keeps its number, the time it was sent and what it was made for.
 * Versions are numbered in the order they were sent, and one whose link was stopped keeps its number.
 */
export interface VersionStamp { no: number; /** when it was sent */ at: string; /** what the client asked for */ request: string }
/** A version as its architect sees it. */
export interface Version extends VersionStamp { token: string; live: boolean; views: number; changes: string[]; replies: ClientReply[]; /** the design, for its drawings */ key: string; drawings: boolean; /** who signed it, and when */ signed: { name: string; at: string } | null }
/** What the next version would be, worked out from the saved project. */
export interface NextVersion { no: number; same: boolean; changes: string[]; request: string }
/** The locked design of a version: enough to draw its sheets again. */
export interface VersionDesign { layout: Layout; requirements: ProjectRequirements; boq: BOQ | null; pro: { practice: string; logo?: string }; stamp: VersionStamp & { signedAt?: string | null }; projectId: string }

export const MAX_VERSIONS = 50;
export const cleanRequest = cleanNote;

/** Indian time, written the same way in every browser: 28 Dec 2026, 11:20 am */
export function versionTime(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`;
}
export const versionDay = (iso: string) => versionTime(iso).split(',')[0];

/** The number of each version sent for one project, by its link. */
export function versionNumbers(sent: { token: string; createdAt?: string; no?: number }[]): Map<string, number> {
  const out = new Map<string, number>(); let last = 0;
  for (const s of [...sent].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || (a.no ?? 0) - (b.no ?? 0))) { last = Math.max(last + 1, s.no ?? 0); out.set(s.token, last); }
  return out;
}

/** The request the next version answers: the client's last word, if it asked for a change after the last version was sent. */
export function openRequest(versions: Pick<Version, 'at' | 'replies'>[]): string {
  const last = versions.flatMap((v) => v.replies).sort((a, b) => b.at.localeCompare(a.at))[0], sent = versions.map((v) => v.at).sort().pop() ?? '';
  return last?.kind === 'change' && last.at > sent ? last.text : '';
}

export const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
/** One key for one design. It changes when the drawings would change, and is the same after the project is saved and opened again. */
export function designKey(l: Layout, r: ProjectRequirements): string {
  const text = JSON.stringify(sorted({
    w: l.buildableWidthM, d: l.buildableDepthM, look: l.designSeed ?? null,
    floors: l.floors.map((f) => f.rooms.map((x) => [x.type, x.name, x.x, x.y, x.width, x.depth, x.openTo ?? null])),
    openings: (l.openingsSchedule?.openings ?? []).map((o) => ({ ...o })),
    plot: [r.plotWidthFt, r.plotDepthFt, r.facing, r.city, r.budget, r.floors?.length ?? 1, r.projectName ?? ''],
  }));
  let a = 0xdeadbeef, b = 0x41c6ce57; // cyrb53
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/* ── what changed ── */
export interface Compared { layout: Layout; finish: BudgetRange; sqft: number; facing: string; cost: number | null; plot?: string }
const FLOOR = ['ground floor', 'first floor', 'second floor', 'third floor'];
const FINISH: Record<string, string> = { economy: 'economy', standard: 'standard', premium: 'premium', luxury: 'luxury' };
const MOST = 6; // more differences than this is a new plan, told by its main rooms
const beds = (s: Compared) => s.layout.floors.flatMap((f) => f.rooms).filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length;
const list = (names: string[]) => names.join(', ');

/** What is different in the second design, in plain words. Room sizes are the clear sizes printed on the sheets. */
export function whatChanged(a: Compared, b: Compared): string[] {
  const out: string[] = [], sizes: { type: string; line: string }[] = [], moved: string[] = [], added: { name: string; floor: number }[] = [], gone: { name: string; floor: number }[] = [];
  if (a.plot && b.plot && a.plot !== b.plot) out.push(`Plot: ${a.plot}, now ${b.plot}`);
  if (a.facing !== b.facing) out.push(`Road: ${a.facing.toLowerCase()} side, now ${b.facing.toLowerCase()} side`);
  if (a.layout.floors.length !== b.layout.floors.length) out.push(`Floors: ${a.layout.floors.length}, now ${b.layout.floors.length}`);
  const all = [...a.layout.floors, ...b.layout.floors], levels = [...new Set(all.map((f) => f.floor))].sort();
  const onMore = (name: string) => [a, b].some((s) => s.layout.floors.filter((f) => f.rooms.some((r) => r.name === name)).length > 1);
  const call = (name: string, floor: number) => (onMore(name) ? `${name}, ${FLOOR[floor] ?? `floor ${floor}`}` : name);
  for (const floor of levels) {
    const rooms = (s: Compared) => s.layout.floors.some((f) => f.floor === floor) ? planFloor(s.layout, floor, 0.06).rooms : [];
    const now = rooms(b), left = [...now];
    for (const r of rooms(a)) {
      // rooms with one name are paired by the nearest size
      const twin = left.filter((x) => x.name === r.name).sort((x, y) => Math.abs(x.clear.w - r.clear.w) + Math.abs(x.clear.h - r.clear.h) - Math.abs(y.clear.w - r.clear.w) - Math.abs(y.clear.h - r.clear.h))[0];
      if (!twin) { gone.push({ name: r.name, floor }); continue; }
      left.splice(left.indexOf(twin), 1);
      if (Math.abs(twin.clear.w - r.clear.w) > 5 || Math.abs(twin.clear.h - r.clear.h) > 5) sizes.push({ type: r.type, line: `${call(r.name, floor)}: ${r.clear.w} × ${r.clear.h} mm, now ${twin.clear.w} × ${twin.clear.h} mm` });
      else if (Math.abs(twin.box.x - r.box.x) > 150 || Math.abs(twin.box.y - r.box.y) > 150) moved.push(call(r.name, floor));
    }
    added.push(...left.map((r) => ({ name: r.name, floor })));
  }
  if (sizes.length + added.length + gone.length + moved.length > MOST) {
    const n = beds(a), m = beds(b), many = (x: number) => `${x} bedroom${x === 1 ? '' : 's'}`;
    out.push(n === m ? `A new plan, still with ${many(m)}` : `A new plan with ${many(m)}, before it had ${n}`);
    out.push(...['living', 'kitchen', 'master_bedroom'].flatMap((t) => sizes.filter((s) => s.type === t || (t === 'living' && /^Living/i.test(s.line))).slice(0, 1).map((s) => s.line)));
    added.length = gone.length = sizes.length = moved.length = 0;
  }
  for (const g of [...gone]) { const n = added.find((x) => x.name === g.name && x.floor !== g.floor); if (n) { out.push(`${g.name}: ${FLOOR[g.floor]}, now ${FLOOR[n.floor]}`); gone.splice(gone.indexOf(g), 1); added.splice(added.indexOf(n), 1); } }
  if (added.length) out.push(`New: ${list(added.map((r) => call(r.name, r.floor)))}`);
  if (gone.length) out.push(`Taken out: ${list(gone.map((r) => call(r.name, r.floor)))}`);
  out.push(...sizes.map((s) => s.line));
  if (moved.length) out.push(`Same size, new place: ${list(moved)}`);
  const plan = out.length > 0, doors = (s: Compared) => JSON.stringify(sorted(s.layout.openingsSchedule?.openings ?? []));
  if (!plan && doors(a) !== doors(b)) out.push('Doors or windows changed');
  if (a.finish !== b.finish) out.push(`Finish: ${FINISH[a.finish] ?? a.finish}, now ${FINISH[b.finish] ?? b.finish}`);
  if (Math.abs(a.sqft - b.sqft) >= 1) out.push(`Built-up area: ${a.sqft.toLocaleString('en-IN')} sq ft, now ${b.sqft.toLocaleString('en-IN')} sq ft`);
  if (a.cost && b.cost && formatCostRange(a.cost) !== formatCostRange(b.cost)) out.push(`Cost: ${formatCostRange(a.cost)}, now ${formatCostRange(b.cost)}`);
  return out;
}

/** How a sheet names its version. sent: false when the design has changed since it was sent. */
export interface SheetVersion extends VersionStamp { sent: boolean; /** when the client signed it */ signedAt?: string | null }
export const sheetVersion = (v: SheetVersion) => ({
  rev: v.sent ? `R${v.no}` : `R${v.no + 1} draft`,
  line: v.sent ? `Version ${v.no}, ${versionTime(v.at)}` : `Changed after version ${v.no}, not sent yet`,
  // the sheet lettering has Latin letters only: a request in another script stays on the screen and is left off the sheet
  reason: !v.sent ? '' : [v.signedAt ? `APPROVED BY CLIENT: signed ${versionDay(v.signedAt)}` : '', v.request && !/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/.test(v.request) ? `MADE FOR: ${v.request.replace(/\s+/g, ' ')}` : ''].filter(Boolean).join('   •   '),
});
