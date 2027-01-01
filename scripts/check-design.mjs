#!/usr/bin/env node
// Design check for Life Hub (see docs/design-system.md). Plain Node, no packages, so any task can run it:
//   node scripts/check-design.mjs            report + fail on anything worse than scripts/design-baseline.json
//   node scripts/check-design.mjs --report   print the full report, never fail
//   node scripts/check-design.mjs --write-baseline   ONLY when Randy has okayed a change that adds colours
//   node scripts/check-design.mjs --json     tokens per look + results, for the design-system preview page
//
// What it checks (each one is a rule Randy has given more than once):
//  1. Contrast: every text/background token pair, in every look (Classic, Christmas, Comic, Art Deco) and both
//     day and night, must reach WCAG 2.1 AA: 4.5 to 1 for text, 3 to 1 for large titles and outlines.
//  2. Hard-coded colours: colours typed straight into a style rule (not a --token) or a .tsx file. A theme can't
//     reach those, which is how the + pop-out kept its old colours. Counts may only go down.
//  3. The banned button: a white (or near-white) button with a yellow edge or offset shadow, anywhere.
//  4. Pop-outs portalled to <body>: outside .sk-app no theme reaches them (only the full-screen Motivate and
//     Bedtime overlays carry their own palette on purpose).
//  5. Night borders: in night mode, glass edges should read dark, never as white lines (warning only).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const BASELINE = join(ROOT, 'scripts/design-baseline.json');
const args = new Set(process.argv.slice(2));

// ── CSS parsing (just enough: top-level rules and rules inside @media/@supports) ───────────────────────────
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
function rules(css) {
  const out = [];
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const sel = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (sel.startsWith('@')) { if (/^@(media|supports|container|layer)/.test(sel)) walk(body); }
      else out.push({ sel, body });
      i = j;
    }
  };
  walk(stripComments(css));
  return out;
}
function decls(body) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i <= body.length; i++) {
    const c = body[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    if ((c === ';' && depth === 0) || i === body.length) {
      const d = body.slice(start, i).trim(); start = i + 1;
      const k = d.indexOf(':');
      if (k > 0) out.push([d.slice(0, k).trim(), d.slice(k + 1).trim().replace(/\s*!important$/, '')]);
    }
  }
  return out;
}
const norm = (s) => s.replace(/\s+/g, ' ').replace(/\s*>\s*/g, ' > ').trim();

