// The mark: the bars of a sound wave stand as the letter N, a leaf folded along its vein is the diagonal. Outlines only, so no font is loaded.
// The colours say what the parts are: ink for what is written, terracotta for the voices on both sides of the talk, sage for the note that grows out of them.
// The name is "not al", set in Newsreader Medium (OFL) and outlined; units with a cap height of 100.
import { LARGE, SMALL } from './paths.mjs';

export const NAME = 'Notal';
export const WORDMARK = { box: '0 -6 359 110', d: 'M17 94.8L17 6.4L3.1 2L3.1 0L36 0L92.6 78.5L88.9 90.5L88.9 5.2L75.5 2.2L75.5 0L105.9 0L105.9 2.2L93.8 5.2L93.8 101.1L87.4 101.1L19.9 7.6L21.7 5.3L21.7 94.8L35 97.8L35 100L4.8 100L4.8 97.8ZM149.8 98Q155.8 98 159.8 94.3Q163.8 90.7 165.8 83.3Q167.8 75.9 167.8 64.8Q167.8 53.5 165.9 45.8Q164 38.2 160 34.3Q156.1 30.4 150 30.4Q144 30.4 140 34.1Q135.9 37.8 134 45.1Q132 52.4 132 63.6Q132 74.9 133.9 82.6Q135.9 90.2 139.8 94.1Q143.8 98 149.8 98ZM149.4 101.5Q139.5 101.5 131.5 96.8Q123.6 92 119 83.6Q114.3 75.2 114.3 64.2Q114.3 53.2 119.1 44.8Q123.9 36.4 132.1 31.6Q140.3 26.9 150.4 26.9Q160.6 26.9 168.5 31.6Q176.4 36.4 180.9 44.8Q185.5 53.1 185.5 64.2Q185.5 75.2 180.6 83.6Q175.7 92 167.6 96.8Q159.4 101.5 149.4 101.5ZM218.3 80.7Q218.3 85.7 221.4 88.3Q224.5 90.8 229.9 90.8Q233.1 90.8 236.5 90.2Q239.9 89.7 244.5 88.4L244.5 90.7Q237.8 95 233.4 97.3Q229 99.7 225.8 100.7Q222.5 101.6 219 101.6Q214.3 101.6 210.5 99.7Q206.6 97.7 204.2 93.5Q201.9 89.2 201.9 82.4L201.9 38.7L192.4 32.4L192.4 31.1Q193.1 30.6 194.9 29.6Q196.6 28.6 199.1 27.1Q201.6 25.6 204.6 23.7Q207.6 21.9 210.8 19.9Q214.1 17.8 217.4 15.8L218.3 15.8L218.3 30.7ZM212.4 37L212.4 28.4L242.4 28.4L241.2 37ZM292.7 53.8L293.1 56.9Q284.4 59.7 279 62.3Q273.6 64.9 270.8 67.5Q268 70.1 266.9 73Q265.9 75.9 265.9 79.5Q265.9 85.5 269 88.3Q272.1 91.2 276.7 91.2Q280.2 91.2 282.8 89.8Q285.5 88.4 287 85.7Q288.5 82.9 288.5 78.8L288.5 46.4Q288.5 39.7 285.1 36.2Q281.7 32.6 274.8 32.6Q271.5 32.6 268.3 33Q265 33.5 263.1 34.3L266.6 31.1Q266.3 34.4 265.8 37.3Q265.3 40.2 264.7 42.3Q264.1 44.5 263.1 45.6Q262.2 46.9 260.2 47.6Q258.2 48.3 256 48.3Q253.1 48.3 251.6 47.2Q250 46.2 250 44.1Q250 41 252.9 38Q255.8 35 260.5 32.4Q265.2 29.9 270.9 28.4Q276.5 26.9 281.8 26.9Q290.2 26.9 295.2 29.3Q300.3 31.7 302.6 36.2Q304.8 40.6 304.8 46.5L304.8 86.8Q304.8 89 305.5 90.2Q306.2 91.5 307.5 92.1Q308.7 92.7 310.3 92.7Q312.5 92.7 314.7 92.1Q316.8 91.4 319.1 89.9L319.1 92.3Q313.8 98.1 309.6 99.8Q305.4 101.5 300.6 101.5Q296.2 101.5 293.5 99.7Q290.8 97.8 289.7 94Q288.5 90.3 288.3 84.9L288.7 85.1Q287.5 90.1 284.8 93.8Q282.1 97.5 278.3 99.5Q274.5 101.5 269.9 101.5Q260.8 101.5 255.1 96.7Q249.4 92 249.4 83.3Q249.4 78.7 250.9 75.2Q252.4 71.7 256.9 68.6Q261.4 65.4 270 61.9Q278.6 58.3 292.7 53.8ZM345.8 95.9L355 98L355 100L320.2 100L320.2 98L329.4 95.9L329.4 10.1Q328.5 9.6 326.8 8.7Q325.2 7.8 322.9 6.5Q320.7 5.2 318 3.6L318 2.2L345.2 -3.9L345.8 -3.9L345.8 8.9Z' };
export const COLOURS = { ink: '#2a211c', side: '#a55335', leaf: ['#8b9583', '#56644f', '#5c6d54'] }; // on paper; the third leaf colour is for 16 to 32 pixels
export const THEMED = { ink: 'light-dark(#2a211c, #f2ece6)', side: 'light-dark(#a55335, #bf6542)', leaf: ['light-dark(#8b9583, #a5b09c)', 'light-dark(#56644f, #7b8872)', 'light-dark(#5c6d54, #a5b09c)'] };

