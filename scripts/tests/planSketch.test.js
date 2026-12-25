/**
 * Floor plan drawing tests. Run: node scripts/tests/planSketch.test.js
 * Plans 30x40 and 40x60 plots with 2 and 3 bedrooms on all four road sides, and checks that the drawing shows the planner's own
 * rooms, doors and windows in place, and that no name or furniture covers a door, a wall or another name. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/layoutGenerator.ts src/utils/planSketch.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const { generateLayoutsDetailed } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { planFloor } = require(path.join(OUT, 'utils/planSketch.js'));

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; if (fails < 20) console.log('FAIL', msg); } };
const hits = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
let layouts = 0; const noName = {}, noDoor = {}, inWall = {};
for (const [w, d] of [[30, 40], [40, 60]]) for (const beds of [2, 3]) for (const facing of ['North', 'South', 'East', 'West']) {
  const list = generateLayoutsDetailed({ city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1, vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1, hasDining: true, hasPuja: true }] }).layouts;
  ok(list.length > 0, `${w}x${d} ${beds} ${facing}: a layout`);
  for (const l of list) { layouts++; for (const f of l.floors) for (const px of [0.02, 0.045, 0.08]) {
    const p = planFloor(l, f.floor, px), t = `${w}x${d} ${beds} beds ${facing} ${l.name} floor ${f.floor} at ${px}`;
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
    if (px === 0.045) {
      p.unlabelled.forEach((r) => { noName[r] = (noName[r] || 0) + 1; });
      if (!src.some((o) => /stair/i.test(o.room) && o.type === 'door')) noDoor[f.floor] = (noDoor[f.floor] || 0) + 1;
      p.doors.forEach((q) => { if (p.outer.some((b) => hits(b, q.gap) && Math.min(q.gap.w, q.gap.h) < 200)) { const r = p.rooms.find((x) => x.id === q.roomId); const by = Math.max(...p.outer.filter((b) => hits(b, q.gap)).map((b) => (q.gap.w > q.gap.h ? Math.min(b.x + b.w, q.gap.x + q.gap.w) - Math.max(b.x, q.gap.x) : Math.min(b.y + b.h, q.gap.y + q.gap.h) - Math.max(b.y, q.gap.y)))); inWall[r.name] = Math.max(inWall[r.name] || 0, by); } });
    }
  } }
}
console.log(`${layouts} layouts. ${checks - fails}/${checks} checks passed`);
console.log('For information. Rooms too small for a name:', noName, '| floors whose stair has no opening in the planner:', noDoor, '| furthest an inner door runs into an outer wall, mm:', inWall);
if (fails) process.exit(1);
