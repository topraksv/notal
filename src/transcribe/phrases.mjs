import { STEP, dot, findPeople, speakers, timeline } from './people.mjs';
import { isGhost } from './speech.mjs';

export const MIC = 0, OTHERS = 1; // the two sides of a recording

// Words and voices of both sides -> phrases. who: 'me', 'room1'... (others at the same microphone), 0, 1, 2... (people on the computer side, in the order
// they first speak).
export function settle(sides, { seconds, room = false, me = null, terms = '', said = [] } = {}) {
  const phrases = [], prints = {}, order = s => [...s.words].sort((a, b) => a.start - b.start), [mic, far] = sides;
  const people = findPeople(far.windows), heard = timeline(far.windows, people.prints.length, seconds);
  people.prints.forEach((p, i) => { prints[i] = p; });
  const here = findPeople(mic.windows, { least: 20 }),
    near = timeline(mic.windows, here.prints.length, seconds),
    names = here.prints.map(() => 'me'),
    talk = near.map(h => h.reduce((s, x) => s + (x > 0.4 ? STEP : 0), 0));
  // A voice at the microphone that is always heard together with one of the others, and sounds like them, is their echo.
  here.prints.forEach((p, i) => {
    people.prints.forEach((q, k) => {
      if (dot(p, q) < 0.35) return;
      let both = 0;
      near[i].forEach((x, t) => { if (x > 0.4 && Math.max(heard[k][t], heard[k][t - 12] ?? 0) > 0.3) both += STEP; });
      if (both > talk[i] * 0.6) names[i] = null;
    });
  });
  const real = names.map((n, i) => i).filter(i => names[i]);
  if (real.length) {
    const first = me ? real.reduce((a, b) => (dot(here.prints[b], me) > dot(here.prints[a], me) ? b : a)) : -1,
      own = first >= 0 && dot(here.prints[first], me) >= 0.5 ? first : real.reduce((a, b) => (talk[b] > talk[a] ? b : a));
    let n = 0;
    for (const i of real) if (i !== own && room && dot(here.prints[i], here.prints[own]) < 0.3) names[i] = `room${++n}`;
    prints.me = here.prints[own];
    for (const i of real) if (names[i] !== 'me') prints[names[i]] = here.prints[i];
  }
  for (const p of speakers(order(mic), near)) if (!names.length || names[p.who]) phrases.push({ ...p, who: names[p.who] ?? 'me', c: MIC });
  for (const p of speakers(order(far), heard)) phrases.push({ ...p, c: OTHERS });
  const alone = real.length === 1 ? talk[real[0]] : 0; // seconds of a single voice at the microphone: enough of it teaches the app the user's own voice
  return {
    phrases: phrases.filter(p => !isGhost(p.text, terms, {
      said, sure: p.words.reduce((s, w) => s + w[3], 0) / p.words.length,
    })).sort((a, b) => a.start - b.start || a.end - b.end),
    prints, alone,
  };
}
