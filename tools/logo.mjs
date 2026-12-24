// Draws the logo: calculates its outlines, writes them to src/shared/brand/paths.mjs, then makes the icon files. Run after a change: npm run logo
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(import.meta.dirname, '../src/shared/brand');

// Geometry of the mark, in a box of 512. Everything is symmetric when turned by 180 degrees around the middle.
function geometry({ belly = 54, lean = 64, reach = 152, gap = 13, stem = 48, left = 156, top = 104, nib = 8, round = 12, rib = 5.5, inset = 1, tip = 3 } = {}) {
  const f = v => +v.toFixed(1),
    P = p => `${f(p[0])} ${f(p[1])}`,
    add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k],
    turn = p => [512 - p[0], 512 - p[1]],
    pi = Math.PI,
    clamp = t => Math.min(1, Math.max(0, t));
  const a = [left - stem / 2 + inset, top],
    b = turn(a),
    dir = [Math.sin(lean * pi / 180), Math.cos(lean * pi / 180)],
    c1 = add(a, dir, reach),
    c2 = add(b, dir, -reach);
  const spine = t => { const u = 1 - t; return [0, 1].map(i => u * u * u * a[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * b[i]); };
  // points to the lower left
  const normal = t => {
    const e = 1e-4, p = spine(Math.max(0, t - e)), q = spine(Math.min(1, t + e)), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  };
  const width = t => tip * 0.7 + belly * Math.sin(pi * clamp(t)) ** 1.05;
  const curve = (fn, from, to, parts) => { // cubic pieces through the curve, with its own tangents
    let d = '';
    const h = (to - from) / parts, slope = t => {
      const e = 1e-4 * Math.sign(h), lo = t - (t === from ? 0 : e), hi = t + (t === to ? 0 : e), p = fn(lo), q = fn(hi);
      return [(q[0] - p[0]) / (hi - lo), (q[1] - p[1]) / (hi - lo)];
    };
    for (let i = 0; i < parts; i++) {
      const s = from + h * i, e = i === parts - 1 ? to : s + h;
      d += `C${P(add(fn(s), slope(s), h / 3))} ${P(add(fn(e), slope(e), -h / 3))} ${P(fn(e))}`;
    }
    return d;
  };
  // the vein is a fine cut that opens and closes inside the leaf
  const t0 = 0.012, t1 = 1 - t0, edge = side => t => add(spine(t), normal(t), side * width(t)), open = 0.03, shut = 0.95, smooth = v => {
    const c = clamp(v);
    return c * c * (3 - 2 * c);
  };
  const vein = side => t => add(spine(t), normal(t), side * rib / 2 * smooth((t - open) / 0.3) * smooth((shut - t) / 0.5) * 1.15);
  const half = side => `M${P(edge(side)(t0))}${curve(edge(side), t0, t1, 6)}Q${P(add(b, dir, tip * 0.6))} ${P(spine(1))}${curve(spine, 1, shut, 1)}${curve(vein(side), shut, open, 8)}${curve(spine, open, 0, 1)}Q${P(add(a, dir, -tip * 0.6))} ${P(edge(side)(t0))}Z`;
  const whole = `M${P(edge(-1)(t0))}${curve(edge(-1), t0, t1, 6)}Q${P(add(b, dir, tip))} ${P(edge(1)(t1))}${curve(edge(1), t1, t0, 6)}Q${P(add(a, dir, -tip))} ${P(edge(-1)(t0))}Z`;
  // the left stem ends in a cut that runs beside the leaf
  const cut = t => add(spine(t), normal(t), width(t) + gap), x0 = left - stem / 2, x1 = left + stem / 2, r = stem / 2, foot = 512 - top;
  const cross = x => { let lo = 0, hi = 0.5; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (cut(m)[0] < x) lo = m; else hi = m; } return lo; };
  const along = (t, dist, sign) => {
    let l = 0, p = cut(t);
    while (l < dist && t > 0 && t < 1) { t += sign * 0.0005; const q = cut(t); l += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
    return t;
  };
  const s = cross(x0 + nib * 1.55), e = cross(x1), high = cut(s), corner = cut(e), e2 = along(e, round * 2.4, -1);
  const stemPath = map => {
    const m = p => P(map(p)), side = t => map(cut(t));
    return `M${m([x0, foot - r])}L${m([x0, high[1] + nib * 0.7])}C${m([x0, high[1] - nib * 0.75])} ${m([x0 + nib * 0.95, high[1] - nib * 1.05])} ${m(high)}${curve(side, s, e2, 3)}Q${m(corner)} ${m([x1, corner[1] + round * 2.2])}L${m([x1, foot - r])}A${r} ${r} 0 0 1 ${m([x0, foot - r])}Z`;
  };
  return { stems: [stemPath(p => p), stemPath(turn)], leaf: [half(-1), half(1)], whole, spine: `M${P(a)}C${P(c1)} ${P(c2)} ${P(b)}` };
}

