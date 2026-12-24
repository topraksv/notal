// What to give the speech model at once: up to 28 seconds of speech in the order it was spoken, long silences shortened, ends at pauses.
// Both sides of the talk share a window. The model hears a question and its answer together, short words are not judged alone, and one run does the work of
// two.
// A stretch of speech is [from, to, c], c being its side.
import { STEP } from './people.mjs';

// Voices of overlapping ten-second windows -> stretches of speech [from, to] in seconds.
const BRIDGE = 0.25, SHORT = 0.2, PAD = 0.12; // seconds: a pause that is none, a click, and what is added at both ends
export function speech(windows, { from = 0, ended = true } = {}) {
  const spans = [], n = windows.length;
  windows.forEach((w, i) => {
    const lo = i ? w.start + 2.5 : w.start, hi = i < n - 1 ? windows[i + 1].start + 2.5 : ended ? Infinity : w.start + 7.5;
    for (const v of w.voices) for (const [a, b] of v.runs) {
      const s = Math.max(lo, w.start + a * STEP), e = Math.min(hi, w.start + b * STEP);
      if (e > s) spans.push([s, e]);
    }
  });
  const out = [];
  spans.sort((a, b) => a[0] - b[0]);
  for (const [s, e] of spans) { const l = out.at(-1); if (l && s - l[1] <= BRIDGE) l[1] = Math.max(l[1], e); else out.push([s, e]); }
  const list = [];
  for (const [a, b] of out) {
    if (b - a < SHORT) continue;
    const s = Math.max(0, a - PAD), e = b + PAD, l = list.at(-1);
    if (l && s <= l[1]) l[1] = Math.max(l[1], e); else list.push([s, e]);
  }
  return list.filter(([, b]) => b > from + 0.05).map(([a, b]) => [Math.max(a, from), b]);
}

// The next window, or null when it is better to wait for more. live: do not wait for a full window, the meeting is still running.
export function nextWindow(list, settled, { live = false, max = 28, gap = 0.6, good = 16, enough = 11, patience = 16 } = {}) {
  const ready = []; let next = settled; // next: where the talk goes on that is not finished yet
  for (const [a, b, c] of list) {
    if (b + 0.4 > settled) { next = a; if (settled - a > max) ready.push([a, a + max, c]); break; }
    for (let s = a; s < b - 0.05; s += max) ready.push([s, Math.min(b, s + max), c]);
  }
  if (!ready.length) return null;
  const quiet = i => Math.max(0, ready[i][0] - Math.max(...ready.slice(Math.max(0, i - 6), i).map(r => r[1]))); // nobody speaks before piece i for so long
  let length = 0, n = 0, full = false; const cuts = [];
  for (; n < ready.length; n++) {
    const add = (n ? between(ready[n - 1], ready[n], gap) : 0) + ready[n][1] - ready[n][0];
    if (n && (length + add > max || quiet(n) > 30)) { full = true; break; }
    if (n && length > good) cuts.push([quiet(n), n]);
    length += add;
  }
  if (!full && settled !== Infinity && length < max - 1) {
    const since = next - Math.max(...ready.map(r => r[1]));
    if (!(live && ((length >= enough && since >= 0.6) || settled - ready[0][0] > patience))) return null;
  }
  const after = pause => ready[n] ? quiet(n) : pause; // when cut in the middle of a talk, end at the longest pause so that sentences stay whole
  if (full && cuts.length && after(0) < 0.5) { const best = cuts.reduce((a, b) => b[0] > a[0] + 0.05 ? b : a); if (best[0] > after(0) + 0.1) n = best[1]; }
  return shape(ready.slice(0, n), gap);
}

// Silence left between two pieces: their own pause, shortened. Where the side changes, or both speak at once, a short one is put in, so that a word at the
// seam belongs to one of them.
const SEAM = 0.35, between = ([, to, c], [from, , d], gap) => (c === d && from >= to ? Math.min(gap, from - to) : Math.min(gap, Math.max(SEAM, from - to)));
export function shape(pieces, gap = 0.6) {
  const w = { pieces: [], length: 0 };
  pieces.forEach(([from, to, c], i) => {
    if (i) w.length += between(pieces[i - 1], pieces[i], gap);
    w.pieces.push({ at: w.length, from, to, ...(c === undefined ? {} : { c }) });
    w.length += to - from;
  });
  return w;
}

// Speech nothing was written for, { from, to, c, tried }: heard again packed anew, a different neighbourhood often helps. What stays empty and is long gets
// one more try by itself.
// idle: only with enough of it to fill a window.
export function nextHoles(holes, idle = false) {
  const pack = [];
  let length = 0;
  for (const h of holes.filter(h => !h.tried && h.to - h.from >= 2.5).sort((a, b) => a.from - b.from)) {
    const more = h.to - h.from + 0.6;
    if (pack.length && length + more > 28) break;
    pack.push(h);
    length += more;
  }
  if (pack.length && (!idle || length >= 16)) return { pack, tried: 1 };
  const alone = holes.find(h => h.tried === 1 && h.to - h.from >= 4);
  return alone ? { pack: [alone], tried: 2 } : null;
}

// A word heard inside the window -> its times in the meeting. All of a word lies in one piece.
export function placeWord(window, { start, end }) {
  let p = window.pieces[0];
  for (const q of window.pieces) if ((start + end) / 2 >= q.at - 0.2) p = q;
  const at = t => +(p.from + Math.min(p.to - p.from, Math.max(0, t - p.at))).toFixed(2);
  return { start: at(start), end: at(end), ...(p.c === undefined ? {} : { c: p.c }) };
}

// Two halves of a window, by speaking time.
export function halves({ pieces }) {
  const total = pieces.reduce((s, p) => s + p.to - p.from, 0);
  let k = 0, sum = 0;
  while (k < pieces.length - 1 && (k === 0 || sum + (pieces[k].to - pieces[k].from) / 2 < total / 2)) { sum += pieces[k].to - pieces[k].from; k++; }
  return [pieces.slice(0, k), pieces.slice(k)].map(l => shape(l.map(p => [p.from, p.to, p.c])));
}

// A second or more of talk with next to nothing written: "O" where somebody said "Sounds good to me".
export const thin = (window, words) => window.pieces.some(p => p.to - p.from >= 1
  && words.reduce((n, w) => n + (w.c === p.c && w.end > p.from && w.start < p.to ? w.text.length : 0), 0) < 3 * (p.to - p.from));

// Speech the model wrote nothing for: it sometimes writes the beginning of a long talk and stops. In one real meeting that lost 100 seconds of 27 minutes.
// Nor does a word last five seconds: what was said before it is missing then.
// whole: also when nothing at all was written.
export function missed(window, words, { gap = 2.5, whole = false } = {}) {
  const out = [];
  words = words.map(w => ({ c: w.c, start: Math.max(w.start, w.end - 0.5 - 0.12 * w.text.length), end: w.end }));
  for (const p of window.pieces) {
    let at = p.from;
    for (const w of [...words.filter(w => w.c === p.c && w.end > p.from && w.start < p.to).sort((a, b) => a.start - b.start), { start: p.to, end: p.to }]) {
      if (w.start - at >= gap) out.push([at, w.start, p.c]);
      at = Math.max(at, w.end);
    }
  }
  const total = window.pieces.reduce((s, p) => s + p.to - p.from, 0);
  return out.filter(([a, b]) => whole || b - a < total - 0.5).map(r => shape([r]));
}
