/**
 * Validation status tests (Fix A). Run: node scripts/tests/verification.test.js
 * Checks that a group whose inputs do not exist is NOT RUN, never PASS; that drawing-dependent groups
 * stay NOT RUN until drawings exist; and that the layout verdict does not claim "every check".
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-test-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop --moduleResolution node --resolveJsonModule src/utils/layoutGenerator.ts src/utils/verificationEngine.ts`, { stdio: 'inherit', cwd: ROOT });
const { generateLayoutsDetailed } = require(pathMod.join(OUT, 'utils/layoutGenerator.js'));
const { runVerification } = require(pathMod.join(OUT, 'utils/verificationEngine.js'));

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };

const req = (beds, w = 30, d = 40, facing = 'East', vastu = true) => ({
  city: 'Hyderabad', state: 'Telangana', plotWidthFt: w, plotDepthFt: d, facing, vastuCompliance: vastu,
  parkingType: 'Open', budget: 'Standard', architecturalStyle: 'Modern',
  floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1, hasDining: true, hasPuja: false }],
  bedroomsTotal: beds, wantsPuja: false, wantsStudy: false, floorsPreference: 'auto', country: 'IN',
});

const DRAWING_GROUPS = ['architectural_validation', 'structural_validation', 'electrical_validation',
  'plumbing_validation', 'elevation_section_validation', 'visual_qa', 'cross_discipline_coordination'];

// Scenario from the live check: 30 x 40 ft, east-facing, 2 BHK, Vastu on, drawings not generated.
const { layouts } = generateLayoutsDetailed(req(2));
ok(layouts.length > 0, 'generator produced layouts for 30x40 2BHK');
const layout = layouts[0];
const requirements = req(2);

const noDraw = runVerification(layout, requirements, null, []);
const byCat = (r) => Object.fromEntries(r.categories.map((c) => [c.category, c]));
const g = byCat(noDraw);

for (const cat of DRAWING_GROUPS) {
  ok(g[cat].status === 'NOT_RUN', `no drawings: ${cat} should be NOT_RUN, got ${g[cat].status}`);
  ok(g[cat].status !== 'PASS', `no drawings: ${cat} must never be PASS`);
}
ok(g.boq_validation.status === 'NOT_RUN', `no BOQ or drawings: boq_validation should be NOT_RUN, got ${g.boq_validation.status}`);
ok(g.boq_validation.notRunReasons.length > 0, 'boq_validation NOT_RUN should say why');
ok(g.cross_discipline_coordination.status === 'NOT_RUN', 'coordination must be NOT_RUN without drawings');
ok(noDraw.summary.includes('not run yet'), 'summary should say groups are not run yet');
ok(!/cross-checked/i.test(noDraw.internalVerificationNote), 'internal note must not claim data was cross-checked');
ok(/not run yet/.test(noDraw.internalVerificationNote), 'internal note should report groups not run, from the counts');

// Drawings listed but no BOQ: coordination still cannot compare anything, and the missing BOQ is a real finding.
const noBoq = runVerification(layout, requirements, null, ['architectural-GF']);
const gb = byCat(noBoq);
ok(gb.cross_discipline_coordination.status === 'NOT_RUN', 'drawings without BOQ: coordination must be NOT_RUN');
ok(gb.boq_validation.status === 'ERROR', `drawings without BOQ: missing BOQ should be an ERROR, got ${gb.boq_validation.status}`);

// A group is PASS only if it ran checks and none were skipped.
const passing = Object.values(g).filter((c) => c.status === 'PASS');
for (const c of passing) ok(c.checksPerformed > 0 && c.notRunReasons.length === 0, `${c.category} is PASS but has no checks or skipped checks`);

// The layout verdict must not claim every check passed.
const { result } = generateLayoutsDetailed(req(2));
const verdicts = [result.verdict].filter(Boolean);
for (const b of [1, 2, 3, 4]) for (const [w, d] of [[30, 40], [40, 60], [50, 80]]) {
  const r = generateLayoutsDetailed(req(b, w, d)).result;
  if (r.verdict) verdicts.push(r.verdict);
}
for (const v of verdicts) ok(!/every check|all checks/i.test(v), `verdict claims every check passed: "${v}"`);

console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
