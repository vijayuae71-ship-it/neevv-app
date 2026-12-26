import type { Layout } from '../types';
import type { VerificationIssue, VerificationReport } from './verificationEngine';
import { clearSizeMm } from './buildingModel';

/**
 * Plain words for neevv studio: the CAD download rule and the notes the checks raise.
 * The checks themselves, their counts and the homeowner wording stay in the engines.
 */

/** The one CAD rule: sheets are made in the browser for everyone; the plan model comes from /api/plan-export, for approved accounts only. */
export const CAD_RULE = 'Every sheet downloads as PDF and DXF. The IFC model is for approved architects and engineers.';
export const CAD_ASK = 'To get IFC, sign in, then send your council registration number through Send feedback. We check it and switch it on for your account.';

export interface Note { title: string; text: string }
const metres = (mm: number) => (mm / 1000).toFixed(2);
const FLOOR: Record<string, string> = { GF: 'Ground floor', FF: 'First floor' };

type PlanCheck = NonNullable<Layout['plannerChecks']>[number];
function planNote(c: PlanCheck, layout: Layout): string {
  const [, f, rest] = c.item.match(/^(GF|FF) (.*)$/) ?? [];
  if (!f) return `${c.item}: ${c.detail}`;
  const [name, rule = ''] = rest.split(': '), floor = layout.floors[f === 'GF' ? 0 : 1];
  const stack = name.match(/^(.*) stacks over a wet area$/), who = stack ? stack[1] : name;
  const room = floor?.rooms.find((r) => r.name === who), s = room && clearSizeMm(room, floor.rooms, layout.buildableWidthM, layout.buildableDepthM);
  const at = `${FLOOR[f]} ${who.charAt(0).toLowerCase()}${who.slice(1)}`, size = s ? `, ${metres(s.w)} × ${metres(s.d)} m` : '';
  if (stack) return `${at} does not sit above another wet room. Its pipes need their own route down.`;
  if (/not a long strip|^proportion/.test(rule)) return `${at} is long and narrow${size}. Check that it works before you present.`;
  if (/not a corridor/.test(rule)) return `${at} is long and narrow${size}. It may feel like a passage.`;
  if (/^usable size/.test(rule)) return `${at} is under 1 m²${size}. It may be too small to use.`;
  if (/^ventilator/.test(rule)) return `${at} has no outside wall. It needs a duct for air.`;
  return `${at}: ${rule}, ${c.detail}`;
}

/** The planner's own checks on rooms and plot, for one layout. */
export function planChecks(layout: Layout): { passed: number; toLookAt: string[]; toConfirm: string[] } {
  const all = layout.plannerChecks ?? [], s = layout.requiredSetbacks ?? layout.setbacks;
  return {
    passed: all.filter((c) => c.status === 'PASS').length,
    toLookAt: all.filter((c) => c.status !== 'PASS' && c.status !== 'UNVERIFIED').map((c) => planNote(c, layout)),
    toConfirm: all.filter((c) => c.status === 'UNVERIFIED').map((c) => (c.item === 'Setbacks and FSI' && s
      ? `${layout.setbackSource === 'customer' ? 'Setbacks are the ones you entered' : 'Setbacks are our assumption'}: front ${s.front} m, rear ${s.rear} m, sides ${s.left} m and ${s.right} m. FSI ${layout.fsiValue}${layout.fsiSource === 'customer' ? ', as you entered,' : ' is also assumed. Both'} must match your local bylaws.`
      : c.item === 'NBC minimum values' ? 'Minimum room sizes come from our own rule list. Compare them with NBC 2016.' : `${c.item}: ${c.detail}`)),
  };
}

/** Raised on every project, whatever the design: work for people, not faults in this one. */
const ALWAYS = ['Confirm concrete and steel grade design', 'Structural design requires professional review', 'Manually verify floor count and height in elevation'];

