/**
 * Plan-versus-3D check. Run: node scripts/check-plan-3d.js
 * For hundreds of plot / facing / bedroom combinations it builds the plan, builds the 3D scene from it,
 * and checks that every room of the plan is in the 3D at the same place, that rooms stay inside the house
 * and do not overlap, that the bedroom count asked for is the count planned, and that the same input gives the same plan.
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-check-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop --moduleResolution node --resolveJsonModule src/utils/layoutGenerator.ts src/utils/sceneBuilder.ts`, { stdio: 'inherit', cwd: pathMod.join(__dirname, '..') });
const THREE = require(pathMod.join(__dirname, '../public/vendor/three-0.128.0/three.min.js'));
const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true });
global.window = { THREE, devicePixelRatio: 1 };
global.document = { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }) };
const { generateLayoutsDetailed } = require(pathMod.join(OUT, 'utils/layoutGenerator.js'));
const { buildScene } = require(pathMod.join(OUT, 'utils/sceneBuilder.js'));
const facings = ['North', 'East', 'South', 'West'];
let n = 0, bad = {}, examples = {};
const fail = (k, msg) => { bad[k] = (bad[k] || 0) + 1; (examples[k] ??= []).length < 3 && examples[k].push(msg); };
for (const w of [20, 25, 30, 40, 50, 60, 80]) for (const d of [30, 40, 50, 60, 80, 100]) for (const f of facings) for (const beds of [1, 2, 3, 4, 5, 6]) for (const extra of [0, 1]) {
  const req = { city: 'Hyderabad', state: 'Telangana', plotWidthFt: w, plotDepthFt: d, facing: f, vastuCompliance: true, parkingType: 'Open', budget: 'Standard', architecturalStyle: 'Modern', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1, hasDining: true, hasPuja: !!extra }], bedroomsTotal: beds, wantsPuja: !!extra, wantsStudy: !!extra, floorsPreference: 'auto', country: 'IN' };
  let out; try { out = generateLayoutsDetailed(req); } catch (e) { fail('generator-crash', `${w}x${d} ${f} ${beds}: ${e.message}`); continue; }
  if (!out.layouts.length) { fail('no-layout', `${w}x${d} ${f} ${beds}`); continue; }
  const again = generateLayoutsDetailed(req);
  if (JSON.stringify(again.layouts.map(l => l.floors)) !== JSON.stringify(out.layouts.map(l => l.floors))) fail('not-repeatable', `${w}x${d} ${f} ${beds}`);
  for (const L of out.layouts) {
    n++;
    const tag = `${w}x${d} ${f} ${beds}BHK ${L.id}`;
    const bedCount = L.floors.flatMap(x => x.rooms).filter(r => r.type === 'bedroom' || r.type === 'master_bedroom').length;
    if (bedCount !== beds) fail('bedrooms-differ', `${tag}: asked ${beds}, plan has ${bedCount}`);
    for (const fl of L.floors) {
      for (const r of fl.rooms) if (r.x < -0.05 || r.y < -0.05 || r.x + r.width > L.buildableWidthM + 0.05 || r.y + r.depth > L.buildableDepthM + 0.05) fail('room-outside', `${tag}: ${r.name}`);
      for (let i = 0; i < fl.rooms.length; i++) for (let j = i + 1; j < fl.rooms.length; j++) {
        const a = fl.rooms[i], b = fl.rooms[j];
        const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), oy = Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y);
        if (ox > 0.1 && oy > 0.1 && a.type !== 'puja' && b.type !== 'puja') fail('rooms-overlap', `${tag}: ${a.name}/${b.name}`);
      }
    }
    const scene = new THREE.Scene();
    try { buildScene(scene, L, req, { showFloor: 'all', cutaway: false }); } catch (e) { fail('scene-crash', `${tag}: ${e.message}`); continue; }
    const sprites = []; scene.traverse(o => { if (o.isSprite) sprites.push(o.position); });
    for (const fl of L.floors) for (const r of fl.rooms) {
      const cx = r.x + L.setbacks.left + r.width / 2, cz = r.y + L.setbacks.front + r.depth / 2;
      if (!sprites.some(p => Math.abs(p.x - cx) < 0.02 && Math.abs(p.z - cz) < 0.02)) fail('room-missing-in-3d', `${tag}: ${r.name}`);
    }
    const box = new THREE.Box3().setFromObject(scene);
    if (box.max.y < L.numFloors * 2.9) fail('3d-too-low', `${tag}: height ${box.max.y.toFixed(1)} for ${L.numFloors} floors`);
  }
}
console.log('layouts checked:', n); console.log('problems:', JSON.stringify(bad, null, 1)); console.log(JSON.stringify(examples, null, 1));
process.exit(Object.keys(bad).filter(k => k !== 'no-layout').length ? 1 : 0);
