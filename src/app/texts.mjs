// The transcript as people read it: what the models wrote, with the user's corrections on top. The two are kept apart, so that a transcript made anew keeps every correction.
//   transcript.json   { language, seconds, phrases: [{ c, who, start, end, text }], prints: { who: numbers }, names: { who: name } }   c: 0 microphone, 1 computer
//   düzeltmeler.json  [{ op: 'name', who, name } | { op: 'who', c, start, end, was, who, name } | { op: 'text', c, start, end, was, old, text } | { op: 'same', who, as }]   was: whose words they were
import { paragraphs, transcriptMarkdown } from '../transcribe/speech.mjs';

const NEAR = 0.3; // seconds the edges of a sentence may move when the transcript is made again
const within = (p, e) => p.c === e.c && (e.was === undefined || p.who === e.was) && (p.start + p.end) / 2 >= e.start - NEAR && (p.start + p.end) / 2 <= e.end + NEAR;
// A correction made on this very transcript means exactly its sentence; only on a newer one the edges may have moved.
const meant = (phrases, e) => { const same = phrases.filter(p => p.c === e.c && (e.was === undefined || p.who === e.was) && Math.abs(p.start - e.start) < 0.01 && Math.abs(p.end - e.end) < 0.01); return same.length ? same : phrases.filter(p => within(p, e)); };
const like = (a, b) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return s / (Math.sqrt(x * y) || 1); };

export function corrected(machine, edits = []) {
  let phrases = machine.phrases.map(({ c, who, start, end, text, sure }) => ({ c, who: String(who), start, end, text, ...(sure === undefined ? {} : { sure }) })); const names = { ...machine.names };
  for (const e of edits) {
    if (e.op === 'name') names[e.who] = e.name;
    else if (e.op === 'same') { for (const p of phrases) if (p.who === e.who) p.who = e.as; }
    else if (e.op === 'who') { for (const p of meant(phrases, e)) { p.who = e.who; p.edited = true; } if (!names[e.who]) names[e.who] = e.name ?? e.who; }
    else if (e.op === 'text') { const own = meant(phrases, e); if (!own.length) continue; const at = phrases.indexOf(own[0]), one = { ...own[0], end: Math.max(...own.map(p => p.end)), text: e.text, edited: true }; delete one.sure; phrases = phrases.filter(p => !own.includes(p)); if (e.text) phrases.splice(at, 0, one); }
  }
  return { phrases, names };
}

// Neighbouring sentences of one speaker as one paragraph; each knows the sentences it is made of.
export function reading(machine, edits) {
  const { phrases, names } = corrected(machine, edits), out = [];
  for (const p of paragraphs(phrases.map(p => ({ ...p, parts: [p] })))) out.push({ who: p.who, name: names[p.who] ?? p.who, c: p.c, start: p.start, end: p.end, text: p.text, parts: p.parts.map(({ start, end, text }) => ({ start, end, text })), ...(p.parts.some(x => x.edited) ? { edited: true } : {}) });
  const heard = [...new Set(phrases.map(p => p.who))]; return { lines: out, people: heard.map(who => ({ who, name: names[who] ?? who })) };
}

export const readable = (title, when, lines) => transcriptMarkdown(title, when, lines.map(l => ({ start: l.start, who: l.name, text: l.text })));

// Where a corrected sentence is in the new transcript. It may be part of a longer one now: then only its own words change, the others stay. Null when it cannot be found.
function again(e, phrases) {
  const own = phrases.filter(p => within({ ...p, who: String(p.who) }, e)), long = phrases.find(p => p.c === e.c && p.start < e.end && p.end > e.start && e.old && p.text !== e.old && p.text.includes(e.old));
  if (long) return { ...e, was: undefined, start: long.start, end: long.end, old: long.text, text: long.text.replace(e.old, () => e.text).trim() };
  return own.reduce((s, p) => s + p.end - p.start, 0) <= (e.end - e.start) * 1.3 + 0.5 ? e : null;
}

// The people may be numbered differently in a new transcript; their voices tell who is who. Old number -> new number.
export function sameVoices(before, after) {
  const map = { me: 'me' }, taken = new Set(['me']); if (after.prints) {
    const pairs = Object.entries(before.prints ?? {}).filter(([who]) => who !== 'me').flatMap(([who, a]) => Object.entries(after.prints).map(([k, b]) => [like(a, b), who, k])).filter(([s]) => s >= 0.5).sort((a, b) => b[0] - a[0]);
    for (const [, who, k] of pairs) if (!map[who] && !taken.has(k)) { map[who] = k; taken.add(k); } // the surest pair first
  }
  return map;
}

// Corrections made on an older transcript, for a new one.
export function carry(before, edits, after) {
  const map = sameVoices(before, after), { names } = corrected(before, edits), extra = {}, out = [], one = !after.phrases.some(p => p.c === 0);
  const now = who => map[who] ?? (extra[who] ??= /^new/.test(who) ? who : `new${who}`); // someone the new transcript does not know: stays a person of their own
  let phrases = after.phrases; // with the corrections so far: two of them may be in one sentence now
  for (const e of edits) {
    const c = one ? 1 : e.c; if (e.op === 'text') { const n = again({ ...e, c, was: undefined }, phrases); if (n) { out.push(n); if (n.old !== e.old) phrases = phrases.map(p => (p.c === n.c && p.start === n.start && p.end === n.end ? { ...p, text: n.text } : p)); } } else if (e.op === 'who') { const who = now(e.who); out.push({ ...e, c, was: undefined, who, name: names[e.who] }); } else if (e.op === 'name') { if (map[e.who] || /^new/.test(e.who)) out.push({ ...e, who: now(e.who) }); } else if (e.op === 'same') { const [a, b] = [e.who, e.as].map(x => map[x] ?? (/^new/.test(x) ? x : null)); if (a && b && a !== b) out.push({ ...e, who: a, as: b }); }
  }
  return out;
}

const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Words the user wants written another way, always. Endings stay: "servis yerine" -> "ServiceLayer'a" is beyond this, so only whole words are replaced.
export const respell = (text, list) => list.reduce((s, { from, to }) => s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(from)}(?![\\p{L}\\p{N}])`, 'giu'), () => to), text);

// Names of the word list are written the way they stand there: "copilot" becomes "Copilot". Short ones may be other words as well (SAP, sap).
export const cased = names => names.split(',').map(n => n.trim()).filter(n => n.length >= 5 && /\p{Lu}/u.test(n)).map(n => ({ from: n, to: n }));

// What one correction changed, when it is a single word or two: worth asking whether it should always be written so.
export function spelling(before, after) {
  const a = before.split(/\s+/), b = after.split(/\s+/); let i = 0, j = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const clean = l => l.join(' ').replace(/^[\s"'“”‘’(]+|[\s"'“”‘’).,!?:;…]+$/g, ''), from = clean(a.slice(i, a.length - j)), to = clean(b.slice(i, b.length - j));
  return from && to && from !== to && from.split(' ').length <= 3 && to.split(' ').length <= 3 && from.length >= 4 ? { from, to } : null;
}
