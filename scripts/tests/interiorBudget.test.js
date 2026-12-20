/**
 * Interior budget-level totals check. Run: node scripts/tests/interiorBudget.test.js
 * Builds a real 2 BHK layout, creates interiors the same way the mood board does (source taken
 * from InteriorMoodBoard.tsx so the logic is not duplicated), then checks each budget level:
 *   - economy / premium / luxury totals move by the stated factors relative to standard
 *   - items with a customer-entered price (fixedRate) do not move with budget
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ts = require('typescript');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-budget-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop --moduleResolution node --resolveJsonModule src/utils/layoutGenerator.ts src/utils/interiorCalculator.ts src/utils/interiorTemplates.ts`, { stdio: 'inherit', cwd: ROOT });

const { generateLayoutsDetailed } = require(pathMod.join(OUT, 'utils/layoutGenerator.js'));
const { generateInteriorBOQ, BUDGET_RATE_FACTOR } = require(pathMod.join(OUT, 'utils/interiorCalculator.js'));
const T = require(pathMod.join(OUT, 'utils/interiorTemplates.js'));

// Pull the room-builder helpers straight from the component source and transpile them.
const src = fs.readFileSync(pathMod.join(ROOT, 'src/components/InteriorMoodBoard.tsx'), 'utf8');
const start = src.indexOf('function getElectricalDefaults(');
const endMarker = 'function initialExclusions(';
const end = src.indexOf(endMarker);
if (start < 0 || end < 0) { console.log('FAIL could not locate room-builder helpers in InteriorMoodBoard.tsx'); process.exit(1); }
const helperSrc = src.slice(start, end);
const js = ts.transpileModule(
  `const { STYLE_TEMPLATES, getDefaultFurniture, getDefaultMaterials, mapRoomTypeToFinish } = __deps;\n${helperSrc}\nmodule.exports = { buildRoomInterior, extractDesignableRooms };`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }
).outputText;
// extractDesignableRooms is also in the component; pull it the same way.
const exStart = src.indexOf('function extractDesignableRooms(');
const exEnd = src.indexOf('function buildRoomInterior(');
const exJs = ts.transpileModule(src.slice(exStart, exEnd), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', '__deps', `${js}\n${exJs}\nmodule.exports.extractDesignableRooms = extractDesignableRooms;`)(mod, mod.exports, {
  STYLE_TEMPLATES: T.STYLE_TEMPLATES, getDefaultFurniture: T.getDefaultFurniture,
  getDefaultMaterials: T.getDefaultMaterials, mapRoomTypeToFinish: T.mapRoomTypeToFinish,
});
const { buildRoomInterior, extractDesignableRooms } = mod.exports;

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;

const req = {
  city: 'Hyderabad', state: 'Telangana', plotWidthFt: 30, plotDepthFt: 40, facing: 'East', vastuCompliance: true,
  parkingType: 'Open', budget: 'Standard', architecturalStyle: 'Modern',
  floors: [{ floorLabel: 'Ground Floor', bedrooms: 2, halls: 1, kitchens: 1, hasDining: true, hasPuja: false }],
  bedroomsTotal: 2, wantsPuja: false, wantsStudy: false, floorsPreference: 'auto', country: 'IN',
};
const { layouts } = generateLayoutsDetailed(req);
ok(layouts.length > 0, '2 BHK layout generated');
const layout = layouts[0];
const rooms = extractDesignableRooms(layout).map((r) => buildRoomInterior(r, 'modern_minimalist'));
ok(rooms.length > 0, `designable rooms built (${rooms.length})`);

const totals = {};
for (const b of ['economy', 'standard', 'premium', 'luxury']) {
  totals[b] = generateInteriorBOQ(rooms, layout, undefined, b).total;
  console.log(`      ${b}: ₹${Math.round(totals[b]).toLocaleString('en-IN')}`);
}
const s = totals.standard;
ok(near(BUDGET_RATE_FACTOR.economy, 0.9, 1e-9), 'economy factor is 0.90');
ok(near(BUDGET_RATE_FACTOR.premium, 1.12, 1e-9), 'premium factor is 1.12');
ok(near(BUDGET_RATE_FACTOR.luxury, 1.12 * 1.15, 1e-9), 'luxury factor is 1.12 × 1.15 (premium × 1.15)');

// Totals are rounded per item, so allow a small tolerance on the ratio.
const rel = (b) => totals[b] / s;
ok(Math.abs(rel('economy') - 0.9) < 0.005, `economy total ≈ 0.90 × standard (got ${rel('economy').toFixed(4)})`);
ok(Math.abs(rel('premium') - 1.12) < 0.005, `premium total ≈ 1.12 × standard (got ${rel('premium').toFixed(4)})`);
ok(Math.abs(rel('luxury') - 1.288) < 0.005, `luxury total ≈ 1.288 × standard (got ${rel('luxury').toFixed(4)})`);
const stdRun = generateInteriorBOQ(rooms, layout, undefined, 'standard');
ok(stdRun.total === stdRun.items.reduce((a, i) => a + i.amount, 0), 'interior total equals the sum of its lines (Excel total matches the app)');
ok(totals.economy < totals.standard && totals.standard < totals.premium && totals.premium < totals.luxury, 'totals strictly increase economy < standard < premium < luxury');

// Every line item is either scaled by the budget factor (standard → luxury ×1.288) or kept at its
// customer-entered sample price (×1.0). Items are matched by position, since both budgets share the same plan.
const itemsStd = generateInteriorBOQ(rooms, layout, undefined, 'standard').items;
const itemsLux = generateInteriorBOQ(rooms, layout, undefined, 'luxury').items;
ok(itemsStd.length === itemsLux.length, `same item count across budgets (${itemsStd.length})`);
let scaled = 0, fixedCount = 0, other = [];
itemsStd.forEach((a, i) => {
  const b = itemsLux[i];
  const ratio = b.rate / a.rate;
  if (near(ratio, 1, 0.005)) fixedCount++;
  else if (near(ratio, BUDGET_RATE_FACTOR.luxury, 0.005)) scaled++;
  else other.push(`${a.description}: ${a.rate} -> ${b.rate}`);
});
ok(other.length === 0, `every item is scaled ×1.288 or fixed ×1.0 (scaled ${scaled}, fixed ${fixedCount}, other ${other.length})`);
other.slice(0, 5).forEach((m) => console.log('      unexpected ratio:', m));
ok(scaled > 0, 'some items scale with budget');

// Customer sample prices are used exactly as entered: give the first room a floor and ceiling sample.
const sampled = rooms.map((r, i) => (i === 0 ? { ...r, samples: { floor: { rate: 123, label: 'Test marble' }, ceiling: { rate: 45, label: 'Test gypsum' } } } : r));
const sStd = generateInteriorBOQ(sampled, layout, undefined, 'standard').items;
const sLux = generateInteriorBOQ(sampled, layout, undefined, 'luxury').items;
const sampleStd = sStd.filter((i) => i.remark === 'Customer sample price');
const sampleLux = sLux.filter((i) => i.remark === 'Customer sample price');
ok(sampleStd.length === 2, `two sample-priced items present (${sampleStd.length})`);
const sampleRatesHold = sampleStd.every((a, i) => near(sampleLux[i].rate, a.rate, 0.01) && [123, 45].includes(a.rate));
ok(sampleRatesHold, 'sample-priced items keep the entered rate (123 and 45) at luxury');
const restScaled = sStd.filter((i) => i.remark !== 'Customer sample price').every((a) => a.rate === 0 || near(sLux[sStd.indexOf(a)].rate / a.rate, BUDGET_RATE_FACTOR.luxury, 0.005));
ok(restScaled, 'non-sample items in the sampled plan still scale to luxury');

console.log(`\n${checks - fails}/${checks} checks passed`);
if (fails) process.exit(1);
