/**
 * neevv studio prices. Run: node scripts/tests/studioPricing.test.js
 * Price growth and the area move every rate once, the architect's own rates are used as typed, and homeowner costs do not move. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/projectEstimate.ts src/utils/verificationEngine.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const { generateLayoutsDetailed, requirementsForLayout } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { estimateLayoutBOQ, designProject, studioBOQ } = require(path.join(OUT, 'utils/projectEstimate.js'));
const { calculateBOQ } = require(path.join(OUT, 'utils/boqCalculator.js'));
const { extractOpeningsSchedule } = require(path.join(OUT, 'utils/openingsExtractor.js'));
const { cityRateFactor, specFactor } = require(path.join(OUT, 'utils/marketRates.js'));
const P = require(path.join(OUT, 'utils/studioPricing.js'));

let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; if (fails < 20) console.log('FAIL', m); } };
const near = (a, b, tol = 0.002) => Math.abs(a / b - 1) < tol;
const PLAIN = { year: 2025, growthPct: 4, areaPct: null, rates: [] };
ok(near(P.growthFactor(P.DEFAULT_PRICING), 1.0816, 1e-9), '4% a year from 2025 to 2027 is 8.16%');
for (const city of ['Bengaluru', 'Mumbai', 'Jaipur', 'Smalltown']) for (const budget of ['economy', 'standard', 'luxury']) for (const [w, d, beds] of [[30, 40, 2], [40, 60, 4]]) {
  const t = `${city} ${budget} ${w}x${d}`;
  const brief = { city, state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing: 'North', fsi: 1.5, vastuCompliance: true, parkingType: 'Open', budget, architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }] };
  const layout = generateLayoutsDetailed(brief).layouts[0], req = requirementsForLayout(brief, layout);
  layout.openingsSchedule = layout.openingsSchedule ?? extractOpeningsSchedule(layout); // as the app does when a layout is chosen
  const { structuralResult: sr, bbsResult: br } = designProject(layout, req, true);
  const home = calculateBOQ(layout, [], 1, sr, br, { city, budget });
  ok(home.lineItems.every((l) => l.rate >= 0) && home.pricing.priceYear === undefined, `${t}: homeowner prices carry no year`);
  ok(home.pricing.cityFactor === cityRateFactor(city).factor && home.pricing.specFactor === specFactor(budget).factor, `${t}: homeowner factors as before`);
  const at = (pricing) => studioBOQ(layout, { ...req, pricing }, sr, br);
  const plain = at(PLAIN);
  ok(plain.totalCost === home.totalCost, `${t}: with no growth the studio cost is the homeowner cost (${plain.totalCost} / ${home.totalCost})`);
  const now = at(undefined);
  ok(near(now.totalCost, home.totalCost * 1.0816), `${t}: 2027 adds 8.16% once (${now.totalCost / home.totalCost})`);
  ok(near(at({ ...PLAIN, areaPct: 50 }).totalCost, home.totalCost * 1.5 / cityRateFactor(city).factor), `${t}: an area figure replaces the city's, it is not added to it`);
  const rows = P.rateRows(now.lineItems);
  for (const l of now.lineItems) ok(rows.find((r) => r.item === P.rateItem(l.description)).ours === l.rate, `${t}: one rate per item, ${l.description}`);
  for (const r of rows) {
    const own = at({ ...P.DEFAULT_PRICING, rates: [{ item: r.item, rate: 1234 }] });
    ok(own.lineItems.every((l, i) => l.rate === (P.rateItem(l.description) === r.item ? 1234 : now.lineItems[i].rate)), `${t}: a typed rate changes only its item, ${r.item}`);
  }
  const both = at({ year: 2028, growthPct: 10, areaPct: 30, rates: [{ item: 'Reinforcement Steel (Fe500D)', rate: 80000 }] });
  ok(both.lineItems.find((l) => /^Reinforcement/.test(l.description)).rate === 80000, `${t}: a typed rate is not raised by growth or area`);
  ok(estimateLayoutBOQ(layout, brief)?.totalCost === now.totalCost, `${t}: the brief and layouts show the same cost as the BOQ`);
}
const kept = { ...P.DEFAULT_PRICING, areaPct: 5, rates: [{ item: 'x', rate: 1 }] };
ok(P.keepPricing({ city: 'Pune' }, { city: 'Pune', pricing: kept }).pricing === kept, 'the same city keeps its area figure');
const moved = P.keepPricing({ city: 'Mumbai' }, { city: 'Pune', pricing: kept }).pricing;
ok(moved.areaPct === null && moved.rates.length === 1, 'another city drops the area figure and keeps the rates');
console.log(`${checks - fails}/${checks} studio price checks passed`);
fs.rmSync(OUT, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