// ── Colour maths ─────────────────────────────────────────────────────────────────────────────────────────
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };
function parseColor(s) {
  s = s.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (k) => parseInt(h.slice(k, k + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = s.match(/^rgba?\(([^)]*)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) * 2.55 : parseFloat(x)));
    return [p[0], p[1], p[2], p[3] === undefined ? 1 : (m[1].includes('%') && p[3] > 1 ? p[3] / 255 : p[3])];
  }
  return null;
}
const COLOR_RE = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^()]*\)/g;
const over = (fg, bg) => { const a = fg[3]; return [0, 1, 2].map((k) => fg[k] * a + bg[k] * (1 - a)).concat(1); };
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ── Token sets per look ──────────────────────────────────────────────────────────────────────────────────
// Files in the order life-hub.tsx imports them; within each, the selectors that set tokens for that look,
// from least to most specific. Later wins, like the browser.
const CSS_ORDER = ['app/sticker/sticker.css', 'app/sticker/themes.css', 'app/sticker/theme-deco-recolor.css', 'app/sticker/theme-deco.css', 'app/sticker/theme-liftoff-recolor.css', 'app/sticker/theme-liftoff-shapes.css', 'app/sticker/theme-liftoff.css', 'app/sticker/theme-magician-recolor.css', 'app/sticker/theme-magician.css', 'app/sticker/theme-camelot-recolor.css', 'app/sticker/theme-camelot.css'];
const DARK = '.frontier-shell[data-color-mode="dark"] .sk-app';
const DAY = '.frontier-shell:not([data-color-mode="dark"]) .sk-app';
const pack = (p, s) => `html[data-pack="${p}"] ${s}`;
const LOOKS = [
  { name: 'Classic · day', night: false, sels: ['.sk-app'] },
  { name: 'Classic · night', night: true, sels: ['.sk-app', DARK] },
  { name: 'Christmas · day', night: false, pack: 'aurora', sels: ['.sk-app', pack('aurora', DAY)] },
  { name: 'Christmas · night', night: true, pack: 'aurora', sels: ['.sk-app', DARK, pack('aurora', DARK)] },
  { name: 'Comic · day', night: false, pack: 'comic', sels: ['.sk-app', pack('comic', DAY)] },
  { name: 'Comic · night', night: true, pack: 'comic', sels: ['.sk-app', DARK, pack('comic', DARK)] },
  { name: 'Art Deco · day', night: false, pack: 'deco', sels: ['.sk-app', pack('deco', '.sk-app'), pack('deco', DAY)] },
  { name: 'Art Deco · night', night: true, pack: 'deco', sels: ['.sk-app', DARK, pack('deco', '.sk-app'), pack('deco', DARK)] },
  { name: 'Mission liftoff · day', night: false, pack: 'liftoff', sels: ['.sk-app', pack('liftoff', '.sk-app'), pack('liftoff', DAY)] },
  { name: 'Mission liftoff · night', night: true, pack: 'liftoff', sels: ['.sk-app', DARK, pack('liftoff', '.sk-app'), pack('liftoff', DARK)] },
  // The Magician keeps its deep cards in day mode (life-hub.tsx sets the shell dark; only the backdrop turns to the
  // garden), so its day look is read from the dark rules too.
  { name: 'Magician · day', night: true, pack: 'magician', sels: ['.sk-app', DARK, pack('magician', '.sk-app'), pack('magician', DARK)] },
  { name: 'Magician · night', night: true, pack: 'magician', sels: ['.sk-app', DARK, pack('magician', '.sk-app'), pack('magician', DARK)] },
  // The Sword in the Stone also keeps its deep glass by day (life-hub.tsx sets the shell dark; only the sky changes).
  { name: 'Camelot · day', night: true, pack: 'camelot', sels: ['.sk-app', DARK, pack('camelot', '.sk-app'), pack('camelot', '.frontier-shell[data-color-mode] .sk-app'), pack('camelot', DARK)] },
  { name: 'Camelot · night', night: true, pack: 'camelot', sels: ['.sk-app', DARK, pack('camelot', '.sk-app'), pack('camelot', '.frontier-shell[data-color-mode] .sk-app'), pack('camelot', DARK)] },
];
const parsed = CSS_ORDER.filter((f) => existsSync(join(ROOT, f))).map((f) => rules(readFileSync(join(ROOT, f), 'utf8')));
function tokensFor(look) {
  const t = {};
  const want = look.sels.map(norm);
  for (const list of parsed) for (const r of list) {
    const sels = r.sel.split(',').map(norm);
    if (!sels.some((s) => want.includes(s))) continue;
    for (const [k, v] of decls(r.body)) if (k.startsWith('--')) t[k] = v;
  }
  return t;
}
// Resolve a token to colours. A layered background (gradients) gives every colour of its LAST layer (the base the
// text actually sits on); we test against the worst one. Alpha is composited over the look's page colour.
function resolve(t, name, seen = new Set()) {
  let v = t[name];
  if (v === undefined || seen.has(name)) return null;
  seen.add(name);
  v = v.replace(/var\((--[\w-]+)(?:,\s*([^)]*))?\)/g, (m, n, fb) => (t[n] !== undefined && !seen.has(n) ? (resolve(t, n, seen) || fb || '') : fb || ''));
  return v;
}
function colorsOf(value) {
  if (!value) return [];
  if (/color-mix\(/.test(value)) return [];
  let depth = 0, last = 0;
  for (let i = 0; i < value.length; i++) { const c = value[i]; if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && depth === 0) last = i + 1; }
  const layer = value.slice(last);
  const named = layer.trim().match(/^(white|black|transparent)$/) ? [layer.trim()] : [];
  return [...(layer.match(COLOR_RE) || []), ...named].map(parseColor).filter(Boolean);
}
const PAIRS = [
  // [label, text token, background token, minimum]
  ['Body text on boxes', '--sk-ink', '--sk-paper', 4.5],
  ['Second-line text on boxes', '--sk-ink-2', '--sk-paper', 4.5],
  ['Body text on the page', '--sk-ink', '--sk-page', 4.5],
  ['Second-line text on the page', '--sk-ink-2', '--sk-page', 4.5],
  ['Text on glass panels', '--sk-ink', '--gl-panel-bg', 4.5],
  ['Second-line text on glass panels', '--sk-ink-2', '--gl-panel-bg', 4.5],
  ['Text on glass rows', '--sk-ink', '--gl-row-bg', 4.5],
  ['Link / tap text on boxes', '--sk-tint', '--sk-paper', 4.5],
  ['Warning text on boxes', '--sk-alert-ink', '--sk-paper', 4.5],
  ['Main button text', '--sk-primary-tx', '--sk-primary-fill', 4.5],
  ['Text on the Needs colour', '--sk-on-fill', '--sk-needs', 4.5],
  ['Sidebar text', '--tp-side-tx', '--tp-side', 4.5],
  ['Current page in sidebar', '--tp-nav-on-tx', '--tp-nav-on', 4.5],
  ['Header tile text', '--tp-ro-tx', '--tp-ro-base', 4.5],
  ['Header greeting', '--tp-hero-tx', '--tp-hero', 3],
  ['Section titles', '--tp-head-tx', '--tp-head', 3],
];
function contrastReport() {
  const rows = [];
  for (const look of LOOKS) {
    const t = tokensFor(look);
    const pageC = colorsOf(resolve(t, look.pack ? '--tp-base' : '--sk-page'))[0] || colorsOf(resolve(t, '--sk-page'))[0] || [255, 255, 255, 1];
    const backdrop = over(pageC, look.night ? [0, 0, 0, 1] : [255, 255, 255, 1]);
    for (const [label, fgT, bgT, min] of PAIRS) {
      if (fgT.startsWith('--tp-') && !look.pack) continue;
      const fgs = colorsOf(resolve(t, fgT));
      let bgs = colorsOf(resolve(t, bgT));
      if (!bgs.length && bgT === '--tp-head') bgs = [pageC];
      if (bgT === '--tp-ro-base' && bgs.length) {
        // tiles are color-mix(tile colour --tp-t1..t5 at --tp-ro-mix, --tp-ro-base): test each tile
        const mix = parseFloat(resolve(t, '--tp-ro-mix') || '0') / 100, base = bgs[0];
        const tiles = [1, 2, 3, 4, 5].map((n) => colorsOf(resolve(t, `--tp-t${n}`))[0]).filter(Boolean);
        if (tiles.length) bgs = tiles.map((c) => [0, 1, 2].map((k) => c[k] * mix + base[k] * (1 - mix)).concat(base[3]));
      }
      if (!fgs.length || !bgs.length) continue;
      let worst = Infinity, wf, wb;
      for (const f0 of fgs) for (const b0 of bgs) {
        const b = over(b0, backdrop), f = over(f0, b), r = ratio(f, b);
        if (r < worst) { worst = r; wf = f; wb = b; }
      }
      rows.push({ id: `${look.name} | ${label}`, look: look.name, label, ratio: Math.floor(worst * 100) / 100, min, ok: worst >= min, fg: hex(wf), bg: hex(wb) });
    }
    if (look.night) for (const b of ['--gl-panel-border', '--gl-group-border', '--gl-row-border']) {
      const c = colorsOf(resolve(t, b))[0];
      if (!c) continue;
      const seen = over(c, backdrop), l = hsl(seen)[2];
      if (l > 0.45) rows.push({ id: `${look.name} | light night border ${b}`, look: look.name, label: `Night border ${b} reads light`, warn: true, ok: false, fg: hex(seen), bg: hex(backdrop), ratio: Math.round(l * 100) / 100, min: 0.45 });
    }
  }
  return rows;
}