app.whenReady().then(async () => {
  const { stems: thin, leaf, spine } = geometry(),
    { stems, whole } = geometry({ stem: 64, left: 142, belly: 62, gap: 20, lean: 62, reach: 150, nib: 12, top: 100 });
  fs.writeFileSync(
    path.join(out, 'paths.mjs'),
    `// Made by tools/logo.mjs, not by hand. small: for 16 to 32 pixels, wider and without the vein.\nexport const LARGE = ${JSON.stringify({ stems: thin, leaf, spine })};\nexport const SMALL = ${JSON.stringify({ stems, whole })};\n`,
  );
  const { COLOURS, WORDMARK, icon, mark } = await import('../src/shared/brand/logo.mjs'), win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<p>');
  const png = async options => Buffer.from(await win.webContents.executeJavaScript(`(async () => { const i = new Image(); i.src = 'data:image/svg+xml;base64,${Buffer.from(icon(options)).toString('base64')}'; await i.decode(); const c = new OffscreenCanvas(${options.size}, ${options.size}); c.getContext('2d').drawImage(i, 0, 0); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; })()`));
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
  fs.writeFileSync(path.join(out, 'notal.ico'), Buffer.concat([head, ...images])); fs.writeFileSync(path.join(out, 'notal.png'), images.at(-1));
  for (const [name, badge] of [['tray', null], ['tray-live', '#ff9f0a'], ['tray-rec', '#ff3b30']])
    for (const [size, scale] of [[16, ''], [20, '@1.25x'], [24, '@1.5x'], [32, '@2x']])
      fs.writeFileSync(path.join(out, `${name}${scale}.png`), await png({ size, badge }));
  // Mark and name side by side for the README, on a clear ground, for a light and a dark page.
  const wide = path.join(import.meta.dirname, '../assets/brand'), [, , w, h] = WORDMARK.box.split(' ').map(Number);
  fs.mkdirSync(wide, { recursive: true });
  for (const [name, colours] of [['light', COLOURS], ['dark', { ink: '#f2ece6', side: '#bf6542', leaf: ['#a5b09c', '#7b8872'] }]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360"><svg x="60" y="30" width="405" height="300" viewBox="40 96 432 320">${mark(colours)}</svg><svg x="520" y="${180 - 96}" width="${192 / h * w}" height="192" viewBox="${WORDMARK.box}"><path fill="${colours.ink}" d="${WORDMARK.d}"/></svg></svg>`;
    fs.writeFileSync(
      path.join(wide, `horizontal-${name}.png`),
      Buffer.from(await win.webContents.executeJavaScript(`(async () => { const i = new Image(); i.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'; await i.decode(); const c = new OffscreenCanvas(1200, 360); c.getContext('2d').drawImage(i, 0, 0); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; })()`)),
    );
  }
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
