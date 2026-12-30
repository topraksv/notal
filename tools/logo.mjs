// Draws the logo: calculates its outlines, writes them to src/shared/brand/paths.mjs, then makes the icon files. Run after a change: npm run logo
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(import.meta.dirname, '../src/shared/brand');

// The drawing tools: an outline is a run of functions of t, fitted with cubics whose tangents are the curve's own, so it has no corner that was not asked for.
const { PI } = Math, f = v => +v.toFixed(1), P = p => `${f(p[0])} ${f(p[1])}`;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k], lerp = (a, b, t) => add(a, add(b, a, -1), t), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = v => { const c = clamp(v); return c * c * (3 - 2 * c); };
const seg = (fn, a, b) => ({ fn, a, b }), line = (a, b) => ({ ...seg(t => lerp(a, b, t), 0, 1), straight: true });

// how fast fn moves at t, never asked outside of a and b
function slope(fn, t, a, b) {
  const least = Math.min(a, b), most = Math.max(a, b), e = (most - least) * 1e-4, lo = Math.max(least, t - e), hi = Math.min(most, t + e);
  return add([0, 0], add(fn(hi), fn(lo), -1), 1 / (hi - lo));
}
const unit = (fn, t, a, b) => { const v = slope(fn, t, a, b); return [v[0] / Math.hypot(...v), v[1] / Math.hypot(...v)]; };

function run({ fn, a, b, straight }) {
  if (straight) return `L${P(fn(b))}`;
  let turn = 0, was = null, d = '';
  for (let i = 0; i <= 64; i++) {
    const [x, y] = unit(fn, a + (b - a) * i / 64, a, b), angle = Math.atan2(y, x);
    if (was !== null) turn += Math.abs(Math.atan2(Math.sin(angle - was), Math.cos(angle - was)));
    was = angle;
  }
  const n = clamp(Math.ceil(turn / 0.34), 2, 60), h = (b - a) / n; // as many cubics as the curve turns
  for (let i = 0; i < n; i++) {
    const u = a + h * i, v = i === n - 1 ? b : u + h;
    d += `C${P(add(fn(u), slope(fn, u, a, b), h / 3))} ${P(add(fn(v), slope(fn, v, a, b), -h / 3))} ${P(fn(v))}`;
  }
  return d;
}

// A closed outline of segments that meet end to start; round[i] is how far the corner after segment i is cut back on both of them.
function shape(segs, round = []) {
  const length = ({ fn, a, b }) => { let l = 0; for (let i = 1; i <= 400; i++) l += dist(fn(a + (b - a) * (i - 1) / 400), fn(a + (b - a) * i / 400)); return l; };
  const walk = ({ fn, a, b }, far) => { // the t that lies this far along from a
    const h = (b - a) / 600;
    for (let i = 1, l = 0, p = fn(a); ; i++) { const q = fn(a + h * i), step = dist(p, q); if (l + step >= far) return a + h * (i - 1 + (far - l) / step); l += step; p = q; }
  };
  const cut = segs.map(s => ({ ...s })), after = i => (i + 1) % segs.length;
  segs.forEach((s, i) => {
    const next = segs[after(i)];
    if (!round[i]) return;
    cut[i].b = walk(seg(s.fn, s.b, s.a), Math.min(round[i], length(s) * 0.48));
    cut[after(i)].a = walk(next, Math.min(round[i], length(next) * 0.48));
  });
  return `M${P(cut[0].fn(cut[0].a))}${cut.map((s, i) => {
    const corner = segs[i].fn(segs[i].b), next = cut[after(i)], to = next.fn(next.a);
    return run(s) + (round[i] ? `C${P(lerp(s.fn(s.b), corner, 0.62))} ${P(lerp(to, corner, 0.62))} ${P(to)}` : '');
  }).join('')}Z`;
}