// ── Hard-coded colours ───────────────────────────────────────────────────────────────────────────────────
const walk = (dir, test, out = []) => {
  for (const f of readdirSync(dir)) {
    if (f === 'node_modules' || f.startsWith('.') || f === 'dist' || f === 'dist-pages') continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, test, out); else if (test(f)) out.push(p);
  }
  return out;
};
// Theme files are where palettes live; the generated recolour file is rebuilt by a script.
const PALETTE_FILES = new Set(['app/sticker/theme-daylight.css', 'app/sticker/theme-daylight-generated.css', 'app/sticker/themes.css', 'app/sticker/theme-deco.css', 'app/sticker/theme-deco-recolor.css', 'app/sticker/theme-liftoff.css', 'app/sticker/theme-liftoff-recolor.css', 'app/sticker/theme-liftoff-shapes.css', 'app/sticker/theme-magician.css', 'app/sticker/theme-magician-recolor.css', 'app/sticker/theme-camelot.css', 'app/sticker/theme-camelot-recolor.css', 'app/sticker/camelot-story.css']);
function hardCoded() {
  const counts = {};
  for (const p of walk(join(ROOT, 'app'), (f) => f.endsWith('.css'))) {
    const rel = relative(ROOT, p);
    if (PALETTE_FILES.has(rel)) continue;
    let n = 0;
    for (const r of rules(readFileSync(p, 'utf8'))) for (const [k, v] of decls(r.body)) if (!k.startsWith('--')) n += (v.match(COLOR_RE) || []).length;
    if (n) counts[rel] = n;
  }
  for (const p of [...walk(join(ROOT, 'app'), (f) => /\.tsx?$/.test(f)), ...walk(join(ROOT, 'lib'), (f) => /\.tsx?$/.test(f))]) {
    const rel = relative(ROOT, p);
    const n = (readFileSync(p, 'utf8').match(/(?<!tint\(\s*)['"`](#[0-9a-fA-F]{3,8}|rgba?\([^'"`]*\))['"`]/g) || []).length;
    if (n) counts[rel] = n;
  }
  return counts;
}

// ── Banned button: white with a yellow edge or offset shadow ─────────────────────────────────────────────
function bannedButtons() {
  const hits = [];
  for (const p of walk(join(ROOT, 'app'), (f) => f.endsWith('.css'))) {
    const rel = relative(ROOT, p);
    for (const r of rules(readFileSync(p, 'utf8'))) {
      if (!/btn|button|is-prominent|\[type=["']?(button|submit)/i.test(r.sel)) continue;
      const d = Object.fromEntries(decls(r.body));
      const bg = colorsOf(d.background || d['background-color'] || '');
      const edgeText = ['border', 'border-color', 'outline', 'outline-color', 'box-shadow'].map((k) => d[k] || '').join(' ');
      const edges = (edgeText.match(COLOR_RE) || []).map(parseColor).filter(Boolean);
      const whiteBg = bg.some((c) => { const [, s, l] = hsl(c); return c[3] > 0.6 && l > 0.9 && s < 0.4; });
      const yellowEdge = edges.some((c) => { const [h, s, l] = hsl(c); return c[3] > 0.4 && h >= 40 && h <= 65 && s > 0.6 && l > 0.35 && l < 0.8; });
      if (whiteBg && yellowEdge) hits.push(`${rel}: ${r.sel.slice(0, 120)}`);
    }
  }
  return hits;
}

// ── Pop-outs portalled outside .sk-app ───────────────────────────────────────────────────────────────────
const BODY_OK = new Set(['app/sticker/Motivate.tsx', 'app/sticker/Bedtime.tsx']);
function bodyPortals() {
  const hits = [];
  for (const p of walk(join(ROOT, 'app'), (f) => f.endsWith('.tsx'))) {
    const rel = relative(ROOT, p);
    if (BODY_OK.has(rel)) continue;
    const src = readFileSync(p, 'utf8');
    for (const m of src.matchAll(/createPortal\(([\s\S]{0,4000}?)\)\s*[;:}\n]/g)) {
      if (/,\s*document\.body\s*$/.test(m[1].trim()) && !/\.sk-app/.test(m[1])) hits.push(`${rel}: createPortal(…, document.body)`);
    }
  }
  return hits;
}

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────
const contrast = contrastReport();
const colors = hardCoded();
const buttons = bannedButtons();
const portals = bodyPortals();
const now = {
  contrastFails: contrast.filter((r) => !r.ok && !r.warn).map((r) => r.id).sort(),
  nightBorderWarnings: contrast.filter((r) => r.warn).map((r) => r.id).sort(),
  hardCodedColors: colors,
  bannedButtons: buttons,
  bodyPortals: portals,
};

if (args.has('--json')) {
  // For the design-system preview page: each look's resolved tokens and its contrast results.
  const KEYS = ['--sk-ink', '--sk-ink-2', '--sk-page', '--sk-paper', '--sk-side', '--sk-line', '--sk-edge', '--sk-tint', '--sk-on-fill', '--sk-alert', '--sk-alert-ink',
    '--sk-needs', '--sk-done', '--sk-open', '--sk-habit', '--sk-sched', '--sk-focus', '--sk-ground', '--sk-marvel', '--sk-ops', '--sk-role', '--sk-vent',
    '--gl-panel-bg', '--gl-panel-border', '--gl-group-border', '--gl-row-bg', '--gl-row-border', '--sk-primary-fill', '--sk-primary-tx', '--sk-primary-rim',
    '--tp-base', '--tp-side', '--tp-side-tx', '--tp-nav-on', '--tp-nav-on-tx', '--tp-accent', '--tp-hero', '--tp-hero-tx', '--tp-ro-base', '--tp-ro-mix', '--tp-ro-tx',
    '--tp-t1', '--tp-t2', '--tp-t3', '--tp-t4', '--tp-t5', '--tp-head', '--tp-head-tx'];
  const looks = LOOKS.map((l) => { const t = tokensFor(l); return { name: l.name, night: l.night, pack: l.pack || 'classic', tokens: Object.fromEntries(KEYS.map((k) => [k, resolve(t, k)]).filter(([, v]) => v)) }; });
  console.log(JSON.stringify({ looks, contrast, colorFiles: Object.keys(colors).length, colorTotal: Object.values(colors).reduce((a, b) => a + b, 0), topColors: Object.entries(colors).sort((a, b) => b[1] - a[1]).slice(0, 8) }));
  process.exit(0);
}
if (args.has('--write-baseline')) {
  writeFileSync(BASELINE, JSON.stringify({ note: 'Known design debts as of this file. scripts/check-design.mjs fails on anything new or worse. Only rewrite with --write-baseline when Randy has okayed it; never to hide a regression.', ...now }, null, 2) + '\n');
  console.log(`design: baseline written (${now.contrastFails.length} contrast fails, ${Object.values(colors).reduce((a, b) => a + b, 0)} hard-coded colours in ${Object.keys(colors).length} files)`);
  process.exit(0);
}

const base = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : { contrastFails: [], hardCodedColors: {}, bannedButtons: [], bodyPortals: [] };
const problems = [];
for (const r of contrast) if (!r.ok && !r.warn && !base.contrastFails.includes(r.id)) problems.push(`contrast  ${r.id}: ${r.ratio} to 1 (needs ${r.min}) text ${r.fg} on ${r.bg}`);
for (const [f, n] of Object.entries(colors)) { const was = base.hardCodedColors[f] || 0; if (n > was) problems.push(`colours   ${f}: ${n} typed-in colours (was ${was}). Use a --sk-/--tp- token, or tint() in .tsx`); }
for (const h of buttons) if (!base.bannedButtons.includes(h)) problems.push(`button    ${h}: white button with a yellow edge (Randy's banned style). Use .sk-btn.is-prominent`);
for (const h of portals) if (!base.bodyPortals.includes(h)) problems.push(`pop-out   ${h}: portal into .sk-app (use Dialog) so themes reach it`);

const report = args.has('--report') || problems.length;
if (report) {
  console.log('\nContrast (WCAG 2.1 AA: 4.5 to 1 text, 3 to 1 large titles)');
  for (const look of LOOKS) {
    const rs = contrast.filter((r) => r.look === look.name);
    const bad = rs.filter((r) => !r.ok);
    console.log(`  ${look.name}: ${rs.filter((r) => r.ok).length}/${rs.filter((r) => !r.warn).length} pass`);
    for (const r of bad) console.log(`    ${r.warn ? 'warn' : 'FAIL'} ${r.label}: ${r.warn ? 'edge ' + r.fg : r.ratio + ' to 1, ' + r.fg + ' on ' + r.bg}`);
  }
  const total = Object.values(colors).reduce((a, b) => a + b, 0);
  console.log(`\nTyped-in colours outside the palette files: ${total} in ${Object.keys(colors).length} files. Top 10:`);
  for (const [f, n] of Object.entries(colors).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${n}\t${f}`);
  console.log(`\nBanned white/yellow buttons: ${buttons.length}`); buttons.forEach((b) => console.log('  ' + b));
  console.log(`Pop-outs portalled to <body>: ${portals.length}`); portals.forEach((b) => console.log('  ' + b));
}
const fixed = (base.contrastFails || []).filter((id) => !now.contrastFails.includes(id)).length
  + Object.entries(base.hardCodedColors || {}).filter(([f, n]) => (colors[f] || 0) < n).length;
if (problems.length) {
  console.log('\nNEW design problems (fix these; the baseline only covers older debts):');
  problems.forEach((p) => console.log('  ' + p));
  if (!args.has('--report')) process.exit(1);
}
console.log(`design: ok (no new contrast fails, typed-in colours, banned buttons or body pop-outs)${fixed ? `; ${fixed} older debts improved, run --write-baseline after Randy's okay to lock that in` : ''}`);
