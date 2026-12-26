/**
 * Client note tests. Run: node scripts/tests/clientNote.test.js
 * Builds the copy a client sees from a stand-in database: the note and the professional's name are in it, an empty note leaves
 * nothing behind, line breaks stay, and another person's project cannot be shared. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/shareSnapshot.ts src/utils/clientNote.ts src/utils/projectName.ts src/utils/proProfile.ts src/utils/renderFloorPlan.ts src/utils/projectAssets.ts src/utils/layoutGenerator.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const data = { projects: {}, proProfiles: {} };
const db = { collection: (c) => ({ doc: (id) => ({ get: async () => ({ exists: !!data[c][id], data: () => data[c][id] }) }) }) };
const Module = require('module'), load = Module._load;
Module._load = function (q, ...a) {
  if (/firebase-admin/.test(q)) return { getAdminDb: () => db };
  return load.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a);
};
const { buildSnapshot } = require(path.join(OUT, 'utils/shareSnapshot.js'));
const { cleanPro } = require(path.join(OUT, 'utils/proProfile.js'));
const { cleanNote, NOTE_MAX } = require(path.join(OUT, 'utils/clientNote.js'));
const { generateLayoutsDetailed } = require(path.join(OUT, 'utils/layoutGenerator.js'));
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
(async () => {
  const requirements = { city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: 30, plotDepthFt: 40, facing: 'North', fsi: 1, vastuCompliance: true, parkingType: 'Open', budget: 'standard', bedroomsTotal: 2, masterBath: 'attached', wantsPuja: true, floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: 2, halls: 1, kitchens: 1 }] };
  const selectedLayout = generateLayoutsDetailed(requirements).layouts[0];
  const base = { userId: 'me', name: 'Residence', requirements, selectedLayout }, id = 'project1234567890abc';
  const made = cleanPro({ businessName: 'Test Studio', personName: '  A.  <b>Person ', role: 'Architect', phone: '9876543210' });
  ok(made.pro && made.pro.personName === 'A. b Person', `name is cleaned: ${made.pro && made.pro.personName}`);
  ok(cleanPro({ businessName: 'Test Studio', role: 'Architect', phone: '9876543210' }).pro.personName === '', 'the name is optional');
  data.proProfiles.me = made.pro;
  const share = async (extra, who = 'me') => { data.projects[id] = { ...base, ...extra }; return buildSnapshot(who, id, []); };
  const a = await share({ clientNote: '  First line.\nSecond line.  ' });
  ok(a.snap && a.snap.note === 'First line.\nSecond line.', 'the note is in the client copy, with its line break');
  ok(a.snap && a.snap.pro.personName === made.pro.personName && a.snap.pro.businessName === 'Test Studio', 'the name goes with it');
  for (const [n, v] of [['missing', undefined], ['empty', ''], ['blank', ' \n '], ['not text', { x: 1 }]]) { const r = await share({ clientNote: v }); ok(r.snap && !('note' in r.snap), `${n} note is left out`); }
  ok(cleanNote('x'.repeat(5000)).length === NOTE_MAX, 'a long note is cut');
  ok((await share({ clientNote: 'x' }, 'someone')).status === 404, 'another person cannot share it');
  console.log(`${checks - fails}/${checks} checks passed`);
  process.exit(fails ? 1 : 0);
})();
