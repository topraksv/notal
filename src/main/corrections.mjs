// The transcript as people read it: what the models wrote, with the user's corrections on top. The two are kept apart, so that a transcript made anew keeps
// every correction.
//   transcript.json   { language, phrases: [{ c: 0 microphone or 1 computer, who, start, end, text }], prints: { who: numbers }, names: { who: name } }
//   düzeltmeler.json  [{ op: 'name', who, name }, { op: 'same', who, as }, { op: 'who', c, start, end, was, who, name }, { op: 'text', c, start, end, was,
//                     old, text, by }]   was: whose words they were; by: 'claude' when the user's Claude corrected the sentence,
//                     'back' when the user took that back
import { clock, replaceWord } from '../shared/words.mjs';
import { like } from './known.mjs';

const EDGE = 0.3; // seconds the edges of a sentence may move when the transcript is made again
const within = (p, e) => p.c === e.c && (e.was === undefined || p.who === e.was)
  && (p.start + p.end) / 2 >= e.start - EDGE && (p.start + p.end) / 2 <= e.end + EDGE;
// A correction made on this very transcript means exactly its sentence; only on a newer one the edges may have moved.
const meant = (phrases, e) => {
  const same = phrases.filter(p => p.c === e.c && (e.was === undefined || p.who === e.was)
    && Math.abs(p.start - e.start) < 0.01 && Math.abs(p.end - e.end) < 0.01);
  return same.length ? same : phrases.filter(p => within(p, e));
};

export function corrected(machine, edits = []) {
  // n stays with a sentence whatever happens to the others: Claude names sentences by it
  let phrases = machine.phrases.map(({ c, who, start, end, text, sure }, i) => ({
    n: i + 1, c, who: String(who), start, end, text, ...(sure === undefined ? {} : { sure }),
  }));
  const names = { ...machine.names };
  for (const e of edits) {
    if (e.op === 'name') names[e.who] = e.name;
    else if (e.op === 'same') { for (const p of phrases) if (p.who === e.who) p.who = e.as; }
    else if (e.op === 'who') { for (const p of meant(phrases, e)) { p.who = e.who; p.edited = true; } if (!names[e.who]) names[e.who] = e.name ?? e.who; }
    else if (e.op === 'text') {
      const own = meant(phrases, e);
      if (!own.length) continue;
      // fixed: what stood there before Claude corrected it. hand: the user wrote or approved it, and nobody else changes it any more.
      const at = phrases.indexOf(own[0]), { fixed, ...first } = own[0], one = { ...first, end: Math.max(...own.map(p => p.end)), text: e.text };
      delete one.sure;
      if (e.by === 'claude') one.fixed = fixed ?? own.map(p => p.text).join(' ');
      else Object.assign(one, { hand: true, edited: Boolean(first.edited) || e.text !== (fixed ?? first.text) });
      phrases = phrases.filter(p => !own.includes(p));
      if (e.text) phrases.splice(at, 0, one);
    }
  }
  return { phrases, names };
}

const PAUSE = 2, LONG = 420; // seconds and letters after which a speaker gets a new paragraph
// Joins neighbouring phrases of one speaker into paragraphs.
export function paragraphs(phrases) {
  const out = [];
  for (const p of [...phrases].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && last.who === p.who && p.start - last.end < PAUSE && last.text.length < LONG) {
      last.text += ' ' + p.text;
      last.end = Math.max(last.end, p.end);
      if (p.parts) last.parts.push(...p.parts);
    } else out.push({ ...p, ...(p.parts ? { parts: [...p.parts] } : {}) });
  }
  return out;
}

// What corrected() gave, in paragraphs; each knows the sentences it is made of.
export function reading({ phrases, names }) {
  const out = [];
  for (const p of paragraphs(phrases.map(p => ({ ...p, parts: [p] }))))
    out.push({
      who: p.who, name: names[p.who] ?? p.who, c: p.c, start: p.start, end: p.end, text: p.text,
      parts: p.parts.map(({ start, end, text, fixed }) => ({ start, end, text, ...(fixed === undefined ? {} : { fixed }) })),
      ...(p.parts.some(x => x.edited) ? { edited: true } : {}),
    });
  const heard = [...new Set(phrases.map(p => p.who))];
  return { lines: out, people: heard.map(who => ({ who, name: names[who] ?? who })) };
}

