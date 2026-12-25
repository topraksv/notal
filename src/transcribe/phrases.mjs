// The words around the speech model: what it reads before it listens, and what is made of the words it wrote.
import { STEP, dot, findPeople, speakers, timeline } from './people.mjs';

// ---- before: the hint ----

// The model takes over the spelling, the language and the style of this text, so the words of the meeting stand in it the way people say them. A bare list
// is not enough: with "Claude" in a list the model still wrote "Cloud", with "Claude'a sorarım" it wrote "Claude" in every place that was tried.
const SAID = {
  tr: { 'use case': 'Üç tane use case var.', Copilot: 'Copilot da yapıyor bunu.', GitHub: "GitHub'a pushladım.", Claude: "Tamam, Claude'a sorarım." },
  en: { 'use case': 'We have three use cases.', Copilot: 'Copilot can do that.', GitHub: 'I pushed it to GitHub.', Claude: "Okay, I'll ask Claude." },
};
const PLAIN = { tr: ['Evet, öyle yapalım.', 'Tamam, ben bakarım.'], en: ["Yes, let's do that.", "Okay, I'll take care of it."] };

// names: the words of the settings and of this meeting. full: a sentence, the list, the other sentences. short: the sentences alone, for a window in which
// the model lost itself in the list.
export function hintOf(names, language) {
  const said = Object.entries(SAID[language] ?? SAID.tr).filter(([name]) => names.includes(name)).map(([, text]) => text),
    [first, last] = PLAIN[language] ?? PLAIN.tr,
    sentences = [first, ...(said.length ? said : [last])];
  return { sentences, short: sentences.join(' '), full: list => [first, ...(list ? [`${list}.`] : []), ...sentences.slice(1)].join(' ') };
}

// In Turkish talk "cloud" and "Claude" sound the same, and a model that expects one never writes the other. The word beside it tells.
const AFTER = /(?<!\p{L})Claude(?=\s+(?:ortam|sunucu|servis|altyapı|mimari|sağlayıcı|tabanlı|maliyet|geçiş|depolama|environment|server|provider|migration|connector|storage|native|infrastructure|hosting|flow))/giu;
const BEFORE = /(?<=(?<!\p{L})(?:azure|aws|google|oracle|ibm|hibrit|private|public|hybrid|multi)[\s-]+)Claude(?!\p{L})/giu;
const MOVED = /(?<!\p{L})Claude(?=['’](?:a|da|dan)\s+(?:taşı|barın|migrate|host|yedekle))/giu; // "cloud'a taşıdık"
export const tellApart = text => text.replace(AFTER, 'cloud').replace(BEFORE, 'cloud').replace(MOVED, 'cloud');

// ---- after: what nobody said ----

// Whisper fills silence with lines it learned from subtitles.
const GHOSTS = /^(altyaz[ıi]( m\.? ?k\.?)?|izlediğiniz için teşekkür(ler| ederim| ederiz)|abone olmay[ıi] unutmay[ıi]n.*|bir sonraki videoda görüşmek üzere.*|thanks? (you )?for watching.*|please subscribe.*|subtitles by.*|♪+)$/i;
// terms: the words of the hint, said: its sentences. People really say such sentences too, so one of them only counts as read aloud when the model was not
// sure of it.
export function isGhost(text, terms = '', { said = [], sure = 1 } = {}) {
  const t = text.trim().replace(/[.!?…\s]+$/, '');
  if (t.split(/\s+/).length > 2 && terms.toLowerCase().includes(t.toLowerCase())) return true; // it read the hint aloud
  if (sure < 0.6 && said.some(s => s.toLowerCase().replace(/[.!?…\s]+$/, '') === t.toLowerCase())) return true;
  if (!/\p{L}|\p{N}/u.test(t) || GHOSTS.test(t) || GHOSTS.test(t.toLocaleLowerCase('tr'))) return true; // İ and I need Turkish rules
  const words = t.toLowerCase().split(/\s+/);
  return words.length >= 8 && new Set(words).size <= words.length / 5; // stuck in a loop
}

// The model sometimes repeats the same words until its page is full. Keeps them once.
export function unloop(words) {
  const t = words.map(w => w.text.trim().toLowerCase());
  for (let i = 0; i < t.length; i++) for (let size = 1; size <= 12; size++) {
    let n = 1;
    while (t.slice(i + n * size, i + (n + 1) * size).join(' ') === t.slice(i, i + size).join(' ') && i + (n + 1) * size <= t.length) n++;
    if (n >= (size < 3 ? 6 : 4)) return [...words.slice(0, i + size), ...unloop(words.slice(i + n * size))];
  }
  return words;
}

// ---- after: who said what ----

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
