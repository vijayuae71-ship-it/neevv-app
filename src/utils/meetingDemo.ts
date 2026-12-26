import type { Layout, ProjectRequirements } from '@/types';
import { generateLayoutsDetailed } from './layoutGenerator';
import { estimateLayoutCost } from './projectEstimate';

/** The first client meeting shown on the neevv studio front page. Every plan and figure comes from the real planner and cost engine. */
const START: ProjectRequirements = {
  city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: 30, plotDepthFt: 40, facing: 'North', fsi: 1, studioPlan: true,
  vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian',
  bedroomsTotal: 2, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto',
  floors: [{ floorLabel: 'Ground Floor', bedrooms: 2, halls: 1, kitchens: 1, hasDining: true, hasPuja: true }],
};
/** What the client says, and what it changes. Each line adds to the ones before it. */
const SAID: { says: string; change: Partial<ProjectRequirements> }[] = [
  { says: 'Two bedrooms on our 30 by 40 plot.', change: {} },
  { says: 'Can we fit a third bedroom?', change: { bedroomsTotal: 3 } },
  { says: 'And better finishes?', change: { budget: 'premium' } },
  { says: 'What if we buy the 40 by 60 plot?', change: { plotWidthFt: 40, plotDepthFt: 60 } },
];
export interface MeetingTurn { says: string; req: ProjectRequirements; layouts: Layout[]; layout: Layout; cost: number }

let saved: MeetingTurn[] | null = null;
export function meetingTurns(): MeetingTurn[] {
  if (saved) return saved;
  let req = START;
  return (saved = SAID.flatMap(({ says, change }) => {
    req = { ...req, ...change };
    const layouts = generateLayoutsDetailed(req).layouts;
    const cost = layouts[0] ? estimateLayoutCost(layouts[0], req) : null;
    return cost ? [{ says, req, layouts, layout: layouts[0], cost }] : [];
  }));
}
export const plotLine = ({ req, layout }: MeetingTurn) => {
  const floors = layout.numFloors ?? layout.floors.length;
  return `${req.plotWidthFt} × ${req.plotDepthFt} ft, ${floors === 1 ? 'one floor' : `G+${floors - 1}`}`;
};
