/**
 * neevv studio drawing sheets. Run: node scripts/tests/studioSheets.test.js
 * Draws every sheet for several plots on all four road sides and checks: no green, no line through a word, road at the bottom, a standard scale, a north
 * arrow that agrees with the road, room names upright, and the logo in place. Then checks that neevv.in's sheets do not change when no style is set. Exits 1 on a failure.
 */
const { execSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'neevv-test-'));
try { execSync(`npx tsc --outDir ${OUT} --module commonjs --target es2019 --skipLibCheck --esModuleInterop src/utils/drawingEngine.ts src/utils/projectEstimate.ts src/utils/vectorExport.ts`, { stdio: 'pipe', cwd: ROOT }); } catch { /* the "@/" paths are resolved below */ }
const Module = require('module'), find = Module._resolveFilename;
Module._resolveFilename = function (q, ...a) { return find.call(this, q.startsWith('@/') ? path.join(OUT, q.slice(2)) : q, ...a); };
process.env.NODE_PATH = path.join(ROOT, 'node_modules'); Module._initPaths();
// a stand-in for the browser's text measuring and pictures
const width = (t, px) => [...t].reduce((s, c) => s + (/[ilI.,:;'|!]/.test(c) ? 0.28 : /[mwMW—]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : 0.51), 0) * px;
global.document = { createElement: () => ({ getContext: () => ({ font: '', measureText(t) { return { width: width(t, +(/(\d+(?:\.\d+)?)px/.exec(this.font) || [])[1] || 12) }; } }) }) };
global.Image = class { set src(h) { this.naturalWidth = 200; this.naturalHeight = 69; queueMicrotask(() => (h.includes('BROKEN') ? this.onerror() : this.onload())); } };

const { generateLayoutsDetailed, requirementsForLayout } = require(path.join(OUT, 'utils/layoutGenerator.js'));
const { designProject } = require(path.join(OUT, 'utils/projectEstimate.js'));
const { extractOpeningsSchedule } = require(path.join(OUT, 'utils/openingsExtractor.js'));
const { generateVectorDrawing, sheetIndex } = require(path.join(OUT, 'utils/drawingEngine.js'));
const { setSheetStyle, sheetLogo, hidden, strokeLines, isWall } = require(path.join(OUT, 'utils/sheetStyle.js'));
const { sheetToDXF, sheetScale } = require(path.join(OUT, 'utils/vectorExport.js'));

// the sheet as drawn, before lines are cut behind words
const style = require(path.join(OUT, 'utils/sheetStyle.js')), finish = style.finishSheet; let raw = null; style.finishSheet = (s) => { raw = s; return finish(s); };

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; if (fails < 20) console.log('FAIL', msg); } };
const green = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return g > r + 6 && g > b + 6; };
const box = (t) => { const cos = Math.cos(t.angle), sin = Math.sin(t.angle), d = t.align === 'center' ? 0 : t.align === 'right' ? -t.width / 2 : t.width / 2; return { cx: t.x + d * cos, cy: t.y + d * sin, cos, sin, hw: t.width / 2, hh: t.size * 0.36 }; };
const PLANS = ['site_plan', 'working_plan', 'terrace_plan', 'excavation', 'column_layout', 'beam_slab', 'brickwork_detail', 'electrical', 'plumbing', 'tiling_layout'];

