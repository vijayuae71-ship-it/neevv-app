/**
 * Runs after `next build`, on the two front pages only.
 * Puts the styling their first screen needs inside the page, lets the full stylesheets load without holding the page back,
 * and asks for the heading font early. Nothing else in the page is touched.
 */
const fs = require('fs');
const path = require('path');

const PAGES = ['index.html', 'studio-home.html'];
const ROOTS = ['.next/server/app', '.next/standalone/.next/server/app'];
/** Classes that the page's first script may put on <html>, so their rules are kept too. */
const LATER = 'studio role-known resuming';
/** The tool looks inside <html>, not at <html> itself, so rules that start there are kept by name. */
const ON_HTML = /(^|[\s(])(html)?\.(studio|role-known|resuming)(?![\w-])/;

(async () => {
  const { default: Beasties } = await import('beasties');
  for (const page of PAGES) {
    const source = path.join(ROOTS[0], page);
    const html = fs.readFileSync(source, 'utf8');
    const links = html.match(/<link rel="stylesheet" href="[^"]+" data-precedence="[^"]+"\/>/g);
    if (html.includes('data-first-screen')) { console.log(`${page}: already done`); continue; }
    if (!links) throw new Error(`${page}: no stylesheets found`);
    const beasties = new Beasties({ path: '.next', publicPath: '/_next', preload: false, mergeStylesheets: true, reduceInlineStyles: false, pruneSource: false, inlineFonts: false, preloadFonts: false, keyframes: 'critical', allowRules: [ON_HTML], logLevel: 'error' });
    const copy = await beasties.process(html.replace('<html ', `<html class="${LATER}" `));
    // the Latin font rules come from the full stylesheets: their names sit behind CSS variables, which the tool cannot follow
    const sheets = links.map((l) => fs.readFileSync(path.join('.next', l.match(/href="\/_next\/([^"?]+)/)[1]), 'utf8')).join('');
    const fonts = (sheets.match(/@font-face\{[^}]*\}/g) || []).filter((f) => /-latin(-ext)?-wght-normal\./.test(f)).join('');
    const css = fonts + (copy.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).map((s) => s.replace(/<\/?style[^>]*>/g, '')).join('');
    const font = css.match(/\/_next\/static\/media\/bricolage-grotesque-latin-wght-normal\.[^)"']+\.woff2/);
    if (css.length < 5000 || !font || !/\.studio[\s{,]/.test(css)) throw new Error(`${page}: the first-screen styling looks incomplete (${css.length} characters)`);
    let out = html.replace(links[0], () => `<link rel="preload" href="${font[0]}" as="font" type="font/woff2" crossorigin=""/><style data-first-screen="">${css}</style>${links[0]}`);
    for (const link of links) out = out.replace(link, () => `${link.replace('/>', ' media="print" onload="this.media=\'all\'"/>')}<noscript>${link}</noscript>`);
    for (const root of ROOTS) { const to = path.join(root, page); if (fs.existsSync(to)) fs.writeFileSync(to, out); }
    console.log(`${page}: ${Math.round(css.length / 1024)} KB of styling in the page`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
