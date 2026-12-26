/**
 * Interior choices tests. Run: node scripts/tests/interiorChoices.test.js
 * What the architect chose in Interior must survive a save, a reopen and a change of plan, room by room. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/interiorChoices.ts src/utils/singleRoom.ts src/utils/layoutGenerator.ts src/utils/projectName.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
const at = (f) => { const hit = [path.join(OUT, f), path.join(OUT, 'utils', f)].find(fs.existsSync); return require(hit); };
const { startInterior, fitInterior, finalRooms, withRooms, interiorForCloud } = at('interiorChoices.js');
const { buildSingleRoom } = at('singleRoom.js');
const { generateLayoutsDetailed } = at('layoutGenerator.js');
const { studioProjectName, cityToday } = at('projectName.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const copy = (x) => JSON.parse(JSON.stringify(x));

const req = { city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: 30, plotDepthFt: 40, facing: 'North', fsi: 1.5, vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: 3, masterBath: 'attached', wantsPuja: true, floorsPreference: 2, floors: [{ floorLabel: 'Ground Floor', bedrooms: 3, halls: 1, kitchens: 1 }] };
const { layouts } = generateLayoutsDetailed(req), home = layouts[0];
ok(!!home, 'a home to test with');
let c = startInterior(home, 'new_build', 'traditional');
ok(c.rooms.length > 4, 'every room is in the record');
// changes in one room
const i = c.rooms.findIndex((k) => k.room.furniture.length > 1);
c = { ...c, done: true, rooms: c.rooms.map((k, x) => (x === i ? { ...k, off: [...k.off, k.room.furniture[0].id], room: { ...k.room, flooring: { ...k.room.flooring, name: 'Marble', ratePerUnit: 333 }, ceilingType: 'wooden_ceiling' } } : k)) };
const back = fitInterior(copy(interiorForCloud(c)), copy(home), 'new_build');
ok(back.rooms[i].room.flooring.name === 'Marble' && back.rooms[i].room.flooring.ratePerUnit === 333 && back.rooms[i].room.ceilingType === 'wooden_ceiling', 'floor, rate and ceiling survive a save and reopen');
ok(back.done && !back.check.length, 'a reopened interior is still finished, with nothing to check');
ok(JSON.stringify(finalRooms(back)) === JSON.stringify(finalRooms(c)), 'the drawings and the cost get the same rooms');
ok(!finalRooms(back)[i].furniture.some((f) => f.id === c.rooms[i].room.furniture[0].id), 'furniture left out stays out');
ok(fitInterior(c, home, 'new_build') === c, 'the same plan changes nothing');
// a change made on the drawings
const edited = { ...finalRooms(c)[i], floorTileSize: '800x800' }, w = withRooms(c, [edited]);
ok(w.rooms[i].room.floorTileSize === '800x800' && w.rooms[i].room.furniture.length === c.rooms[i].room.furniture.length, 'a change on the drawings is kept, and furniture left out can still be added back');
ok(String([...w.rooms[i].off].sort()) === String([...c.rooms[i].off].sort()), 'the same furniture is left out');
// the plan changes: one room grows, one is new
const plan = copy(home), all = plan.floors.flatMap((f) => f.rooms), target = all.find((r) => r.id === c.rooms[i].room.roomId), other = all.find((r) => r !== target && c.rooms.some((k) => k.room.roomId === r.id));
other.width += 0.5; plan.floors[0].rooms.push({ ...target, id: 'extra', name: 'Study', type: 'study', width: 3, depth: 3 });
const f = fitInterior(c, plan, 'new_build');
ok(f.check.includes(other.name) && f.check.includes('Study') && f.check.length === 2, `only the changed rooms are named: ${f.check}`);
ok(f.rooms.find((k) => k.room.roomId === target.id).room.flooring.name === 'Marble', 'an unchanged room keeps its choices');
ok(f.rooms.find((k) => k.room.roomId === 'extra').room.style === 'traditional', 'a new room starts from the style');
ok(fitInterior(f, plan, 'new_build') === f, 'fitting twice changes nothing');
for (const l of layouts) { const g = fitInterior(c, l, 'new_build'); ok(g && g.rooms.every((k) => l.floors.some((fl) => fl.rooms.some((r) => r.id === k.room.roomId))) && new Set(g.rooms.map((k) => k.room.roomId)).size === g.rooms.length, `${l.id}: one record for each room`); }
// other work
ok(fitInterior(c, home, 'office_design') === null, 'an office never takes the choices of a home');
const room = (type, style, widthFt = 12) => buildSingleRoom({ roomType: type, widthFt, depthFt: 12, style, doorWall: 'front', windowWall: 'rear' }).layout;
const r = startInterior(room('kitchen', 'industrial'), 'room_design', 'industrial', 'industrial');
ok(fitInterior(r, room('kitchen', 'industrial'), 'room_design', 'industrial') === r, 'a single room keeps its choices');
ok(fitInterior(r, room('kitchen', 'traditional'), 'room_design', 'traditional') === null, 'another look in the room brief starts again');
ok(fitInterior(r, room('bedroom', 'industrial'), 'room_design', 'industrial') === null, 'another room starts again');
for (const junk of [null, undefined, {}, { rooms: [] }, { flow: 'new_build', rooms: 'x' }, { flow: 'new_build', style: 'none', rooms: c.rooms }]) ok(fitInterior(junk, home, 'new_build') === null, 'a damaged record is ignored');
// names
ok(studioProjectName({ projectName: ' Residence ', plotWidthFt: 30, plotDepthFt: 40 }) === 'Residence' && studioProjectName({ plotWidthFt: 30, plotDepthFt: 40 }) === '30 × 40 ft home' && studioProjectName(null) === 'New project', 'one project name');
ok(cityToday(' bangalore ') === 'Bengaluru' && cityToday('Pune') === 'Pune', 'Bengaluru');
console.log(`${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
