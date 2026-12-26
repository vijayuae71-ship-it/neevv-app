import type { Layout, ProjectRequirements } from '../types';
import { generateLayoutsDetailed } from './layoutGenerator';

/** Plain words about the layouts on offer. Every line is read from the rooms, cost and scores of the plan itself. */
export interface LayoutFact { letter: string; title: string; why: string }

const BEDS = ['bedroom', 'master_bedroom'];
const lakh = (n: number) => Math.round(n / 10000) / 10;
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
export const inWords = (n: number) => COUNT[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The same plan, room for room. The planner can give two options one id. */
const shape = (l: Layout) => l.id + l.floors.map((f) => f.rooms.map((r) => [r.name, r.x, r.y, r.width, r.depth].join()).join(';')).join('|');
export const sameLayout = (a: Layout, b: Layout) => shape(a) === shape(b);

function roomsOf(l: Layout) {
  const ground = l.floors[0]?.rooms ?? [], upper = l.floors.slice(1).flatMap((f) => f.rooms);
  const parents = upper.length > 0 && ground.some((r) => BEDS.includes(r.type) && /parents/i.test(r.name));
  const bedsUp = !ground.some((r) => BEDS.includes(r.type)) && upper.filter((r) => BEDS.includes(r.type)).length > 1;
  return { ground, upper, parents, bedsUp, guest: ground.some((r) => /guest/i.test(r.name)) };
}
function heading(l: Layout) {
  const { upper, parents, bedsUp } = roomsOf(l);
  return !upper.length ? 'Everything on one floor' : parents ? 'Parents’ room downstairs' : bedsUp ? 'All bedrooms upstairs' : 'Bedrooms on both floors';
}
/** What sets a plan apart from another with the same heading. */
function detail(l: Layout) {
  const side = l.name.match(/kitchen & stair on the (left|right)/)?.[1];
  if (side) return `kitchen on the ${side}`;
  return /Courtyard/.test(l.name) ? 'around a court' : /open living-dining/.test(l.name) ? 'open living and dining'
    : /Compact hall/.test(l.name) ? 'compact hall' : /Long-plot/.test(l.name) ? 'bedrooms off a passage' : /Zoned/.test(l.name) ? 'living rooms in front' : '';
}
function roomLine(l: Layout) {
  const { ground, parents, bedsUp, guest } = roomsOf(l);
  if (parents && ground.some((r) => /bath|toilet/i.test(r.type))) return 'Parents never have to use the stairs.';
  if (bedsUp) return `The family sleeps on one floor${guest ? ', and there is a guest room or study downstairs' : ''}.`;
  return '';
}

export function layoutFacts(layouts: Layout[], costs: (number | null)[], vastu: boolean): LayoutFact[] {
  const heads = layouts.map(heading);
  const known = costs.every((c) => c !== null) ? (costs as number[]) : null;
  return layouts.map((l, i) => {
    const same = heads.filter((h) => h === heads[i]).length > 1;
    const others = layouts.map((_, k) => k).filter((k) => k !== i);
    // only a clear difference is worth a line: about 1% of the cost, or 3 Vastu points
    const cheaper = !!known && others.length > 0 && others.every((k) => known[i] < known[k] * 0.99);
    const better = vastu && others.length > 0 && others.every((k) => l.vastuScore >= layouts[k].vastuScore + 3);
    let diff = '';
    if (others.length === 1) {
      const o = others[0], points = l.vastuScore - layouts[o].vastuScore;
      // the gap between the two ranges as they are shown
      const [lo, hi] = known ? [0.9, 1.1].map((f) => (lakh(known[o] * f) - lakh(known[i] * f)).toFixed(1)) : [];
      diff = [cheaper && `about ₹${lo === hi ? lo : `${lo} to ${hi}`} lakh less`, better && `Vastu is ${points} points higher`].filter(Boolean).join(', and ');
    } else diff = [cheaper && `the lowest cost of the ${inWords(layouts.length)}`, better && `${cheaper ? 'the' : 'The'} highest Vastu score`].filter(Boolean).join(', and ');
    return { letter: String.fromCharCode(65 + i), title: heads[i] + (same && detail(l) ? `, ${detail(l)}` : ''), why: [roomLine(l), diff && `${cap(diff)}.`].filter(Boolean).join(' ') };
  });
}

/**
 * Why every layout on offer has an upper floor, when the client did not ask for one. The planner's own verdict says one floor
 * does not fit without trying its long-plot plan, so one floor is asked for here before anything is said.
 */
export function upperFloorLine(layouts: Layout[], req: ProjectRequirements, verdict?: string): string {
  if (!verdict?.startsWith('G+1 needed') || (req.floorsPreference ?? 'auto') !== 'auto' || !layouts.every((l) => l.floors.length > 1)) return '';
  const n = req.bedroomsTotal ?? 0;
  if (n < 1) return '';
  if (generateLayoutsDetailed({ ...req, floorsPreference: 1 }).layouts.length) return 'A one-floor plan also fits this plot. To see it, choose One floor under More details in the Brief.';
  const who = layouts.length === 1 ? 'this has' : layouts.length === 2 ? 'both have' : 'all have';
  return `${cap(inWords(n))} bedroom${n === 1 ? ' does' : 's do'} not fit on one floor of this plot${/car parking in front/.test(verdict) ? ' with the car in front' : ''}, so ${who} an upper floor.`;
}
