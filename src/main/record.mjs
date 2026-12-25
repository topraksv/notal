// One recording as the window shows it, and the user's changes to it. Every change can be taken back.
import fs from 'node:fs';
import { corrected, reading, respell, sideBySide, transcriptMarkdown } from './corrections.mjs';
import { has, readInfo, readJson, writeFile, writeJson } from './library.mjs';
import { canRestore } from './sound.mjs';
import { amend, draft, markOf, notesMarkdown, owners, shown } from './summary.mjs';

export const load = dir => ({ machine: readJson(dir, 'machine'), edits: readJson(dir, 'edits', []), notes: readJson(dir, 'notes') });
const talk = dir => readJson(dir, 'talk', []).map(({ at, who, text }) => ({ time: new Date(at).toTimeString().slice(0, 5), who, text }));

export function view(dir) {
  const { machine, edits, notes } = load(dir), chat = talk(dir), again = canRestore(dir), undo = Boolean(past.get(dir)?.length);
  if (!machine) return { lines: null, people: [], notes: null, chat, again, undo };
  const now = corrected(machine, edits), { phrases, names } = now, { lines, people } = reading(now), seen = notes && shown(notes, names);
  return {
    lines, people, fixed: phrases.filter(p => p.fixed !== undefined).length,
    once: again && machine.language === 'tr' && !has(dir, 'second'), // from an earlier Notal: it can still be heard a second time
    notes: seen && {
      ...seen, by: notes.by ?? 'here', owners: owners(seen).filter(o => o.name !== names.me), stale: Boolean(notes.from && notes.from !== markOf(phrases)),
    },
    chat, again, undo,
  };
}

const title = dir => readInfo(dir).name ?? '', when = dir => {
  const { start } = readInfo(dir);
  return start ? new Date(start).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' }) : '';
};
// The readable texts always say what the window says, and so does what Claude reads.
export function writeTexts(dir, lang, { machine, edits, notes } = load(dir)) {
  if (!machine) return;
  const now = corrected(machine, edits);
  writeFile(dir, 'transcript', transcriptMarkdown(title(dir), when(dir), reading(now).lines));
  writeJson(dir, 'lines', sideBySide(now, readJson(dir, 'second', [])));
  if (notes) writeFile(dir, 'summary', notesMarkdown(title(dir), shown(notes, now.names), lang, notes.by));
}
export const draftOf = (dir, lang, owner, bare = false) => {
  const { machine, edits, notes } = load(dir);
  return notes && draft({ title: title(dir), view: shown(notes, corrected(machine, edits).names), lang, owner, bare });
};

// The chat of the meeting, wherever it came from: [{ at: ISO time, who, text }].
export function keepMessages(dir, list) {
  if (!list?.length) return;
  const day = d => d.toLocaleDateString('tr-TR'), out = [`# ${title(dir)}: chat`];
  let last = '';
  for (const m of list) {
    const at = new Date(m.at);
    if (day(at) !== last) out.push('', `## ${last = day(at)}`, '');
    out.push(`- **${at.toLocaleTimeString('tr-TR')} ${m.who}:** ${m.text.replace(/\n/g, '\n  ')}`);
  }
  writeJson(dir, 'talk', list);
  writeFile(dir, 'chat', `${out.join('\n')}\n`);
}

const past = new Map(); // recording -> what it was before each change of this session
// what: { edit: a correction of the transcript } | { fixes: Claude's corrections } | { unfix: true, take all of those back } | { notes: a change of the
// summary } | { spell: { from, to } }
export function change(dir, what, lang) {
  const now = load(dir);
  if (!now.machine) return 0;
  const before = { edits: now.edits, notes: now.notes, ...(what.spell ? { spell: true } : {}) };
  let places = 0;
  if (what.edit) now.edits = [...now.edits, what.edit];
  if (what.fixes) now.edits = [...now.edits, ...what.fixes];
  if (what.unfix) now.edits = now.edits.filter(e => e.by !== 'claude');
  if (what.notes && now.notes) now.notes = amend(now.notes, what.notes);
  if (what.spell) for (const p of corrected(now.machine, now.edits).phrases) {
    const to = respell(p.text, [what.spell]);
    if (to !== p.text) { now.edits = [...now.edits, { op: 'text', c: p.c, start: p.start, end: p.end, was: p.who, old: p.text, text: to }]; places++; }
  }
  past.set(dir, [...(past.get(dir) ?? []).slice(-49), before]); save(dir, now, lang);
  return places;
}
export function undo(dir, lang) {
  const list = past.get(dir);
  if (!list?.length) return null;
  const now = load(dir), { spell = false, ...before } = list.pop();
  save(dir, { ...now, ...before }, lang);
  return { spell, name: now.edits.length > before.edits.length && now.edits.at(-1).op === 'name' };
}
export const forget = dir => past.delete(dir); // the transcript was made anew, or the folder has another name
export const newNotes = dir => { for (const b of past.get(dir) ?? []) delete b.notes; }; // a new summary: corrections of the transcript can still be taken back

function save(dir, { edits, notes }, lang) {
  writeJson(dir, 'edits', edits);
  if (notes) writeJson(dir, 'notes', notes);
  // the readable texts follow a moment later, so that the window answers at once
  clearTimeout(waiting.get(dir)?.timer); waiting.set(dir, { lang, timer: setTimeout(() => settle(dir), 300) });
}
const waiting = new Map(), settle = dir => {
  const w = waiting.get(dir);
  waiting.delete(dir);
  clearTimeout(w.timer);
  if (fs.existsSync(dir)) writeTexts(dir, w.lang);
};
export const flush = () => { for (const dir of [...waiting.keys()]) settle(dir); }; // before the app ends