// The mark, in a box of 512. Everything is symmetric when turned by 180 degrees around the middle.
function draw({ belly = 55, lean = 64, reach = 152, gap = 13, stem = 48, left = 156, top = 104, rib = 6.5, bars = [48, 104], nib = 7 } = {}) {
  const turn = p => [512 - p[0], 512 - p[1]], g = lean * PI / 180, dir = [Math.sin(g), Math.cos(g)];
  const a = [left - stem / 2 + 1, top - 2], b = turn(a), c1 = add(a, dir, reach), c2 = add(b, dir, -reach);
  const spine = t => { const u = 1 - t; return [0, 1].map(i => u * u * u * a[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * b[i]); };
  // away from the spine, to the lower left
  const off = (t, by) => { const [x, y] = unit(spine, t, 0, 1); return add(spine(t), [-y, x], by); }, width = t => 2.1 + belly * Math.sin(PI * clamp(t)) ** 1.05;
  // the leaf: two halves that meet along the vein, a fine cut that opens and closes inside it
  const edge = side => t => off(t, side * width(t)), vein = side => t => off(t, side * rib / 2 * smooth((t - 0.03) / 0.3) * smooth((0.95 - t) / 0.5) * 1.15), t0 = 0.01, t1 = 0.99;
  const from = add(a, unit(spine, 0, 0, 1), -1.8), to = add(b, unit(spine, 1, 0, 1), 1.8);
  const half = side => shape([
    seg(edge(side), t0, t1), line(edge(side)(t1), to), line(to, b), seg(spine, 1, 0.95), seg(vein(side), 0.95, 0.03), seg(spine, 0.03, 0), line(a, from), line(from, edge(side)(t0)),
  ]);
  const whole = shape([seg(edge(-1), t0, t1), line(edge(-1)(t1), edge(1)(t1)), seg(edge(1), t1, t0), line(edge(1)(t0), edge(-1)(t0))], [2, 2, 2, 2]);
  // the left stem ends in a cut that runs beside the leaf
  const cut = t => off(t, width(t) + gap), x0 = left - stem / 2, x1 = left + stem / 2, r = stem / 2, foot = 512 - top - r;
  const meets = x => { for (let i = 0; ; i++) { const p = cut(i / 480)[0], q = cut((i + 1) / 480)[0]; if ((p - x) * (q - x) <= 0) return (i + (x - p) / (q - p)) / 480; } };
  const s = meets(x0), e = meets(x1);
  const stemAt = map => shape([
    line([x0, foot], cut(s)), seg(cut, s, e), line(cut(e), [x1, foot]), seg(t => [left + r * Math.cos(PI * t), foot + r * Math.sin(PI * t)], 0, 1),
  ].map(part => ({ ...part, fn: t => map(part.fn(t)) })), [nib, 16]);
  const bar = (x, h) => {
    const [w] = bars, k = w / 2, y = 256 - h / 2, arc = `A${f(k)} ${f(k)} 0 0 1`;
    return `M${f(x)} ${f(y)}H${f(x)}${arc} ${f(x + k)} ${f(y + k)}V${f(y + h - k)}${arc} ${f(x)} ${f(y + h)}H${f(x)}${arc} ${f(x - k)} ${f(y + h - k)}V${f(y + k)}${arc} ${f(x)} ${f(y)}Z`;
  };
  // the light that runs along a stem of glass
  const light = x => {
    const at = x - 0.23 * stem, y = t => 104 + 304 * t, thick = t => Math.max(1.2, 0.16 * stem * Math.sin(PI * clamp(t, 0.02, 0.98)) ** 0.35) / 2;
    const end = (t, start) => seg(u => [at + thick(t) * Math.cos(start + u), y(t) + thick(t) * Math.sin(start + u)], 0, PI);
    return shape([seg(t => [at + thick(t), y(t)], 0, 1), end(1, 0), seg(t => [at - thick(t), y(t)], 1, 0), end(0, PI)]);
  };
  const up = x => [`M${x} ${528 - top}V${top - 20}`, stem + 22];
  return {
    sides: [bar(72, bars[1]), bar(440, bars[1])], far: [bar(4, 58), bar(508, 58)], stems: [stemAt(p => p), stemAt(turn)], leaf: [half(1), half(-1)], whole,
    // a pen that writes the N: up, down along the leaf, up
    pens: { one: up(left), leaf: [`M${P(a)}${run(seg(spine, 0, 1))}`, belly * 2 + 40], two: up(512 - left) }, shine: [light(left), light(512 - left)],
  };
}

app.whenReady().then(async () => {
  const { sides, stems, leaf, pens, shine } = draw(),
    mid = draw({ stem: 56, left: 150, belly: 58, gap: 17, lean: 63, rib: 13, bars: [54, 108], top: 102 }),
    low = draw({ stem: 66, left: 134, belly: 64, gap: 22, lean: 62, reach: 150, top: 98, nib: 9 });
  const file = {
    LARGE: { box: '40 40 432 432', sides, stems, leaf, pens, shine }, MEDIUM: { box: '38 38 436 436', sides: [...mid.sides, ...mid.far], stems: mid.stems, leaf: mid.leaf },
    SMALL: { stems: low.stems, leaf: [low.whole] },
  };
  fs.writeFileSync(
    path.join(out, 'paths.mjs'),
    `// Made by tools/logo.mjs, not by hand. MEDIUM is bolder, with the far pair of bars a voice opens; SMALL is the letter alone, without the vein.\n${Object.entries(file).map(([name, art]) => `export const ${name} = ${JSON.stringify(art)};\n`).join('')}`,
  );
  const { COLOURS, NIGHT, WORDMARK, icon, mark } = await import('../src/shared/brand/logo.mjs');
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<p>');
  // A picture of the drawing. The page hands the bytes over as text.
  const render = async (svg, w, h) => Buffer.from(await win.webContents.executeJavaScript(`(async () => {
    const image = new Image(), canvas = new OffscreenCanvas(${w}, ${h});
    image.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
    await image.decode();
    canvas.getContext('2d').drawImage(image, 0, 0);
    return new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()).toBase64();
  })()`), 'base64');
  const png = options => render(icon(options), options.size, options.size);
  const sizes = [16, 24, 32, 48, 64, 256], images = [];
  for (const size of sizes) images.push(await png({ size }));
  // ICO: a header, one 16-byte entry per picture, then the PNG files.
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  images.forEach((data, i) => {
    const o = 6 + 16 * i;
    head[o] = head[o + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(data.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += data.length;
  });
  fs.writeFileSync(path.join(out, 'notal.ico'), Buffer.concat([head, ...images]));
  fs.writeFileSync(path.join(out, 'notal.png'), images.at(-1));
  for (const [name, badge] of [['tray', null], ['tray-live', '#ff9f0a'], ['tray-rec', '#ff3b30']])
    for (const [size, scale] of [[16, ''], [20, '@1.25x'], [24, '@1.5x'], [32, '@2x']])
      fs.writeFileSync(path.join(out, `${name}${scale}.png`), await png({ size, badge }));
  // Mark and name side by side for the README, on a clear ground, for a light and a dark page.
  const wide = path.join(import.meta.dirname, '../assets/brand'), [, , w, h] = WORDMARK.box.split(' ').map(Number);
  fs.mkdirSync(wide, { recursive: true });
  for (const [name, colours] of [['light', COLOURS], ['dark', NIGHT]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360"><svg x="60" y="-22.5" width="405" height="405" viewBox="${file.LARGE.box}">${mark(colours)}</svg><svg x="520" y="${180 - 96}" width="${192 / h * w}" height="192" viewBox="${WORDMARK.box}"><path fill="${colours.ink}" d="${WORDMARK.d}"/></svg></svg>`;
    fs.writeFileSync(path.join(wide, `horizontal-${name}.png`), await render(svg, 1200, 360));
  }
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
