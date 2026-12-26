/**
 * Layout wording tests. Run: node scripts/tests/layoutFacts.test.js
 * Plans many briefs and checks that each heading and reason line on the neevv studio Layouts screen is true for that plan:
 * who sleeps where, the cost gap and the Vastu gap. Also checks that no two layouts of one brief read the same. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/projectEstimate.ts src/utils/layoutFacts.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const { generateLayoutsDetailed } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { estimateLayoutCost, formatCostRange } = require(path.join(OUT, 'utils/projectEstimate.js'));
const { layoutFacts, sameLayout, upperFloorLine } = require(path.join(OUT, 'utils/layoutFacts.js'));

let checks = 0, fails = 0, briefs = 0; const lines = new Set();
const ok = (cond, msg) => { checks++; if (!cond) { fails++; if (fails < 20) console.log('FAIL', msg); } };
const nums = (s) => s.match(/[\d.]+/g).map(Number);
for (const [w, d] of [[30, 40], [30, 60], [40, 60], [50, 80]]) for (const beds of [1, 2, 3, 4]) for (const facing of ['North', 'East']) for (const pref of ['auto', 2]) for (const vastu of [true, false]) {
  const req = { city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1.5, vastuCompliance: vastu, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: pref, floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }] };
  const { layouts, result } = generateLayoutsDetailed(req);
  if (!layouts.length) continue;
  briefs++;
  const costs = layouts.map((l) => estimateLayoutCost(l, req)), facts = layoutFacts(layouts, costs, vastu), t = `${w}x${d} ${beds} beds ${facing} ${pref}`;
  ok(costs.every(Boolean), `${t}: every layout has a cost`);
  ok(new Set(facts.map((f) => f.title)).size === facts.length, `${t}: headings differ: ${facts.map((f) => f.title).join(' / ')}`);
  layouts.forEach((l, i) => {
    const f = facts[i], text = `${f.title}. ${f.why}`, bed = (r) => /bedroom/.test(r.type), ground = l.floors[0].rooms, others = layouts.map((_, k) => k).filter((k) => k !== i);
    lines.add(text.replace(/[\d.]*\d/g, '#'));
    ok(layouts.filter((o) => sameLayout(o, l)).length === 1, `${t}: ${f.letter} is told apart from the others`);
    if (/one floor$|one floor,/.test(f.title)) ok(l.floors.length === 1, `${t}: ${text}`);
    if (/Parents/.test(text)) ok(l.floors.length > 1 && ground.some((r) => bed(r) && /parents/.test(r.name)) && ground.some((r) => /bath|toilet/.test(r.type)) && ground.some((r) => r.type === 'kitchen'), `${t}: ${text}`);
    if (/upstairs|sleeps on one floor/.test(text)) ok(l.floors.length === 2 && !ground.some(bed) && l.floors[1].rooms.some(bed), `${t}: ${text}`);
    if (/guest/.test(text)) ok(ground.some((r) => /Guest/.test(r.name)), `${t}: ${text}`);
    if (/less|lowest cost/.test(text)) ok(others.length && others.every((k) => costs[k] > costs[i]), `${t}: ${text}`);
    const less = f.why.match(/₹([\d.]+(?: to [\d.]+)?) lakh less/);
    if (less) { const a = nums(formatCostRange(costs[i])), b = nums(formatCostRange(costs[others[0]])), g = nums(less[1]); ok(Math.abs(b[0] - a[0] - g[0]) < 0.11 && Math.abs(b[1] - a[1] - g[g.length - 1]) < 0.11 && g[0] > 0, `${t}: ${text} but ${a} and ${b}`); }
    if (/Vastu/.test(text)) ok(vastu && others.length && others.every((k) => l.vastuScore > layouts[k].vastuScore), `${t}: ${text}`);
    const up = f.why.match(/Vastu is (\d+) points/);
    if (up) ok(+up[1] === l.vastuScore - layouts[others[0]].vastuScore, `${t}: ${text}`);
  });
  const line = upperFloorLine(layouts, req, result.verdict);
  if (line) { lines.add(line); ok(pref === 'auto' && layouts.every((l) => l.floors.length > 1), `${t}: ${line}`); ok(/do(es)? not fit/.test(line) === !generateLayoutsDetailed({ ...req, floorsPreference: 1 }).layouts.length, `${t}: "${line}" is wrong about one floor`); }
}
console.log([...lines].join('\n'));
console.log(`${briefs} briefs. ${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
