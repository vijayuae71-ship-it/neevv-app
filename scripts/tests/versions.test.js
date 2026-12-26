/**
 * Version tests. Run: node scripts/tests/versions.test.js
 * Numbers and times of the versions sent to a client, the request each one answers, the plain words for what changed,
 * the design key after a save, and the version on the drawing sheets. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/versions.ts src/utils/clientReply.ts src/utils/shareSnapshot.ts src/utils/renderFloorPlan.ts src/utils/proProfile.ts src/utils/projectAssets.ts src/utils/layoutGenerator.ts src/utils/drawingEngine.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename, load = Module._load;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
Module._load = function (q, ...a) { return /firebase-admin/.test(q) ? { getAdminDb: () => null } : load.call(this, q, ...a); };
process.env.NODE_PATH = path.join(ROOT, 'node_modules'); Module._initPaths();
global.document = { createElement: () => ({ getContext: () => ({ font: '', measureText(t) { return { width: t.length * 0.6 * (+(/(\d+(?:\.\d+)?)px/.exec(this.font) || [])[1] || 12) }; } }) }) };
global.Image = class { set src(h) { this.naturalWidth = 200; this.naturalHeight = 69; queueMicrotask(() => this.onload()); } };
const at = (f) => require(path.join(OUT, 'utils', f));
const V = at('versions.js'), { latestReplies } = at('clientReply.js'), { planOnly } = at('shareSnapshot.js'), { generateLayoutsDetailed, requirementsForLayout } = at('layoutGenerator.js'), { setSheetStyle } = at('sheetStyle.js'), { generateVectorDrawing, sheetIndex } = at('drawingEngine.js');
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };

ok(V.versionTime('2026-12-28T05:50:00Z') === '28 Dec 2026, 11:20 am' && V.versionTime('2026-12-28T19:05:00Z') === '29 Dec 2026, 12:35 am', 'Indian time');
const no = V.versionNumbers([{ token: 'b', createdAt: '2026-01-02' }, { token: 'a', createdAt: '2026-01-01' }, { token: 'c', createdAt: '2026-01-05', no: 3 }]);
ok(no.get('a') === 1 && no.get('b') === 2 && no.get('c') === 3, 'links from before versions are numbered by date');
const change = (at, text = 'Bigger kitchen') => ({ kind: 'change', text, at }), yes = (at) => ({ kind: 'yes', text: '', at });
ok(V.openRequest([{ at: '2026-01-01', replies: [yes('2026-01-02'), change('2026-01-03')] }]) === 'Bigger kitchen', 'the last request is filled in');
ok(V.openRequest([{ at: '2026-01-01', replies: [change('2026-01-02'), yes('2026-01-03')] }]) === '', 'a yes after it closes the request');
ok(V.openRequest([{ at: '2026-01-04', replies: [] }, { at: '2026-01-01', replies: [change('2026-01-03')] }]) === '', 'a request already answered by a version is not used again');
const r = latestReplies([{ projectId: 'p', token: 'a', studio: true, createdAt: '2026-01-01', replies: [change('2026-01-02')] }, { projectId: 'p', token: 'b', studio: true, createdAt: '2026-01-03', replies: [yes('2026-01-04')] }])[0];
ok(r.version === 2 && r.before[0].version === 1, 'an answer says which version it is about');

const brief = (beds, extra = {}) => ({ projectName: 'Test home', city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: 40, plotDepthFt: 60, facing: 'South', fsi: 1, vastuCompliance: true, parkingType: 'Open', budget: 'standard', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }], ...extra });
const make = (b) => generateLayoutsDetailed(b).layouts, say = (l, extra = {}) => ({ layout: planOnly(l), finish: 'standard', sqft: Math.round(l.builtUpAreaSqFt), facing: 'South', cost: 4486700, plot: '40 × 60 ft', ...extra });
const A = make(brief(3))[0], B = JSON.parse(JSON.stringify(A)), kitchen = B.floors[0].rooms.find((x) => x.type === 'kitchen'); kitchen.width -= 0.3;
ok(V.whatChanged(say(A), say(A)).length === 0, 'the same design has no changes');
const w = V.whatChanged(say(A), say(B)); ok(w.length === 1 && /^Kitchen: \d{4} × \d{4} mm, now \d{4} × \d{4} mm$/.test(w[0]), `kitchen size: ${w}`);
ok(V.whatChanged(say(A), say(A, { finish: 'premium', cost: 5200000 })).join('|') === 'Finish: standard, now premium|Cost: ₹40.4 – 49.4 lakh, now ₹46.8 – 57.2 lakh', 'finish and cost');
const C = make(brief(4))[0], big = V.whatChanged(say(A), say(C)); ok(big[0] === 'A new plan with 4 bedrooms, before it had 3' && big.length < 8 && !/undefined|NaN/.test(big.join()), `more bedrooms: ${big}`);
for (const l of make(brief(3))) { const all = V.whatChanged(say(A), say(l)); ok(all.length < 9 && !/undefined|NaN/.test(all.join()), 'another layout'); }
const q = requirementsForLayout(brief(3), A), back = JSON.parse(JSON.stringify({ l: A, q }, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)));
ok(V.designKey(A, q) === V.designKey(back.l, back.q), 'the key is the same after a save'); ok(V.designKey(A, q) !== V.designKey(B, q), 'the key changes with the plan');

(async () => {
  const texts = (s) => s.items.filter((i) => i.kind === 'text').map((i) => i.text), stamp = { no: 2, at: '2026-12-28T05:50:00Z', request: 'A bigger kitchen, please.' };
  const sheets = async (version) => { await setSheetStyle({ practice: 'P', version }); return sheetIndex(q.floors.length).map((s) => generateVectorDrawing(s.type, A, q, undefined, null, s.level ? 'FF' : 'GF')); };
  for (const s of await sheets({ ...stamp, sent: true })) { const t = texts(s); ok(t.includes('R2') && t.includes('Version 2, 28 Dec 2026, 11:20 am') && t.includes('MADE FOR: A bigger kitchen, please.') && t.includes('28 Dec 2026'), `${s.sheetNo}: version in the title strip`); }
  const [draft] = await sheets({ ...stamp, sent: false }); ok(texts(draft).includes('R3 draft') && texts(draft).includes('Changed after version 2, not sent yet') && !texts(draft).some((t) => /MADE FOR/.test(t)), 'a changed design is not shown as the version sent');
  const [hindi] = await sheets({ ...stamp, request: 'रसोई बड़ी करें', sent: true }); ok(!texts(hindi).some((t) => /MADE FOR/.test(t)), 'letters the sheet cannot print are left off');
  const [none] = await sheets(null); ok(texts(none).includes('P1') && !texts(none).some((t) => /version/i.test(t)), 'a design that was never sent has no version');
  console.log(`${checks - fails}/${checks} checks passed`); process.exit(fails ? 1 : 0);
})();
