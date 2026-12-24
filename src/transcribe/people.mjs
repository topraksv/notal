// Voices of all ten-second windows -> people, and people -> who says which word. Pure steps, no model.
export const STEP = 10 / 589; // seconds per answer of the cutting model
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = v => { const n = Math.sqrt(dot(v, v)) || 1; return Float32Array.from(v, x => x / n); };

// windows: [{ start, voices: [{ runs, alone, seconds, print }] }]. known: prints of people settled earlier, they keep their numbers.
// Two single prints of one person agree to about 0.6, the averages of many to 0.9, so the same number means less the more sound stands behind it.
// clear() takes that out and leaves how alike the voices themselves are: above 0.85 for one person in two calls, below 0.5 even for two people who sound alike.
const AGREE = 0.6, clear = n => Math.sqrt((1 + (n - 1) * AGREE) / (n * AGREE));
export function findPeople(windows, { same = 0.62, solid = 2, least = 10, known = [] } = {}) {
  const all = windows.flatMap((w, n) => w.voices.map(v => ({ v, n }))).filter(x => x.v.print), sure = all.filter(x => x.v.seconds >= solid), base = sure.length ? sure : all;
  const items = [...known.map((print, person) => ({ print, w: 30, count: 8, clear: clear(8), seconds: 0, person, windows: [] })), ...base.map(({ v, n }) => ({ print: v.print, w: Math.min(v.seconds, 8), count: 1, clear: clear(1), seconds: v.seconds, windows: [n] }))], n = items.length;
  // like[i][j]: product of the sums of two groups. Joining two groups adds their rows, so no print is touched twice and hours of meeting take a moment.
  const like = items.map(a => Float64Array.from(items, b => a.w * b.w * dot(a.print, b.print))), live = new Set(items.keys()), alike = (i, j) => like[i][j] / Math.sqrt(like[i][i] * like[j][j]) * items[i].clear * items[j].clear, best = items.map(() => null);
  const seen = (a, b) => { const s = new Set(b.windows); let k = 0; for (const w of new Set(a.windows)) if (s.has(w)) k++; return k; };
  const allowed = (i, j, s) => !(items[i].person !== undefined && items[j].person !== undefined) && (s >= 0.8 || seen(items[i], items[j]) < 3); // heard side by side again and again: two people who sound alike
  const seek = i => { let top = same, to = -1; for (const j of live) if (j !== i) { const s = alike(i, j); if (s > top && allowed(i, j, s)) { top = s; to = j; } } best[i] = to < 0 ? null : [top, to]; };
  for (const i of live) seek(i);
  for (;;) {
    let i = null; for (const k of live) if (best[k] && (i === null || best[k][0] > best[i][0])) i = k; if (i === null) break;
    const j = best[i][1], a = items[i], b = items[j]; live.delete(j); for (const k of live) { if (k !== i) like[i][k] = like[k][i] += like[j][k]; } like[i][i] += like[j][j] + 2 * like[i][j]; a.seconds += b.seconds; a.count += b.count; a.clear = clear(a.count); a.person ??= b.person; a.windows = [...a.windows, ...b.windows]; (a.parts ??= [a]).push(...(b.parts ?? [b]));
    for (const k of live) if (k === i || best[k]?.[1] === j || best[k]?.[1] === i) seek(k); else { const s = alike(k, i); if (s > (best[k]?.[0] ?? same) && allowed(k, i, s)) best[k] = [s, i]; }
  }
  const groups = [...live].map(i => { const g = items[i], sum = new Float64Array(g.print.length); for (const p of g.parts ?? [g]) for (let k = 0; k < sum.length; k++) sum[k] += p.print[k] * p.w; return { ...g, mean: unit(sum) }; }), strong = groups.filter(g => g.person !== undefined || (g.seconds >= least && new Set(g.windows).size >= 2));
  const kept = strong.length ? strong : groups.sort((a, b) => b.seconds - a.seconds).slice(0, 1);
  // One person can sound like two: near the microphone and far from it, awake and tired. A small group that is close to one large group, and hardly ever heard within ten seconds of it, is the same person:
  // two people who talk to each other are heard together all the time. The large group also has to be around, within half a minute most of the time: somebody who only
  // speaks in another part of the meeting may simply have a similar voice, and words under a wrong name are worse than one person under two.
  const around = (a, b) => { const own = [...new Set(b.windows)]; return own.filter(i => a.windows.some(k => Math.abs(k - i) <= 6)).length / own.length; };
  for (const b of [...kept].sort((x, y) => x.seconds - y.seconds)) {
    if (b.person !== undefined || kept.length < 2) continue; const [[near, a], [next] = [0]] = kept.filter(g => g !== b).map(g => [dot(g.mean, b.mean), g]).sort((x, y) => y[0] - x[0]);
    if (near < 0.5 || near - next < 0.1 || b.seconds > a.seconds / 5 || seen(a, b) > new Set(b.windows).size / 4 || around(a, b) < 0.5) continue;
    kept.splice(kept.indexOf(b), 1); a.seconds += b.seconds; a.windows = [...a.windows, ...b.windows]; // the large group keeps its own print, it is the clearer one
  }

  // Every voice goes to the person it resembles most, unless it resembles nobody: a cough, a laugh, someone passing by.
  // Such a voice gets nobody and its words go to the turn they touch.
  // two voices of one window share a person only when both clearly are that person.
  for (const w of windows) {
    const taken = new Map(), list = w.voices.map(v => ({ v, like: v.print ? kept.map(g => dot(g.mean, v.print)) : null })).sort((a, b) => b.v.seconds - a.v.seconds);
    for (const { v, like } of list) {
      v.person = null; v.sure = 0; if (!like || !kept.length) continue;
      const order = like.map((s, k) => [s, k]).sort((a, b) => b[0] - a[0]), free = order.filter(([s, k]) => !taken.has(k) || (s > 0.45 && taken.get(k) > 0.45)), [s, k] = free[0] ?? order[0];
      v.person = k; v.sure = s - (free[1]?.[0] ?? 0); if (s < 0.2 && kept.length > 1) v.person = null; else taken.set(k, Math.max(taken.get(k) ?? 0, s));
    }
  }
  const spoke = kept.map(() => Infinity); for (const w of windows) for (const v of w.voices) if (v.person !== null && v.seconds > 0.5) spoke[v.person] = Math.min(spoke[v.person], w.start + (v.runs[0]?.[0] ?? 0) * STEP);
  const rank = kept.map((g, k) => k).sort((a, b) => (kept[a].person ?? Infinity) - (kept[b].person ?? Infinity) || spoke[a] - spoke[b]), number = []; rank.forEach((k, n) => { number[k] = kept[k].person ?? n; }); // new people are numbered in the order they first speak
  for (const w of windows) for (const v of w.voices) if (v.person !== null) v.person = number[v.person];
  const prints = []; kept.forEach((g, k) => { prints[number[k]] = Array.from(g.mean, x => +x.toFixed(4)); }); return { prints };
}

