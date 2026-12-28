/**
 * neevv studio offices: one cost that counts each job once, priced from the plan, and furniture that fits.
 * Run: node scripts/tests/officeCost.test.js
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-office-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop --moduleResolution node --resolveJsonModule --jsx react-jsx src/utils/officeCost.ts src/utils/fitOffice.ts src/utils/computeOfficeLayout.ts src/utils/projectEstimate.ts`, { cwd: ROOT, stdio: 'pipe' }); } catch { /* path aliases are not resolved here; the files are still written */ }
fs.symlinkSync(pathMod.join(ROOT, 'node_modules'), pathMod.join(OUT, 'node_modules'));
const get = (n) => require(pathMod.join(OUT, 'utils', n));
const { computeOfficeLayout } = get('computeOfficeLayout'), { estimateLayoutBOQ } = get('projectEstimate'), { calculateOfficeBOQ } = get('officeBoqCalculator');
const { startInterior, finalRooms } = get('interiorChoices'), { fitOffice } = get('fitOffice'), { interiorOptions } = get('drawingEngine');
const { officeCost, officeRooms, planProgram, planSeats } = get('officeCost');

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const near = (a, b, tol) => Math.abs(a - b) <= tol, sum = (l) => l.reduce((s, x) => s + x.amount, 0);

const floor = (o) => ({ floorLabel: 'Ground Floor', workstations: 20, managerCabins: 2, directorCabins: 1, mdCabin: true, conferenceSmall: 1, conferenceLarge: 0, boardRoom: true, hasReception: true, hasPantry: true, hasCafeteria: false, hasServerRoom: true, hasBreakRoom: true, ...o });
const SMALL = { workstations: 8, managerCabins: 0, directorCabins: 0, boardRoom: false, hasServerRoom: false, hasBreakRoom: false };
const brief = (w, d, o) => ({ projectType: 'office', city: 'Bengaluru', state: 'Karnataka', plotWidthFt: w, plotDepthFt: d, facing: 'North', budget: 'standard', officeStyle: 'corporate', parkingType: 'Open', employeeCount: 30, floors: [floor(o)] });
const asProject = (o) => ({ city: o.city, state: o.state, plotWidthFt: o.plotWidthFt, plotDepthFt: o.plotDepthFt, facing: o.facing, vastuCompliance: false, parkingType: o.parkingType, budget: o.budget, architecturalStyle: 'modern_minimalist', floors: o.floors.map((f) => ({ floorLabel: f.floorLabel, bedrooms: 0, halls: 0, kitchens: 0, hasDining: false, hasPuja: false })) });

const CASES = [[40, 60], [50, 80, SMALL], [60, 90, SMALL], [80, 100]];
let before = 0, after = 0, shown = '';
for (const [w, d, o] of CASES) {
  const req = brief(w, d, o), p = asProject(req), layout = computeOfficeLayout(req).layouts[0], tag = `${w}×${d}`;
  const boq = estimateLayoutBOQ(layout, p), start = startInterior(layout, 'office_design', 'modern_minimalist'), kept = { ...fitOffice(start, layout, p), done: true };
  const omitted = (c) => finalRooms(c).flatMap((r) => (interiorOptions(layout, p, r.roomId, r)[0] || { omitted: [] }).omitted.map((n) => `${r.roomName}: ${n}`));
  before += omitted(start).length; const left = omitted(kept); after += left.length; if (left.length) console.log('     ', tag, left);
  ok(fitOffice(kept, layout, p) === kept, `${tag}: fitting a second time changes nothing`);

  const program = planProgram(layout, req).floors[0], types = layout.floors[0].rooms.map((r) => r.type);
  ok(program.boardRoom === types.includes('board_room') && program.hasPantry === types.includes('pantry') && program.managerCabins === types.filter((t) => t === 'cabin_manager').length && planSeats(layout, req) <= req.floors[0].workstations, `${tag}: only rooms and desks on the plan are priced (${planSeats(layout, req)} of ${req.floors[0].workstations} desks)`);

  const furnished = officeRooms(null, layout, p).rooms, open = furnished.find((r) => /^Open Workstations/.test(r.roomName));
  const drawn = open ? 4 * (interiorOptions(layout, p, open.roomId, open)[0].items.filter((i) => /^Workstation cluster/.test(i.name)).length) : 0;
  const priced = Number(/×(\d+)$/.exec(open?.furniture.find((f) => /^Bench Desk/.test(f.name))?.name ?? '')?.[1] ?? 0) * 4;
  ok(drawn === priced && planSeats(layout, req) === Math.min(drawn, req.floors[0].workstations), `${tag}: the desks counted, drawn and priced are the same (${drawn})`);
  const rooms = officeRooms(kept, layout, p).data;
  for (const [name, r] of [['before the rooms are chosen', null], ['with the rooms chosen', rooms]]) {
    const c = officeCost(layout, req, boq, r);
    ok(near(c.total, c.building.totalCost + c.parts.reduce((s, x) => s + sum(x.items), 0), 2) && c.parts.every((x) => x.sum === sum(x.items)), `${tag}: parts add up to the one cost, ${name}`);
    // nothing is lost: what is counted and what is left out come to the lists they were taken from
    ok(near(sum(c.building.lineItems) + sum(c.leftOut.filter((l) => l.from === 'Building')), sum(boq.lineItems), 5), `${tag}: the building list is whole, ${name}`);
    const fit = calculateOfficeBOQ(layout, planProgram(layout, req)).lineItems.filter((l) => !/^Contingency/.test(l.description));
    const counted = c.parts.filter((x) => x.id !== 'reserve').reduce((s, x) => s + sum(x.items), 0) - (r ? r.totalCost : 0);
    ok(near(counted + sum(c.leftOut.filter((l) => l.from === 'Fit-out')), sum(fit), 5), `${tag}: the fit-out list is whole, ${name}`);
    ok(!c.building.lineItems.some((l) => /^(Electrical Wiring|LED Ceiling|EWC|Wash Basin)/.test(l.description)), `${tag}: wiring and washroom fittings are counted once, ${name}`);
    shown += `${tag} ${name}: building ${c.building.totalCost}, fit-out ${c.fitout} (${c.fitoutPerSqFt}/sq ft), total ${c.total}\n`;
  }
  const buy = officeCost(layout, req, boq, rooms);
  ok(!buy.parts.some((x) => x.id === 'partitions') && buy.leftOut.some((l) => /^Glass Partition/.test(l.name)), `${tag}: walls are counted once`);
  ok(rooms.totalCost === officeCost(layout, req, boq, rooms).parts.find((x) => x.id === 'rooms').items.filter((i) => i.note && layout.floors[0].rooms.some((r) => r.name === i.note) || i.note === 'All').reduce((s, i) => s + i.amount, 0), `${tag}: the interior cost is inside the office cost`);
  const wc = finalRooms(kept).find((r) => /\(\d+ WC/.test(r.roomName));
  if (wc) { const n = /\((\d+) WC/.exec(wc.roomName)[1]; ok(wc.furniture.some((f) => f.name === `Toilet / WC ×${n}`) && !wc.furniture.some((f) => /^Shower/.test(f.name)), `${tag}: a ${n} WC toilet block has ${n} WCs and no shower`); }
}
ok(before > 0 && after === 0, `every standard piece fits (${before} did not before)`);
console.log(shown);
fs.rmSync(OUT, { recursive: true, force: true });
console.log(`\n${checks - fails}/${checks} checks passed`);
if (fails) process.exit(1);