const bar = x => `<rect x="${x - 24}" y="204" width="48" height="104" rx="24"/>`;
// The strokes of a pen that writes the N: up, down along the leaf, up. Each opens a mask over its part (intro.mjs).
const PENS = { one: ['M156 424V84', 70], leaf: [LARGE.spine, 150], two: ['M356 424V84', 70] };

export function mark({ ink, side, leaf, small = false, pens = false } = COLOURS) {
  if (small) return `<g fill="${ink}"><path d="${SMALL.stems[0]}"/><path d="${SMALL.stems[1]}"/></g><path d="${SMALL.whole}" fill="${leaf[2]}"/>`;
  const by = name => (pens ? ` mask="url(#pen-${name})"` : ''), masks = pens ? `<defs>${Object.entries(PENS).map(([name, [d, width]]) => `<mask id="pen-${name}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><path class="pen-${name}" d="${d}" fill="none" stroke="#fff" stroke-width="${width}" pathLength="1" stroke-dasharray="1 1"/></mask>`).join('')}</defs>` : '';
  return `${masks}<g class="sides" fill="${side}">${bar(72)}${bar(440)}</g><path d="${LARGE.stems[0]}" fill="${ink}"${by('one')}/><path d="${LARGE.stems[1]}" fill="${ink}"${by('two')}/><g${by('leaf')}><path d="${LARGE.leaf[1]}" fill="${leaf[1]}"/><path d="${LARGE.leaf[0]}" fill="${leaf[0]}"/></g>`;
}

// Mark and name side by side, for the corner of the window and for the opening.
export function lockup({ pens = false } = {}) {
  const [x, y, w, h] = WORDMARK.box.split(' ').map(Number), written = pens ? `<defs><linearGradient id="nib"><stop offset=".84" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="pen-name" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}"><rect class="pen-name" x="${x}" y="${y}" width="${w * 1.2}" height="${h}" fill="url(#nib)"/></mask></defs>` : '';
  return `<svg class="mark" viewBox="40 96 432 320" aria-hidden="true">${mark({ ...THEMED, pens })}</svg><svg class="word" viewBox="${WORDMARK.box}" ${pens ? 'aria-hidden="true"' : `role="img" aria-label="${NAME}"`}>${written}<path fill="${THEMED.ink}" d="${WORDMARK.d}"${pens ? ' mask="url(#pen-name)"' : ''}/></svg>`;
}

// The app icon: the mark on warm paper. badge: a coloured dot for the tray.
export function icon({ size = 256, badge = null } = {}) {
  const small = size <= 32, k = small ? 1.06 : 0.96;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><defs><linearGradient id="p" x2="0" y2="1"><stop stop-color="#fbf9f5"/><stop offset="1" stop-color="#e8e3da"/></linearGradient><linearGradient id="r" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".7"/></linearGradient></defs>`
    + `<rect x="8" y="8" width="496" height="496" rx="114" fill="url(#p)"/>${small ? '' : '<rect x="12" y="12" width="488" height="488" rx="110" fill="none" stroke="url(#r)" stroke-width="8"/>'}<g transform="translate(256 256) scale(${k}) translate(-256 -256)">${mark({ ...COLOURS, small })}</g>${badge ? `<circle cx="396" cy="396" r="112" fill="#fff"/><circle cx="396" cy="396" r="88" fill="${badge}"/>` : ''}</svg>`;
}