// How strongly each person is heard at every step of the meeting: both windows that cover a moment have a say, the one with it nearer to its middle more.
export function timeline(windows, people, seconds) {
  const n = Math.ceil(seconds / STEP) + 1, heard = Array.from({ length: people }, () => new Float32Array(n)), weight = new Float32Array(n);
  for (const w of windows) {
    const at = Math.round(w.start / STEP); for (let i = 0; i < 589 && at + i < n; i++) weight[at + i] += Math.min(i, 588 - i) + 20;
    for (const v of w.voices) if (v.person !== null && v.person !== undefined) for (const [a, b] of v.runs) for (let i = a; i < b && at + i < n; i++) heard[v.person][at + i] += Math.min(i, 588 - i) + 20;
  }
  for (const h of heard) for (let i = 0; i < n; i++) if (weight[i]) h[i] /= weight[i];
  return heard;
}

// Words of one channel -> sentences, each with one speaker. heard: result of timeline(); a sentence whose speaker changes half way is cut there.
export function speakers(words, heard) {
  const at = t => Math.max(0, Math.round(t / STEP)), who = w => { const from = at(w.start), to = Math.max(from + 1, at(w.end)); let best = null, top = 0.15; heard.forEach((h, p) => { let s = 0; for (let i = from; i < to; i++) s += h[i] ?? 0; s /= to - from; if (s > top) { top = s; best = p; } }); return best; };
  const list = words.map(w => ({ ...w, who: who(w) })), ends = w => /[.?!…]["”']?$/.test(w.text);
  let last = null; for (const w of list) { if (w.who === null && last && w.start - last.end < 1) w.who = last.who; if (w.who !== null) last = w; } // unheard words follow the word before, else the one after
  for (let i = list.length - 2; i >= 0; i--) if (list[i].who === null) list[i].who = list[i + 1].who; for (const w of list) w.who ??= 0;
  const out = []; let cur = [];
  const close = () => {
    if (!cur.length) return; const time = new Map(); for (const w of cur) time.set(w.who, (time.get(w.who) ?? 0) + Math.max(0.05, w.end - w.start)); const total = [...time.values()].reduce((a, b) => a + b, 0), [main, most] = [...time].sort((a, b) => b[1] - a[1])[0];
    const runs = []; if (most / total >= 0.75 || cur.length < 4) runs.push([main, cur]); else for (const w of cur) { const l = runs.at(-1); if (l && l[0] === w.who) l[1].push(w); else runs.push([w.who, [w]]); }
    for (let i = 1; i < runs.length; i++) if (runs[i][1].length < 2 && runs.length > 1) { runs[i - 1][1].push(...runs[i][1]); runs.splice(i--, 1); } // one stray word is not a turn
    for (const [p, ws] of runs) { const l = out.at(-1); if (l && l.who === p && l.open) { l.words.push(...ws); } else out.push({ who: p, words: [...ws] }); } for (const o of out) o.open = false; cur = [];
  };
  for (const w of list) { if (cur.length && w.start - cur.at(-1).end > 1.2) close(); cur.push(w); if (ends(w)) close(); } close();
  return out.map(({ who, words }) => ({ who, start: words[0].start, end: words.at(-1).end, text: words.map(w => w.text).join(' '), words: words.map(({ text, start, end, p }) => [text, start, end, p]) }));
}
