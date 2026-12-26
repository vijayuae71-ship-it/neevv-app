/**
 * Client answer tests. Run: node scripts/tests/clientReply.test.js
 * What a client may send, which answer a project shows when it has several links, and that the plan drawn from the
 * client's copy is the same as the architect's on every floor. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/clientReply.ts src/utils/projectName.ts src/utils/shareSnapshot.ts src/utils/planSketch.ts src/utils/layoutGenerator.ts src/utils/renderFloorPlan.ts src/utils/proProfile.ts src/utils/projectAssets.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), load = Module._load;
Module._load = function (q, ...a) { return /firebase-admin/.test(q) ? { getAdminDb: () => null } : load.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const at = (f) => require(path.join(OUT, 'utils', f));
const { cleanReply, latestReplies } = at('clientReply.js'), { planOnly } = at('shareSnapshot.js'), { planFloor } = at('planSketch.js'), { generateLayoutsDetailed } = at('layoutGenerator.js');
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };

ok(cleanReply('yes', 'ignored').text === '', 'yes carries no words');
ok(cleanReply('change', '  Bigger kitchen\nplease ').text === 'Bigger kitchen\nplease', 'the words are kept, with their line break');
for (const [k, t] of [['change', ''], ['change', ' \n '], ['change', { a: 1 }], ['no', 'x'], [undefined, 'x']]) ok('error' in cleanReply(k, t), `refused: ${k} ${JSON.stringify(t)}`);
ok(cleanReply('change', 'x'.repeat(9999)).text.length === 600, 'a long answer is cut');

const yes = (at) => ({ kind: 'yes', text: '', at }), change = (at) => ({ kind: 'change', text: 'x', at });
const r = Object.fromEntries(latestReplies([
  { projectId: 'a', createdAt: '2026-01-01', reply: yes('2026-01-05') }, { projectId: 'a', createdAt: '2026-01-03', reply: change('2026-01-04') },
  { projectId: 'b', createdAt: '2026-01-01', reply: change('2026-01-02') }, { projectId: 'b', createdAt: '2026-01-01', reply: null },
  { projectId: 'c', createdAt: '2026-01-01' }, { createdAt: '2026-01-01', reply: yes('2026-01-02') },
]).map((x) => [x.projectId, x]));
ok(r.a.kind === 'yes' && r.a.earlier === true, 'the latest answer wins, and an older link is marked');
ok(r.b.kind === 'change' && r.b.earlier === false, 'an answer on the newest link is not marked');
ok(Object.keys(r).length === 2, 'no answer, nothing shown');

for (const [w, d, beds] of [[30, 40, 3], [20, 40, 2], [40, 60, 4], [25, 50, 3], [50, 80, 5]]) for (const facing of ['North', 'East', 'South', 'West']) for (const floorsPreference of ['auto', 'single']) {
  const { layouts } = generateLayoutsDetailed({ city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1, vastuCompliance: true, parkingType: 'Open', budget: 'standard', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, floorsPreference, floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }] });
  for (const l of layouts) for (const f of l.floors) ok(JSON.stringify(planFloor(l, f.floor, 0.05)) === JSON.stringify(planFloor(planOnly(l), f.floor, 0.05)), `same plan ${w}x${d} ${facing} floor ${f.floor}`);
}
console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
