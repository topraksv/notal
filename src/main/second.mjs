// The transcript next to what the light model heard in the same places, for the user's Claude to read.
// The two models fail differently: where Whisper writes a word that makes no sense, the other one has often heard the right one, without punctuation.
const NEAR = 0.6; // seconds a word may lie outside the sentence it belongs to

// words: [{ c, start, end, text }]. -> [{ n, c, who, name, start, end, text, first, other, sure, hand }] first: before Claude corrected it.
export function sideBySide({ phrases, names }, words) {
  const heard = new Map(phrases.map(p => [p, []])), sides = [0, 1].map(c => ({ list: phrases.filter(p => p.c === c), from: 0, at: 0 }));
  for (const w of words) {
    const at = (w.start + w.end) / 2, side = sides[w.c];
    if (!side) continue;
    // both are in the order of time: what is long over is not looked at again
    if (at < side.at) side.from = 0;
    side.at = at;
    while (side.list[side.from]?.end < at - 60) side.from++;
    let best = null, away = NEAR;
    for (let i = side.from; i < side.list.length; i++) {
      const p = side.list[i], d = Math.max(p.start - at, at - p.end, 0);
      if (d < away) { best = p; away = d; }
      if (!d || p.start > at + NEAR) break;
    }
    if (best) heard.get(best).push(w.text);
  }
  return phrases.map(p => ({
    n: p.n, c: p.c, who: p.who, name: names[p.who] ?? p.who, start: p.start, end: p.end, text: p.text,
    ...(p.fixed === undefined ? {} : { first: p.fixed }), ...(heard.get(p).length ? { other: heard.get(p).join(' ') } : {}),
    ...(p.sure < 0.7 ? { sure: p.sure } : {}), ...(p.hand ? { hand: true } : {}),
  }));
}
