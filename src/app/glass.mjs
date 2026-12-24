// Liquid Glass: what lies behind a pane is blurred, bent at the rim like light in a thick lens, and lit by the pointer.
// The bending is an SVG displacement map made for the size and corner of each pane; red moves a pixel sideways, green up and down, 128 leaves it alone.
const SVG = 'http://www.w3.org/2000/svg', el = (name, set) => { const e = document.createElementNS(SVG, name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, v); return e; };

function bend(w, h, radius, rim) {
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d'), image = x.createImageData(w, h), d = image.data, r = Math.min(radius, w / 2, h / 2), edge = Math.min(rim, r);
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) {
    const px = k + 0.5 - w / 2, py = j + 0.5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
    let nx = 0, ny = 0, deep;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); deep = r - l; nx = qx / l; ny = qy / l; } else if (qx > qy) { deep = r - qx; nx = 1; } else { deep = r - qy; ny = 1; }
    const s = Math.max(0, 1 - Math.max(0, deep) / edge), m = 1 - Math.sqrt(1 - Math.min(1, s) ** 2); // the slope of a round rim
    d[i] = 128 - Math.sign(px) * nx * m * 127; d[i + 1] = 128 - Math.sign(py) * ny * m * 127; d[i + 2] = 128; d[i + 3] = 255;
  }
  x.putImageData(image, 0, 0); return c;
}
const url = async c => { const bytes = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return `data:image/png;base64,${btoa(s)}`; };

let defs, count = 0; const panes = new Map();

// data-rim: how wide the bent edge is; data-bend: how far it reaches, in pixels.
function add(pane) {
  if (!defs) document.body.append(defs = el('svg', { width: 0, height: 0 }));
  const id = `lens-${++count}`, image = el('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'map' }), filter = el('filter', { id, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', x: 0, y: 0, 'color-interpolation-filters': 'sRGB' });
  filter.append(image, el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: pane.dataset.bend ?? 36, xChannelSelector: 'R', yChannelSelector: 'G' })); defs.append(filter);
  const one = { image, filter, made: '', timer: 0 }; panes.set(pane, one);
  new ResizeObserver(() => {
    const w = pane.offsetWidth, h = pane.offsetHeight; if (!w || !h) return;
    for (const e of [image, filter]) { e.setAttribute('width', w); e.setAttribute('height', h); }
    const key = `${w} ${h}`; if (key === one.made) return; clearTimeout(one.timer); // while it changes size the old map is stretched
    one.timer = setTimeout(async () => { one.made = key; const map = await url(bend(w, h, parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0, Number(pane.dataset.rim ?? 14))); if (one.made !== key) return; image.setAttribute('href', map); pane.style.setProperty('--lens', `url(#${id})`); }, one.made ? 90 : 0);
  }).observe(pane);
}

export function glass(root = document) {
  for (const pane of root.querySelectorAll('.glass')) if (!panes.has(pane)) add(pane);
}

// The highlight on the rim turns towards the pointer.
let pointer = null;
addEventListener('pointermove', e => {
  if (pointer) { pointer = e; return; } pointer = e;
  requestAnimationFrame(() => {
    const { clientX: x, clientY: y } = pointer; pointer = null; if (document.documentElement.hasAttribute('data-still')) return;
    const all = [...panes.keys()].map(p => [p, p.getBoundingClientRect()]).filter(([, b]) => b.width);
    for (const [p, b] of all) {
      const away = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
      p.style.setProperty('--light', `${Math.round(Math.atan2(y - b.top - b.height / 2, x - b.left - b.width / 2) * 180 / Math.PI + 90)}deg`);
      if (!away) { p.style.setProperty('--px', `${Math.round(x - b.left)}px`); p.style.setProperty('--py', `${Math.round(y - b.top)}px`); }
    }
  });
}, { passive: true });
