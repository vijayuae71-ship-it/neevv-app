/**
 * Floor plan drawing tests. Run: node scripts/tests/planSketch.test.js
 * Plans 30x40 and 40x60 plots with 2 and 3 bedrooms on all four road sides, and checks that the drawing shows the planner's own
 * rooms, doors and windows in place, that the stair is open to its lobby, that the BOQ counts the walls drawn, and that no name or furniture covers a door, a wall or another name. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/layoutGenerator.ts src/utils/planSketch.ts src/utils/quantityTakeoff.ts src/utils/drawingEngine.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
process.env.NODE_PATH = path.join(ROOT, 'node_modules'); Module._initPaths(); // for packages the drawing engine loads
const { generateLayoutsDetailed } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { openSpans, wallPieces } = require(path.join(OUT, 'utils/buildingModel.js'));
const { computeTakeoff } = require(path.join(OUT, 'utils/quantityTakeoff.js'));
const { planFloor } = require(path.join(OUT, 'utils/planSketch.js'));

const { roomClearM } = require(path.join(OUT, 'utils/drawingEngine.js'));

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; if (fails < 20) console.log('FAIL', msg); } };
const hits = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
let tables = 0, layouts = 0; const noName = {};
for (const [w, d] of [[30, 40], [40, 60]]) for (const beds of [2, 3]) for (const facing of ['North', 'South', 'East', 'West']) {
  const list = generateLayoutsDetailed({ city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1, vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1, hasDining: true, hasPuja: true }] }).layouts;
  ok(list.length > 0, `${w}x${d} ${beds} ${facing}: a layout`);
  for (const l of list) {
    // the size on the plan and in the tables is the clear size printed on the working drawings
    const sheet = roomClearM(l, { plotWidthFt: w, plotDepthFt: d, facing, floors: l.floors.map((f) => ({ floorLabel: f.floorLabel })) });
    for (const f of l.floors) for (const r of planFloor(l, f.floor, 0.06).rooms) {
      const s = sheet[r.id];
      ok(s && Math.abs(s.width * 1000 - r.clear.w) <= 1 && Math.abs(s.depth * 1000 - r.clear.h) <= 1, `${w}x${d} ${beds} ${facing} ${r.name}: ${r.clear.w} × ${r.clear.h} on the plan, ${s && Math.round(s.width * 1000)} × ${s && Math.round(s.depth * 1000)} on the sheet`);
    }
    layouts++; for (const f of l.floors) for (const px of [0.02, 0.045, 0.08]) for (const studio of [false, true]) {
    const p = planFloor(l, f.floor, px, true, studio), t = `${w}x${d} ${beds} beds ${facing} ${l.name} floor ${f.floor} at ${px}${studio ? ' studio' : ''}`;
    const src = l.openingsSchedule.openings.filter((o) => (o.floor ?? 0) === f.floor), n = (door) => src.filter((o) => (o.type === 'door') === door).length;
    ok(p.doors.length === n(true), `${t}: ${p.doors.length} of ${n(true)} doors`);
    ok(p.windows.length === n(false), `${t}: ${p.windows.length} of ${n(false)} windows`);
    // every opening sits where the planner put it: same centre, same width
    for (const o of src) {
      const r = f.rooms.find((q) => q.id === o.roomId), h = o.face === 'front' || o.face === 'rear';
      const c = h ? p.W - r.x * 1000 - o.positionMm : p.H - r.y * 1000 - o.positionMm;
      ok([...p.doors, ...p.windows].some(({ gap: g, roomId }) => roomId === r.id && Math.abs((h ? g.x + g.w / 2 : g.y + g.h / 2) - c) < 3 && Math.abs((h ? g.w : g.h) - o.widthMm) < 3), `${t}: ${o.type} of ${o.room} in place`);
    }
    ok(p.windows.every((q) => Math.min(q.gap.w, q.gap.h) === 230), `${t}: windows are in 230 mm outer walls`);
    ok(p.inner.every((b) => b.w === 115 || b.h === 115) && p.outer.every((b) => b.w === 230 || b.h === 230), `${t}: wall thickness`);
    ok([...p.inner, ...p.outer].every((b) => within(b, { x: 0, y: 0, w: p.W, h: p.H })), `${t}: walls stay in the building`);
    const swings = p.doors.filter((q) => q.swing).map((q) => q.swing);
    p.labels.forEach((q, i) => {
      const room = p.rooms.find((r) => r.id === q.roomId);
      ok(!room || within(q.box, room.box), `${t}: ${q.lines.join(' ')} is inside its room`);
      ok(!p.labels.some((o, j) => j > i && hits(o.box, q.box)), `${t}: ${q.lines.join(' ')} covers another name`);
      ok(!p.furniture.some((o) => hits(o.box, q.box)), `${t}: ${q.lines.join(' ')} is over furniture`);
      ok(!swings.some((o) => hits(o, q.box)), `${t}: ${q.lines.join(' ')} is over a door`);
    });
    ok(!swings.some((s) => [...p.inner, ...p.outer].some((w) => hits(s, w))), `${t}: a door swings through a wall`);
    p.furniture.forEach((q, i) => {
      ok(!swings.some((o) => hits(o, q.box)), `${t}: ${q.kind} blocks a door`);
      ok(!p.furniture.some((o, j) => j > i && hits(o.box, q.box)), `${t}: ${q.kind} overlaps`);
    });
    // studio: a chair can be pulled out on both long sides of a dining table
    if (studio) for (const q of p.furniture.filter((x) => x.kind === 'dining table')) {
      const b = q.box, tall = b.w > b.h, room = p.rooms.find((x) => x.id === q.roomId).box, a = tall ? { x: b.x - 450, y: b.y, w: b.w + 900, h: b.h } : { x: b.x, y: b.y - 450, w: b.w, h: b.h + 900 };
      ok(within(a, room) && !swings.some((o) => hits(o, a)) && !p.furniture.some((o) => o !== q && hits(o.box, a)), `${t}: no room to pull out a dining chair`);
      tables++;
    }
    if (px === 0.045 && !studio) {
      p.unlabelled.forEach((r) => { noName[r] = (noName[r] || 0) + 1; });
      // the stair opens to the hall or lobby, and nothing is drawn across the way in
      const stair = f.rooms.find((r) => r.type === 'staircase'), face = stair?.openTo?.[0], span = stair && face ? openSpans(stair, f.rooms, face) : [];
      ok(span.length === 1 && span[0][1] - span[0][0] >= 0.9, `${t}: stair opens to the lobby`);
      if (span.length) {
        const [u, v] = span[0], x = p.W - (face === 'left' ? stair.x : stair.x + stair.width) * 1000, mouth = { x: x - 40, y: p.H - v * 1000 + 130, w: 80, h: (v - u) * 1000 - 260 };
        ok(![...p.inner, ...p.outer].some((q) => hits(q, mouth)), `${t}: no wall across the stair`);
      }
      // a door fits between its side walls
      ok(!p.doors.some((q) => [...p.inner, ...p.outer].some((o) => { const h = q.gap.w > q.gap.h; return hits(o, q.gap) && (h ? o.h > q.gap.h + 200 : o.w > q.gap.w + 200) && Math.min(o.w, o.h) < 240; })), `${t}: a door runs into a side wall`);
      // the quantities count the walls that are drawn
      const len = (...k) => wallPieces(l, f.floor).filter((q) => k.includes(q.kind)).reduce((n, q) => n + q.b - q.a, 0), q = computeTakeoff(l).floors[f.floor];
      ok(Math.abs(q.externalWallLenM - len('outer', 'balcony')) < 0.05, `${t}: outer wall ${q.externalWallLenM} m counted, ${len('outer', 'balcony').toFixed(2)} drawn`);
      ok(Math.abs(q.internalWallLenM - len('inner')) < 0.05, `${t}: inner wall ${q.internalWallLenM} m counted, ${len('inner').toFixed(2)} drawn`);
    }
  } }
}
// neevv studio: same rooms and sizes, a 4-seat table in every living and dining room, and a kitchen door that leaves the counter whole
for (const [w, d] of [[30, 40], [30, 50], [40, 40], [40, 60], [60, 40]]) for (const beds of [2, 3]) for (const facing of ['North', 'South', 'East', 'West']) for (const fsi of [1, 1.75]) {
  const brief = { city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi, vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: 2, halls: 1, kitchens: 1, hasDining: true, hasPuja: true }] };
  const home = generateLayoutsDetailed(brief).layouts, studio = generateLayoutsDetailed({ ...brief, studioPlan: true }).layouts, size = (l) => l.floors.map((f) => f.rooms.filter((r) => !/niche/i.test(r.name)).map((r) => [r.name, r.x, r.y, r.width, r.depth].join()).join(';')).join('|');
  ok(home.length === studio.length, `${w}x${d} ${beds} ${facing} ${fsi}: ${studio.length} studio layouts, ${home.length} before`);
  studio.forEach((l, i) => {
    const t = `${w}x${d} ${beds} ${facing} ${fsi} ${l.name}`, p = planFloor(l, 0, 0.05, true, true), wt = p.furniture.find((q) => q.kind === 'worktop');
    ok(home[i] && size(l) === size(home[i]) && l.vastuScore === home[i].vastuScore, `${t}: studio changes a room or the Vastu score`);
    if (p.rooms.some((r) => /dining/i.test(r.name))) ok(p.furniture.some((q) => q.kind === 'dining table'), `${t}: no dining table`);
    ok(wt && Math.max(wt.box.w, wt.box.h) >= 2000, `${t}: kitchen counter under 2 m`);
  });
}
console.log(`${layouts} layouts, ${tables} dining tables. ${checks - fails}/${checks} checks passed`);
console.log('Rooms too small for a name:', noName);
if (fails) process.exit(1);