export const transcriptMarkdown = (title, when, lines) => `# ${title}: transcript\n\n${when}\n\n${lines.map(l => `**[${clock(l.start)}] ${l.name}:** ${l.text}`).join('\n\n')}\n`;

// Where a corrected sentence is in the new transcript. It may be part of a longer one now: then only its own words change, the others stay. Null when it
// cannot be found.
function again(e, phrases) {
  const own = phrases.filter(p => within({ ...p, who: String(p.who) }, e)),
    long = phrases.find(p => p.c === e.c && p.start < e.end && p.end > e.start && e.old && p.text !== e.old && p.text.includes(e.old));
  if (long) return { ...e, was: undefined, start: long.start, end: long.end, old: long.text, text: long.text.replace(e.old, () => e.text).trim() };
  return own.reduce((s, p) => s + p.end - p.start, 0) <= (e.end - e.start) * 1.3 + 0.5 ? e : null;
}

// The people may be numbered differently in a new transcript; their voices tell who is who. Old number -> new number.
export function sameVoices(before, after) {
  const map = { me: 'me' }, taken = new Set(['me']);
  if (after.prints) {
    const pairs = Object.entries(before.prints ?? {})
      .filter(([who]) => who !== 'me')
      .flatMap(([who, a]) => Object.entries(after.prints).map(([k, b]) => [like(a, b), who, k]))
      .filter(([s]) => s >= 0.5)
      .sort((a, b) => b[0] - a[0]);
    for (const [, who, k] of pairs) if (!map[who] && !taken.has(k)) { map[who] = k; taken.add(k); } // the surest pair first
  }
  return map;
}

// The user's corrections of an older transcript, for a new one. Claude's go with the text they were made for.
export function carry(before, edits, after) {
  const map = sameVoices(before, after), { names } = corrected(before, edits), extra = {}, out = [], one = !after.phrases.some(p => p.c === 0);
  const now = who => map[who] ?? (extra[who] ??= /^new/.test(who) ? who : `new${who}`); // someone the new transcript does not know: stays a person of their own
  let phrases = after.phrases; // with the corrections so far: two of them may be in one sentence now
  for (const e of edits.filter(x => !x.by)) {
    const c = one ? 1 : e.c;
    if (e.op === 'text') {
      const n = again({ ...e, c, was: undefined }, phrases);
      if (n) {
        out.push(n);
        if (n.old !== e.old) phrases = phrases.map(p => (p.c === n.c && p.start === n.start && p.end === n.end ? { ...p, text: n.text } : p));
      }
    } else if (e.op === 'who') {
      const who = now(e.who);
      out.push({ ...e, c, was: undefined, who, name: names[e.who] });
    } else if (e.op === 'name') {
      if (map[e.who] || /^new/.test(e.who)) out.push({ ...e, who: now(e.who) });
    } else if (e.op === 'same') {
      const [a, b] = [e.who, e.as].map(x => map[x] ?? (/^new/.test(x) ? x : null));
      if (a && b && a !== b) out.push({ ...e, who: a, as: b });
    }
  }
  return out;
}

// Words the user wants written another way, always. Endings stay: "servis yerine" -> "ServiceLayer'a" is beyond this, so only whole words are replaced.
export const respell = (text, list) => list.reduce((s, { from, to }) => replaceWord(s, from, to, 'giu'), text);

// Names of the word list are written the way they stand there: "copilot" becomes "Copilot". Short ones may be other words as well (SAP, sap).
export const cased = names => names.split(',').map(n => n.trim()).filter(n => n.length >= 5 && /\p{Lu}/u.test(n)).map(n => ({ from: n, to: n }));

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
