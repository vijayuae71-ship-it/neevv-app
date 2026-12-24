/**
 * Sign-up role tests. Run: node scripts/tests/accountRole.test.js
 * Checks each answer goes to the right section, and that unknown answers are refused.
 * Exits with code 1 if any check fails.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), pathMod = require('path');
const ROOT = pathMod.join(__dirname, '../..');
const OUT = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'neevv-test-'));
execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/accountRole.ts`, { stdio: 'inherit', cwd: ROOT });
const { sectionFor, isAccountRole, ACCOUNT_ROLES } = require(pathMod.join(OUT, 'accountRole.js'));

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };

check('architect goes to professional', sectionFor('Architect') === 'professional');
check('interior designer goes to professional', sectionFor('Interior designer') === 'professional');
check('homeowner goes to personal', sectionFor('Homeowner') === 'personal');
check('builder / contractor goes to personal', sectionFor('Builder / contractor') === 'personal');
check('four options offered', ACCOUNT_ROLES.length === 4);
check('unknown answer refused', !isAccountRole('Engineer'));
check('empty answer refused', !isAccountRole(''));
check('missing answer refused', !isAccountRole(undefined));
process.exit(failed ? 1 : 0);
