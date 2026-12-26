import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PlanSketch } from '@/components/PlanSketch';
import { formatCostRange } from './projectEstimate';
import { loadImage } from './sheetStyle';
import { PAD, roomSizes, type SignedVersion } from './signoff';
import { versionTime } from './versions';

/**
 * The sign-off sheet: one page with what was agreed and the signature, then a page for each floor.
 * Pages are painted in the browser, so a name or request in any script is printed as it was written.
 */
const W = 1240, H = 1754, M = 100, SCALE = 1.5; // A4 at 150 dots an inch, painted finer
const INK = '#17263A', SOFT = '#465567';
const BODY = '"Inter Variable", Inter, system-ui, sans-serif', HEAD = `"Bricolage Grotesque Variable", ${BODY}`;

async function planPicture(d: SignedVersion, floor: number): Promise<HTMLImageElement> {
  const s = d.snapshot.studio!, box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-3000px;top:0;width:620px'; box.setAttribute('aria-hidden', 'true'); document.body.appendChild(box);
  const root = createRoot(box);
  try {
    root.render(createElement(PlanSketch, { layout: s.layout, facing: s.facing, floorIndex: floor, bare: true }));
    for (let i = 0; i < 40 && !box.querySelector('svg'); i++) await new Promise((r) => setTimeout(r, 25));
    await new Promise((r) => setTimeout(r, 120)); // the labels settle to the width
    const svg = box.querySelector('svg')!.cloneNode(true) as SVGSVGElement, [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', '1600'); svg.setAttribute('height', String(Math.round((1600 * h) / w)));
    return await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`);
  } finally { root.unmount(); box.remove(); }
}

class Page {
  canvas = document.createElement('canvas'); c: CanvasRenderingContext2D; y = M;
  constructor() {
    this.canvas.width = W * SCALE; this.canvas.height = H * SCALE;
    this.c = this.canvas.getContext('2d')!; this.c.scale(SCALE, SCALE); this.c.fillStyle = '#fff'; this.c.fillRect(0, 0, W, H); this.c.textBaseline = 'alphabetic';
  }
  private lines(text: string, width: number): string[] {
    return text.split('\n').flatMap((para) => {
      const out: string[] = []; let line = '';
      for (let word of para.split(' ')) {
        if (this.c.measureText(line ? `${line} ${word}` : word).width <= width) { line = line ? `${line} ${word}` : word; continue; }
        if (line) out.push(line);
        while (this.c.measureText(word).width > width) { let n = word.length - 1; while (n > 1 && this.c.measureText(word.slice(0, n)).width > width) n--; out.push(word.slice(0, n)); word = word.slice(n); }
        line = word;
      }
      return [...out, line];
    });
  }
  text(t: string, size: number, o: { bold?: boolean; head?: boolean; soft?: boolean; x?: number; width?: number } = {}): void {
    const c = this.c, x = o.x ?? M; c.font = `${o.head ? 700 : o.bold ? 700 : 400} ${size}px ${o.head ? HEAD : BODY}`; c.fillStyle = o.soft ? SOFT : INK;
    for (const l of this.lines(t, o.width ?? W - M - x)) { this.y += size * 1.12; c.fillText(l, x, this.y); this.y += size * 0.33; }
  }
  row(name: string, value: string): void { const y = this.y; this.text(name, 23, { soft: true, width: 250 }); const a = this.y; this.y = y; this.text(value, 23, { x: M + 270 }); this.y = Math.max(a, this.y) + 5; }
  line(gap = 24, colour = INK): void { this.y += gap; this.c.strokeStyle = colour; this.c.lineWidth = 1.5; this.c.beginPath(); this.c.moveTo(M, this.y); this.c.lineTo(W - M, this.y); this.c.stroke(); this.y += gap; }
  foot(t: string): void { this.y = H - 88; this.text(t, 18, { soft: true }); }
}

/** Pictures as the pages of an A4 PDF. */
function picturesToPDF(pages: { data: Uint8Array; w: number; h: number }[], title: string): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []; let size = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (body: () => void) => { at.push(size); put(`${at.length} 0 obj\n`); body(); put('\nendobj\n'); };
  const utf16 = '<FEFF' + [...Array(title.length)].map((_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>';
  put('%PDF-1.4\n');
  obj(() => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(() => put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`));
  obj(() => put(`<< /Title ${utf16} /Producer (neevv studio) >>`));
  pages.forEach((p, i) => {
    const n = 4 + i * 3, ops = 'q 595.28 0 0 841.89 0 0 cm /Im Do Q';
    obj(() => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    obj(() => put(`<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`));
    obj(() => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>\nstream\n`); put(p.data); put('\nendstream'); });
  });
  const xref = size;
  put(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

const SIDE = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();

function cut(p: Page, t: string, width: number): string {
  p.c.font = `400 19px ${BODY}`;
  while (t.length > 4 && p.c.measureText(t).width > width) t = t.replace(/…$/, '').slice(0, -1).trimEnd() + '…';
  return t;
}

export async function signoffPages(d: SignedVersion): Promise<HTMLCanvasElement[]> {
  const s = d.snapshot, studio = s.studio!, g = d.signoff;
  if (!g.code) throw new Error('This record no longer matches what was signed.');
  await Promise.all(['400 23px "Inter Variable"', '700 23px "Inter Variable"', '700 60px "Bricolage Grotesque Variable"'].map((f) => document.fonts.load(f).catch(() => undefined)));
  const logo = s.pro?.logo ? await loadImage(s.pro.logo).catch(() => null) : null;
  const foot = `${s.title}, version ${d.no}. Signed by ${g.name}, ${versionTime(g.at)}. Record ${g.code}.`;
  const p = new Page();
  if (logo) { const h = Math.min(80, (300 * logo.naturalHeight) / Math.max(1, logo.naturalWidth)); p.c.drawImage(logo, M, p.y, (h * logo.naturalWidth) / Math.max(1, logo.naturalHeight), h); p.y += h + 14; }
  if (s.pro) p.text([s.pro.businessName, s.pro.personName].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), 23, { bold: true });
  p.line();
  p.text('Client sign-off', 26, { soft: true }); p.text(s.title, 54, { head: true }); p.text(`Version ${d.no}, sent ${versionTime(d.at)}`, 25);
  p.line();
  for (const f of s.facts) if (f.value && f.value !== '-') p.row(f.label === 'Facing' ? 'Road side' : f.label, f.label === 'Facing' ? SIDE(f.value) : f.label === 'Built-up area' ? `${studio.sqft.toLocaleString('en-IN')} sq ft` : f.value);
  p.row('Finish', SIDE(studio.finish));
  if (s.cost) p.row('Cost range', `${formatCostRange(s.cost.total)}, an estimate`);
  if (d.request) p.row('Made for', `“${d.request.replace(/\s+/g, ' ')}”`);
  if (d.changes.length) p.row(`Since version ${d.no - 1}`, d.changes.join('\n'));
  // the signature stays whole: with a very long request it starts the next page
  const pages = [p]; let q = p;
  if (p.y > H - 700) { p.foot(foot); q = new Page(); pages.push(q); } else q.line();
  q.text(g.statement, 25); q.y += 20;
  const w = 460, h = (w * PAD.h) / PAD.w;
  q.c.save(); q.c.translate(M, q.y); q.c.scale(w / PAD.w, w / PAD.w); q.c.strokeStyle = INK; q.c.lineWidth = 5; q.c.lineCap = q.c.lineJoin = 'round'; q.c.stroke(new Path2D(g.signature)); q.c.restore();
  q.y += h; q.c.fillStyle = INK; q.c.fillRect(M, q.y, w, 1.5); q.y += 8;
  q.text(g.name, 28, { bold: true }); q.text(`Signed on ${versionTime(g.at)}, Indian time`, 23); q.text(`Record ${g.code}`, 20, { soft: true });
  q.foot('Signed on the client’s own link in neevv studio. The plans that were approved are on the next pages.');
  for (const f of studio.layout.floors) {
    const page = new Page(), img = await planPicture(d, f.floor), rooms = roomSizes(studio.layout).find((x) => x.floor === f.floor)!.rooms;
    const COLS = 3, per = Math.ceil(rooms.length / COLS), list = per * 29 + 70, col = (W - 2 * M) / COLS;
    page.text(`${SIDE(f.floorLabel)} plan`, 40, { head: true }); page.text(`${s.title}, version ${d.no}. Room sizes in mm.`, 23, { soft: true }); page.line(18);
    const k = Math.min((W - 2 * M) / img.naturalWidth, (H - page.y - 130 - list) / img.naturalHeight), iw = img.naturalWidth * k;
    page.c.drawImage(img, (W - iw) / 2, page.y + 10, iw, img.naturalHeight * k);
    page.y = H - 110 - list; page.text('Every room, clear size in mm', 22, { bold: true });
    const top = page.y + 4;
    rooms.forEach((r, i) => { const x = M + Math.floor(i / per) * col; page.y = top + (i % per) * 29; page.text(cut(page, r.name, col - 170), 19, { soft: true, x, width: col }); page.y = top + (i % per) * 29; page.text(r.size, 19, { x: x + col - 150, width: 150 }); });
    page.foot(foot); pages.push(page);
  }
  return pages.map((x) => x.canvas);
}

export async function downloadSignoff(d: SignedVersion): Promise<void> {
  const pages = await Promise.all((await signoffPages(d)).map(async (cv) => {
    const blob = await new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('The page could not be drawn.'))), 'image/jpeg', 0.92));
    return { data: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height };
  }));
  const title = `${d.snapshot.title}, version ${d.no}, client sign-off`, url = URL.createObjectURL(new Blob([picturesToPDF(pages, title) as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = `${title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.pdf`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