function checkNote(i: VerificationIssue): Note {
  const v = i.generatedValue, engineer = 'Ask your structural engineer to confirm.';
  const say: Record<string, Note> = {
    'Beam span exceeds 4.5m': { title: `One beam gap is ${v.replace(/m$/, ' m')}`, text: `We flag anything over 4.5 m, because it needs a deeper beam. Ask your structural engineer to confirm the beam, or add a column.` },
    'Confirm concrete and steel grade design': { title: 'Confirm the concrete and steel grades', text: 'The drawings and BOQ use M25 concrete and Fe500D steel. Your structural engineer confirms both.' },
    'Structural design requires professional review': { title: 'Get the structure designed and signed', text: 'Column, beam, slab and footing sizes are first sizes. A licensed structural engineer must design and sign them before construction.' },
    'Manually verify floor count and height in elevation': { title: 'Look over the front elevation', text: `It should show ${i.expectedValue.replace(/(\d+) floor\(s\), ~([\d.]+)m height/, (_, n, h) => `${n} floor${n === '1' ? '' : 's'}, about ${h} m high without the plinth and parapet`)}.` },
    'Setbacks below NBC minimums': { title: 'Setbacks are smaller than the NBC minimum', text: `${v}. The minimum is 1.5 m at front and rear and 1.0 m at the sides. Check your local bylaws.` },
    'Toilet count below convention': { title: 'There may be too few toilets', text: `This plan has ${v}. We expect at least one for every two bedrooms.` },
    'Some rooms need more floor space': { title: 'Some rooms are small', text: `${v}. Check them against your local rules.` },
    'Staircase run may be short for 3.0m floor height': { title: 'The stair may be too steep', text: `${v}. We expect at least 2.5 m for a 3.0 m floor height. Check the risers and treads.` },
    'Low bearing capacity': { title: 'The soil is weak', text: `Bearing capacity is ${v}. Get a soil test and a foundation design before you rely on these footings.` },
    'Foundation concrete per column outside typical range': { title: 'Footing sizes look unusual', text: `They work out to ${v}. We expect 0.2 to 2.0 m³ for each column. ${engineer}` },
    'Wet rooms far apart': { title: 'Kitchen and baths are far apart', text: `${v.replace(/ <-> /g, ' and ').replace(/ \(([\d.]+)m apart\)/g, ', $1 m apart')}. Pipe runs will be longer and cost more.` },
    'Concrete volume outside typical range': { title: 'The concrete quantity looks unusual', text: `It is ${v} of floor area. We expect 0.08 to 1.0. ${engineer}` },
    'Steel weight outside typical range': { title: 'The steel quantity looks unusual', text: `It is ${v} of concrete. We expect 60 to 150. ${engineer}` },
    'Cost per sqft outside expected budget range': { title: 'The cost does not match the chosen finish', text: `It is ${v.replace('Rs.', '₹').replace('/sqft', 'per sq ft')}. We expect ${i.expectedValue.replace(/Rs\./g, '₹').replace(' /sqft', ' per sq ft')}. Check the rates and the finish level.` },
    'Column positioned away from room perimeter': { title: 'A column stands inside a room', text: `${v}. Move it to a wall or a corner if it is in the way.` },
    'Bedroom fan/AC allocation may be incomplete': { title: 'A bedroom may be missing a fan or AC point', text: `The BOQ has ${v}.` },
    'STP/septic drawing not generated': { title: 'The sewage treatment sheet is not drawn', text: 'Open Drawings to draw it.' },
  };
  // the engine ends every explanation with its own field names; those are left out here
  return say[i.title] ?? { title: i.title.replace(/^CRITICAL: /, ''), text: `${i.explanation.split(` ${i.affectedObject}: expected `)[0]} ${i.suggestedCorrection}` };
}

/** The drawing and quantity checks, faults first. */
export function drawingChecks(report: VerificationReport) {
  const issues = report.categories.flatMap((c) => c.issues), rank = { BLOCKED: 0, ERROR: 1, WARNING: 2, PASS: 3 };
  return {
    passed: report.passCount,
    toLookAt: issues.filter((i) => !ALWAYS.includes(i.title)).sort((a, b) => rank[a.severity] - rank[b.severity]).map(checkNote),
    toConfirm: issues.filter((i) => ALWAYS.includes(i.title)).map(checkNote),
  };
}

export const countLine = (passed: number, look: number, confirm: number) =>
  [`${passed} passed`, `${look || 'none'} to look at`, confirm && `${confirm} to confirm`].filter(Boolean).join(', ');
