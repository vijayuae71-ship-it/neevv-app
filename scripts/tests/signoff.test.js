/**
 * Client sign-off tests. Run: node scripts/tests/signoff.test.js
 * Names and signatures that are accepted, the words signed, the code of a record, and what the architect is told. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/signoff.ts src/utils/clientReply.ts src/utils/versionStore.ts src/utils/versions.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename, load = Module._load;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
Module._load = function (q, ...a) { return /firebase-admin/.test(q) ? { getAdminDb: () => null } : load.call(this, q, ...a); };
process.env.NODE_PATH = path.join(ROOT, 'node_modules'); Module._initPaths();
const at = (f) => require(path.join(OUT, 'utils', f));
const S = at('signoff.js'), R = at('clientReply.js'), D = at('versionStore.js'), V = at('versions.js');
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };

ok(S.cleanName('  Asha   Rao ') === 'Asha Rao' && S.cleanName('आशा राव') === 'आशा राव', 'names in any script');
for (const bad of ['', '  ', 'A', '12345', '...', null, {}, '\u200b\u202e']) ok(S.cleanName(bad) === '', `not a name: ${JSON.stringify(bad)}`);
ok(S.cleanName('Asha\u202e Rao\n').length === 8 && S.cleanName('x'.repeat(500)).length === S.NAME_MAX, 'hidden marks and long names');
const good = S.strokesPath([[[50, 100], [150, 60], [250, 180]], [[300, 200]]]);
ok(good === 'M50 100L150 60L250 180M300 200L300 200' && S.cleanSignature(good) === good, 'pen strokes');
for (const bad of ['', 'M1 1', 'M10 10L12 12', 'M601 10L10 10L300 100', 'M10 261L300 10', 'M10 10L300 10"/><script>', good + 'Z', 'M10 10L' + '9'.repeat(9) + ' 1', 'M1 1L1 1' + 'L5 5'.repeat(9000), 7]) ok(S.cleanSignature(bad) === '', `not a signature: ${String(bad).slice(0, 30)}`);
const words = S.signStatement(2, '2026-12-28T05:50:00Z', 'Test home', 4486700);
ok(/version 2 of Test home, sent on 28 Dec 2026, 11:20 am/.test(words) && /₹40\.4 – 49\.4 lakh/.test(words) && /estimate/.test(words), 'the words signed');
ok(!/cost|₹/.test(S.signStatement(1, '2026-12-28T05:50:00Z', 'Test home', null)), 'no cost is mentioned when none was shown');

const s = { no: 2, name: 'Asha Rao', signature: good, statement: words, at: '2026-12-29T05:50:00Z' };
const doc = { token: 't', createdAt: '2026-12-28T05:50:00Z', snapshot: { title: 'Test home', cost: { total: 4486700 }, rooms: [{ a: 1, b: undefined }] }, version: { no: 2, request: 'Bigger kitchen', changes: ['a'] } };
const signed = { ...doc, signoff: { ...s, code: D.seal(doc, s) } };
ok(/^([0-9A-F]{4}-){3}[0-9A-F]{4}$/.test(signed.signoff.code), 'code');
const flip = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : Array.isArray(v) ? v.map(flip) : v);
const back = flip(JSON.parse(JSON.stringify(signed)));
ok(D.sealedSignoff(back).code === signed.signoff.code, 'the code holds after a save'); ok(D.sealedSignoff(doc) === null, 'not signed');
console.error = () => {};
for (const edit of [(d) => { d.snapshot.cost.total = 1; }, (d) => { d.signoff.name = 'Someone Else'; }, (d) => { d.signoff.at = '2026-12-30T05:50:00Z'; }, (d) => { d.version.request = 'x'; }, (d) => { d.signoff.signature += 'M1 1L9 9'; }, (d) => { d.createdAt = 'x'; }]) { const d = JSON.parse(JSON.stringify(signed)); edit(d); ok(D.sealedSignoff(d).code === '', `an edited record is noticed: ${edit}`); }

const yes = { kind: 'yes', text: '', at: '2026-01-02' }, sign = { name: 'Asha Rao', at: '2026-01-03' };
const one = { projectId: 'p', token: 'a', studio: true, createdAt: '2026-01-01', replies: [yes], signoff: sign };
let r = R.latestReplies([one])[0];
ok(r.kind === 'signed' && r.name === 'Asha Rao' && r.version === 1 && r.before[0].kind === 'yes' && r.unsigned === undefined, 'the signature is the latest word');
r = R.latestReplies([one, { projectId: 'p', token: 'b', studio: true, createdAt: '2026-01-05' }])[0]; ok(r.unsigned === 2, 'a newer version is not signed yet');
r = R.latestReplies([one, { projectId: 'p', token: 'b', studio: true, createdAt: '2026-01-05', signoff: { name: 'A B', at: '2026-01-06' } }])[0]; ok(r.version === 2 && r.unsigned === undefined, 'and then it is');
ok(R.addReply(one, { kind: 'change', text: 'x', at: '2026-01-04' }).every((x) => x.kind !== 'signed'), 'the signature is not copied into the answers'); ok('error' in R.cleanReply('signed', ''), 'an answer cannot pass for a signature');
ok(V.openRequest([{ at: '2026-01-01', replies: [{ kind: 'change', text: 'x', at: '2026-01-02' }, { kind: 'signed', text: '', at: '2026-01-03' }] }]) === '', 'signing closes the request');
const stamp = { no: 2, at: '2026-12-28T05:50:00Z', request: 'A bigger kitchen.' };
ok(V.sheetVersion({ ...stamp, sent: true, signedAt: s.at }).reason === 'APPROVED BY CLIENT: signed 29 Dec 2026   •   MADE FOR: A bigger kitchen.' && V.sheetVersion({ ...stamp, sent: false, signedAt: s.at }).reason === '', 'the drawings say it only for the version signed');
console.log(`${checks - fails}/${checks} checks passed`); process.exit(fails ? 1 : 0);
