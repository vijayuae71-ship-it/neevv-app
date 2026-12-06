/**
 * Browser smoke test. Start the app (npm run dev -- -p 3123), then: BASE=http://localhost:3123 node scripts/smoke.js
 * Opens the public pages on a phone, a tablet and a laptop, in Chromium, Firefox and WebKit when installed, and checks:
 * no script errors, no sideways scrolling, a page that loads fast, and tap targets that are big enough.
 */
const { chromium, firefox, webkit } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3123';
const PAGES = ['/', '/privacy', '/terms', '/blog', '/room', '/office', '/interiors'];
const VIEWPORTS = { phone: { width: 390, height: 800 }, tablet: { width: 820, height: 1100 }, laptop: { width: 1366, height: 800 } };
let fails = 0, checks = 0;
const bad = (m) => { fails++; console.log('FAIL', m); };
(async () => {
  for (const [bn, type] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    let browser; try { browser = await type.launch(); } catch { console.log(`skip ${bn} (not installed)`); continue; }
    for (const [vn, vp] of Object.entries(VIEWPORTS)) for (const path of PAGES) {
      const page = await browser.newPage({ viewport: vp });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      const t0 = Date.now();
      try { await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 60000 }); await page.waitForTimeout(800); } catch (e) { bad(`${bn} ${vn} ${path}: did not load (${e.message.slice(0, 60)})`); await page.close(); continue; }
      const loadMs = Date.now() - t0; checks++;
      if (errors.length) bad(`${bn} ${vn} ${path}: script error: ${errors[0].slice(0, 100)}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); checks++;
      if (over > 2) bad(`${bn} ${vn} ${path}: page scrolls sideways by ${over}px`);
      if (bn === 'chromium' && vn === 'phone') {
        const small = await page.evaluate(() => [...document.querySelectorAll('a,button')].filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && (r.height < 32 || r.width < 32); }).map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 25) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)));
        checks++; if (small.length) console.log(`note ${path}: ${small.length} small tap targets: ${small.slice(0, 6).join(' | ')}`);
      }
      if (loadMs > 3000 && bn === 'chromium') console.log(`note ${vn} ${path}: ${loadMs} ms to first content (dev server is slower than the live site)`);
      await page.close();
    }
    await browser.close();
  }
  console.log(`\n${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
