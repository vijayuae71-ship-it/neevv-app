/**
 * City rate table tests. Run: node scripts/tests/cityRates.test.js
 * Checks Bengaluru / Bangalore lookup, the unverified label, and that a missing city returns nothing.
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-test-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/cityRates.ts`, { stdio: 'inherit', cwd: ROOT });
const { getCityRate, rateNote } = require(pathMod.join(OUT, 'cityRates.js'));

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };

const a = getCityRate('Bengaluru', 'cement_opc53');
ok(a && a.rate === 380, 'Bengaluru OPC 53 rate found');
ok(getCityRate('Bangalore', 'steel_fe500d')?.rate === 72000, 'Bangalore alias maps to Bengaluru');
ok(getCityRate(' BENGALURU ', 'cement_ppc')?.rate === 360, 'lookup ignores case and spaces');
ok(a && a.status === 'unverified', 'seeded rate is marked unverified');
ok(rateNote(a) === 'Unverified national default', 'unverified rate is labelled as such');
ok(getCityRate('Pune', 'cement_opc53') === undefined, 'city without a table returns nothing');
ok(getCityRate(undefined, 'cement_opc53') === undefined, 'missing city returns nothing');
ok(getCityRate('Bengaluru', 'rmc_m20') === undefined, 'material not in the table returns nothing');

console.log(`${checks - fails}/${checks} checks passed`);
if (fails) process.exit(1);
