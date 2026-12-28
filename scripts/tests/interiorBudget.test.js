/**
 * Interior budget-level totals check. Run: node scripts/tests/interiorBudget.test.js
 * Builds a real 2 BHK layout, creates interiors with the app's own room builder
 * (interiorChoices.ts), then checks each budget level:
 *   - economy / premium / luxury totals move by the stated factors relative to standard
 *   - items with a customer-entered price (fixedRate) do not move with budget
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-budget-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop --moduleResolution node --resolveJsonModule src/utils/layoutGenerator.ts src/utils/interiorChoices.ts src/utils/materialList.ts src/utils/interiorCalculator.ts src/utils/interiorTemplates.ts`, { stdio: 'inherit', cwd: ROOT });

const { generateLayoutsDetailed } = require(pathMod.join(OUT, 'utils/layoutGenerator.js'));
const { generateInteriorBOQ, generateInteriorDesign, BUDGET_RATE_FACTOR } = require(pathMod.join(OUT, 'utils/interiorCalculator.js'));
const T = require(pathMod.join(OUT, 'utils/interiorTemplates.js'));

const mod = { exports: require(pathMod.join(OUT, 'utils/interiorChoices.js')) };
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

// neevv studio's work plan lists only the work the rooms need, and still carries the whole cost
{
  const WET = ['P4', 'P10', 'P13'], ids = (d) => d.executionPlan.map((p) => p.id);
  const bed = rooms.filter((r) => /bedroom/.test(r.roomType)).slice(0, 1);
  const home = generateInteriorDesign(bed, layout), studio = generateInteriorDesign(bed, layout, undefined, 'standard', true);
  ok(WET.every((x) => ids(home).includes(x)) && ids(home).length === 15, 'homeowner work plan is unchanged');
  ok(WET.every((x) => !ids(studio).includes(x)) && ids(studio).length === 12, 'studio bedroom has no countertop or plumbing work');
  ok(near(studio.executionPlan.reduce((n, p) => n + p.estimatedCost, 0), studio.totalCost, 12), 'studio jobs add up to the interior cost');
  ok(studio.totalCost === home.totalCost, 'interior cost itself does not move');
  ok(studio.executionPlan.every((p) => p.dependencies.every((d) => ids(studio).includes(d))), 'no job waits for one that is not listed');
  ok(WET.every((x) => ids(generateInteriorDesign(rooms, layout, undefined, 'standard', true)).includes(x)), 'a home with a kitchen keeps them');
}

// neevv studio: the client's own furniture replaces the standard piece, it is not added on top
{
  const hall = rooms.find((r) => r.furniture.some((f) => f.defaultSelected === true && /sofa/i.test(f.name)));
  const std = generateInteriorBOQ([hall], layout), own = generateInteriorBOQ([{ ...hall, samples: { sofa: { label: 'Sofa', rate: 90000, qty: 2 } } }], layout, undefined, 'luxury');
  const sofas = (b) => b.items.filter((i) => /sofa/i.test(i.description));
  ok(sofas(std).length > 0 && sofas(own).length === 1, 'own sofa replaces the standard sofa');
  ok(sofas(own)[0]?.amount === 180000, 'own sofa costs its price × quantity at any budget');
  const plain = generateInteriorBOQ([{ ...hall, samples: { rug: { label: 'Rug', rate: 12000 } } }], layout);
  ok(plain.items.length === std.items.length + 1, 'a rug is added, and nothing is taken away');
}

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

// neevv studio: samples in office rooms, and bathroom samples that replace the standard pieces
{
  const { samplesFor, startQty, sampleItem } = require(pathMod.join(OUT, 'utils/sampleSpecs.js'));
  const { finalRooms, realMaterial } = mod.exports, { interiorMaterialList } = require(pathMod.join(OUT, 'utils/materialList.js'));
  const room = (type) => buildRoomInterior({ ...extractDesignableRooms(layout)[0], id: type, name: type, type, width: 5, depth: 6 }, 'modern_minimalist');
  const keys = (type) => samplesFor(type, room(type).furniture).map((s) => s.key), has = (type, k) => keys(type).includes(k);
  const OFFICE = ['workstation_open', 'cabin_md', 'conference_large', 'reception', 'waiting_lounge', 'pantry', 'cafeteria', 'washroom_male', 'server_room'];
  ok(OFFICE.every((t) => !has(t, 'bed')), 'no office room offers a bed');
  ok(has('workstation_open', 'desk') && has('workstation_open', 'storage') && has('cabin_md', 'desk') && has('reception', 'reception_counter') && !has('reception', 'desk'), 'office rooms offer desk, storage and reception counter');
  ok(!['desk', 'reception_counter', 'storage'].some((k) => has('bedroom', k) || has('living', k)), 'home rooms do not offer office pieces');
  ok(samplesFor('conference_large', room('conference_large').furniture).some((s) => s.label === 'Table'), 'a conference table is called Table');
  const open = room('workstation_open'), task = Number(/×(\d+)/.exec(open.furniture.find((f) => /Task Chair/.test(f.name)).name)[1]);
  ok(task > 6 && startQty(sampleItem('chairs'), open.furniture) === task, `chair count starts from the room (${task})`);
  const cost = (r, st) => generateInteriorBOQ([r], layout, undefined, 'standard', st).items, sum = (l) => l.filter((i) => !/^Contingency/.test(i.description)).reduce((n, i) => n + i.amount, 0); // the 5% contingency follows the rest
  const own = cost({ ...open, samples: { chairs: { rate: 100, qty: task, label: 'Chairs' } } }, true);
  ok(!own.some((i) => /Task Chair/.test(i.description)) && own.some((i) => i.amount === 100 * task), 'office chair sample replaces every task chair');
  const bath = rooms.find((r) => r.roomType === 'bathroom'), wc = { ...bath, samples: { sanitary: { rate: 30000, label: 'WC / basin' } } };
  ok(sum(cost(wc, true)) === sum(cost(bath, true)) - 20500 + 30000, 'studio: a WC and basin sample replaces the standard ₹20,500');
  ok(sum(cost(wc, false)) === sum(cost(bath, false)) + 30000, 'homeowner cost is unchanged');
  const buy = interiorMaterialList([wc], layout, undefined, true);
  ok(!buy.some((l) => /^(Toilet|Wash Basin)/.test(l.item)) && buy.some((l) => l.rate === 30000), 'studio: the buying list has the sample in place of the standard pieces');
  const rec = room('reception'), done = finalRooms({ rooms: [{ room: rec, off: [], size: '' }] })[0];
  ok(done.furniture.find((f) => f.category === 'sofa').material === 'Fabric on wood frame' && done.furniture.find((f) => /Counter/.test(f.name)).material === rec.furniture.find((f) => /Counter/.test(f.name)).material, 'a sofa is fabric, a counter keeps the wood finish');
}

console.log(`\n${checks - fails}/${checks} checks passed`);
if (fails) process.exit(1);