(async () => {
  for (const [w, d, beds, facing] of [[30, 40, 2, 'North'], [30, 50, 3, 'South'], [40, 60, 3, 'East'], [30, 40, 3, 'West'], [60, 40, 4, 'West']]) {
    const base = { projectName: 'Test home', city: 'Bengaluru', state: 'Karnataka', country: 'IN', plotWidthFt: w, plotDepthFt: d, facing, fsi: 1.5, vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian', bedroomsTotal: beds, masterBath: 'attached', floorsPreference: 'auto', floors: [{ floorLabel: 'Ground Floor', bedrooms: beds, halls: 1, kitchens: 1 }] };
    const layout = generateLayoutsDetailed(base).layouts[0]; layout.openingsSchedule = layout.openingsSchedule ?? extractOpeningsSchedule(layout);
    const req = requirementsForLayout(base, layout), { structuralResult, bbsResult } = designProject(layout, req, true);
    const st = { ...structuralResult, bbsEntries: bbsResult.entries, bbsSummary: bbsResult.summary };
    const set = () => sheetIndex(req.floors.length).map((s) => ({ ...s, raw: (raw = null), v: generateVectorDrawing(s.type, layout, req, st, null, s.level ? 'FF' : 'GF'), ...(raw && { raw }) }));
    await setSheetStyle(null); const before = JSON.stringify(set());
    await setSheetStyle({ practice: 'Test Architects' }); const sheets = set();
    await setSheetStyle(null); ok(JSON.stringify(set()) === before, `${w}x${d}: neevv.in sheets changed`);
    { // the steel is counted from the plan, for the studio only
      const kinds = (r) => Object.fromEntries(r.summary.byMemberType.map((t) => [t.type, t.weightKg])), old = designProject(layout, req).bbsResult, a = kinds(bbsResult), b = kinds(old), stairs = layout.floors.filter((f) => f.rooms.some((x) => x.type === 'staircase')).length;
      ok(!b['plinth beam'] && a['plinth beam'] > 100, `${w}x${d}: plinth beam steel`); ok(['beam', 'column', 'foundation', 'lintel'].every((m) => a[m] === b[m]) && a.slab <= b.slab, `${w}x${d}: other steel changed`);
      ok(new Set(bbsResult.entries.filter((e) => e.memberType === 'staircase').map((e) => e.memberId)).size === 2 * stairs, `${w}x${d}: ${stairs} stairs need two flights each`);
      ok(!bbsResult.entries.some((e) => e.memberType === 'slab' && /stair/i.test(e.memberDescription) && e.floor < req.floors.length - 1), `${w}x${d}: slab bars over the stair opening`);
      const said = sheets.find((s) => s.type === 'water_tank').v.items.map((i) => i.text).find((t) => /^Sump \d+ L:/.test(t ?? '')), [, L, days] = /^Sump (\d+) L: about (\d+) days?\.$/.exec(said) ?? []; ok(+days >= 1 && +days * 135 <= +L, `${w}x${d}: "${said}"`);
    }
    for (const s of sheets) {
      const id = `${w}x${d} ${facing} ${s.no}`, items = s.v.items, words = items.filter((i) => i.kind === 'text' && i.text.trim());
      const bad = items.find((i) => i.kind !== 'image' && green(i.color)); ok(!bad, `${id}: green ${bad?.color}`);
      const odd = words.find((t) => /[▬━↓]/.test(t.text)); ok(!odd, `${id}: a sign the PDF cannot print, "${odd?.text}"`);
      ok(items.some((i) => i.kind === 'image' && i.href === sheetLogo().href), `${id}: no logo`);
      ok(words.some((t) => t.text === 'Test Architects') && words.some((t) => t.text === 'Test home'), `${id}: practice or project name missing`);
      const off = words.find((t) => { const b = box(t); return b.cx - Math.abs(b.cos) * b.hw < 25 || b.cx + Math.abs(b.cos) * b.hw > 2075 || b.cy < 25 || b.cy > 1460; }); ok(!off, `${id}: "${off?.text}" runs off the sheet`);
      const upside = words.find((t) => Math.cos(t.angle) < -0.01); ok(!upside, `${id}: "${upside?.text}" is upside down`);
      const lines = items.filter((i) => i.kind === 'stroke' && !isWall(i)).flatMap((i) => strokeLines(i.segs));
      let through = null;
      for (const t of words) { const o = box(t); for (const l of lines) for (let i = 1; i < l.length && !through; i++) { if (Math.max(l[i].x, l[i - 1].x) < o.cx - o.hw - 9 && Math.min(l[i].x, l[i - 1].x) > o.cx + o.hw + 9) continue; const h = hidden(l[i - 1], l[i], o); if (h && (h[1] - h[0]) * Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y) > 0.5) through = t.text; } }
      ok(!through, `${id}: a line crosses "${through}"`);
      const lost = items.find((i) => (i.segs || []).some((q) => [q.p, q.c1, q.c2].some((p) => p && !(Number.isFinite(p.x) && Number.isFinite(p.y))))); ok(!lost, `${id}: a line without a position`);
      if (s.type === 'working_plan') ok(items.filter((i) => i.kind === 'stroke' && i.color === '#5f7488').length > 12, `${id}: furniture and fittings missing`);
      if (/^section/.test(s.type)) ok(words.some((t) => t.text === 'RCC, cut') && words.some((t) => /^FFL GF/.test(t.text)) && items.some((i) => i.kind === 'fill' && i.color === '#8fa5ba'), `${id}: material key, levels or the figure missing`);
      const scale = words.map((t) => /^(?:SCALE )?1:(\d+)$/.exec(t.text)?.[1]).filter(Boolean); ok(scale.every((n) => ['5', '10', '20', '25', '50', '75', '100', '200'].includes(n)), `${id}: scale ${scale}`);
      if (['door_window_schedule', 'staircase_detail', 'wet_areas', 'typical_details', 'footing_detail', 'column_detail', 'water_tank', 'waterproofing', 'side_elevation'].includes(s.type)) ok(scale.length > 0, `${id}: a detail without a scale`);
      if (s.type === 'water_tank') ok(words.some((t) => /^Stand 300/.test(t.text)) && words.some((t) => t.text === 'Rising main, float valve'), `${id}: the overhead tank is not the ready-made tank of the BOQ`);
      if (s.type === 'stp_detail') ok(words.some((t) => /NOT TO SCALE/.test(t.text)), `${id}: the treatment diagram must say it is not to scale`);
      if (s.type === 'site_plan') ok(items.filter((i) => i.kind === 'stroke' && i.color === '#5f7488').length > 12, `${id}: the ground floor is not drawn on the plot`);
      if (!PLANS.includes(s.type)) continue;
      if (['working_plan', 'electrical', 'plumbing', 'tiling_layout'].includes(s.type)) { // a room name or door tag does not sit on a door swing, pipe or fitting
        const names = new Set(layout.floors.flatMap((f) => f.rooms.map((x) => x.name.replace(/\s*\(.*?\)\s*/g, '').toUpperCase()))), solid = s.raw.items.map((i, n) => [i, n]).filter(([i]) => i.kind === 'stroke' && i.width > 0.35 && i.color !== '#9aa7ad').flatMap(([i, n]) => strokeLines(i.segs).map((l) => [l, n]));
        s.raw.items.forEach((t, n) => {
          if (t.kind !== 'text' || t.x > 1400 || !(names.has(t.text) || /^D\d$/.test(t.text) || t.text === 'DOWN-TAKE FROM OHT')) return;
          const o = box(t); let under = 0; for (const [l, m] of solid) if (Math.abs(m - n) > 2) for (let i = 1; i < l.length; i++) { const h = hidden(l[i - 1], l[i], o); if (h) under += (h[1] - h[0]) * Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y); }
          ok(under < 45, `${id}: "${t.text}" sits on ${Math.round(under)} of the drawing`);
        });
      }
      if (s.type === 'working_plan') {
        const real = Math.max(...words.filter((t) => /^\d{4,5}$/.test(t.text)).map((t) => +t.text)), { scale: at, mixed } = sheetScale(s.v), L = sheetToDXF(s.v, at).split('\r\n'), lengths = [];
        for (let i = 0; i < L.length - 1; i += 2) if (L[i] === '0' && L[i + 1] === 'LINE') { const v = {}; for (let j = i + 2; L[j] !== '0'; j += 2) v[L[j]] = +L[j + 1]; lengths.push(Math.hypot(v[11] - v[10], v[21] - v[20])); }
        ok(at >= 50 && !mixed && lengths.some((n) => Math.abs(n - real) < 1), `${id}: the DXF is not at true size, no line of ${real}`);
      }
      ok(scale.length > 0, `${id}: no scale`);
      const n = words.find((t) => t.text === 'N' && t.y > 1300), want = { North: [0, 1], South: [0, -1], East: [1, 0], West: [-1, 0] }[facing]; // the road is at the bottom
      const at = n && [Math.sign(Math.round((n.x - 92) / 9)), Math.sign(Math.round((n.y - 1404) / 9))]; ok(n && at[0] === want[0] && at[1] === want[1], `${id}: north arrow points to ${at}`);
      const y = (re) => words.find((t) => re.test(t.text) && t.x < 1400 && t.y > 106)?.y;
      if (s.type === 'site_plan') ok(y(/^ROAD \(/) > y(/^PROPOSED/), `${id}: the road is not at the bottom`);
      if (s.type === 'working_plan') { ok(y(/^FRONT \/ ROAD SIDE/) > 900, `${id}: front is not at the bottom`); const [a, b] = ['A', 'B'].map((x) => words.find((t) => t.text === x && t.x < 1400)); ok(a.x < b.x, `${id}: grid letters run the wrong way`); }
    }
    ok(sheetToDXF(sheets[2].v).includes('Test Architects'), 'DXF has no practice name');
  }
  await setSheetStyle({ practice: 'X', logo: 'data:image/png;base64,BROKEN' }); ok(!sheetLogo().href.includes('BROKEN'), 'a broken logo gives way to neevv');
  fs.rmSync(OUT, { recursive: true, force: true });
  console.log(`${checks - fails}/${checks} checks passed`); process.exit(fails ? 1 : 0);
})();
