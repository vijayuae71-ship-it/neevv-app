/**
 * Check notes in plain words. Run: node scripts/tests/studioWords.test.js
 * Plans many briefs and checks that no note on the neevv studio screens carries engine shorthand, that every check is counted once
 * and that a room's size in a note is its clear size on the sheets. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/projectEstimate.ts src/utils/studioWords.ts src/utils/verificationEngine.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const { generateLayoutsDetailed, requirementsForLayout } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { estimateLayoutBOQ } = require(path.join(OUT, 'utils/projectEstimate.js'));
const { planChecks, drawingChecks } = require(path.join(OUT, 'utils/studioWords.js'));
const { runVerification } = require(path.join(OUT, 'utils/verificationEngine.js'));
const { extractOpeningsSchedule } = require(path.join(OUT, 'utils/openingsExtractor.js'));
const { clearSizeMm } = require(path.join(OUT, 'utils/buildingModel.js'));

let checks = 0, fails = 0; const seen = new Set();
const ok = (cond, msg) => { checks++; if (!cond) { fails++; if (fails < 20) console.log('FAIL', msg); } };
const SHORT = /[≤≥]|<->|<=|>=|\b(GF|FF|UNVERIFIED|undefined|null|NaN|heuristic|raster)\b|\bRs\.|sqft|expected .*; found|\(s\)/;
const ONCE = ['doorWindow', 'excavation', 'foundation', 'footingDetail', 'rccDetail', 'reinforcement', 'barBending', 'section', 'elevation', 'staircase', 'waterTank', 'waterproofing', 'stp', 'sitePlan', 'terracePlan', 'sideElevation', 'coverSheet', 'sectionBB', 'wetAreas', 'typicalDetails'];
for (const [w, d] of [[25, 40], [30, 40], [30, 60], [40, 60], [50, 80]]) for (const beds of [1, 2, 3, 4]) for (const facing of ['North', 'East']) for (const budget of ['standard', 'luxury']) {
  const req = { city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1.5, vastuCompliance: true, parkingType: 'Open', budget, architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }] };
  for (const layout of generateLayoutsDetailed(req).layouts) {
    const p = planChecks(layout), t = `${w}x${d} ${beds} beds ${facing}`;
    ok(p.passed + p.toLookAt.length + p.toConfirm.length === layout.plannerChecks.length, `${t}: every plan check is counted once`);
    layout.openingsSchedule = layout.openingsSchedule ?? extractOpeningsSchedule(layout); layout.designSeed = layout.designSeed ?? {};
    const sheets = [...ONCE, ...['workingPlan', 'electrical', 'plumbing', 'tiling', 'brickwork'].flatMap((x) => layout.floors.map((_, i) => `${x}-${['GF', 'FF'][i]}`))];
    const report = runVerification(layout, requirementsForLayout(req, layout), estimateLayoutBOQ(layout, req), sheets), q = drawingChecks(report);
    ok(q.passed + q.toLookAt.length + q.toConfirm.length === report.totalChecks, `${t}: every drawing check is counted once`);
    for (const note of [...p.toLookAt, ...p.toConfirm, ...[...q.toLookAt, ...q.toConfirm].flatMap((n) => [n.title, n.text])]) { ok(!SHORT.test(note), `${t}: ${note}`); seen.add(note.replace(/[\d.,]*\d/g, '#')); }
    for (const note of p.toLookAt) {
      const size = note.match(/([\d.]+) × ([\d.]+) m/); if (!size) continue;
      ok(layout.floors.some((f) => f.rooms.some((r) => { const c = clearSizeMm(r, f.rooms, layout.buildableWidthM, layout.buildableDepthM); return (c.w / 1000).toFixed(2) === size[1] && (c.d / 1000).toFixed(2) === size[2]; })), `${t}: ${note} is not a room size`);
    }
  }
}
fs.rmSync(OUT, { recursive: true, force: true });
if (process.env.SHOW) console.log([...seen].join('\n'));
console.log(`${checks - fails}/${checks} checks pass; ${seen.size} different notes`);
process.exit(fails ? 1 : 0);
