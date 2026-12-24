// One recording as the window shows it, and the user's changes to it. Every change can be taken back.
import { draft, owners } from './draft.mjs';
import { readInfo, readJson, writeFile, writeJson } from './library.mjs';
import { amend, markOf, notesMarkdown, shown } from './summary.mjs';
import { canRestore } from './sound.mjs';
import { corrected, readable, reading, respell } from './corrections.mjs';
import fs from 'node:fs';

export const load = dir => ({ machine: readJson(dir, 'machine'), edits: readJson(dir, 'edits', []), notes: readJson(dir, 'notes') });
const talk = dir => readJson(dir, 'talk', []).map(({ at, who, text }) => ({ time: new Date(at).toTimeString().slice(0, 5), who, text }));

export function view(dir) {
  const { machine, edits, notes } = load(dir), chat = talk(dir), again = canRestore(dir), undo = Boolean(past.get(dir)?.length);
  if (!machine) return { lines: null, people: [], notes: null, chat, again, undo };
  const { lines, people } = reading(machine, edits), { phrases, names } = corrected(machine, edits), seen = notes && shown(notes, names);
  return {
    lines, people,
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
// The readable texts always say what the window says.
export function writeTexts(dir, lang, { machine, edits, notes } = load(dir)) {
  if (!machine) return;
  writeFile(dir, 'transcript', readable(title(dir), when(dir), reading(machine, edits).lines));
  if (notes) writeFile(dir, 'summary', notesMarkdown(title(dir), shown(notes, corrected(machine, edits).names), lang));
}
export const draftOf = (dir, lang, owner, bare = false) => {
  const { machine, edits, notes } = load(dir);
  return notes && draft({ title: title(dir), view: shown(notes, corrected(machine, edits).names), lang, owner, bare });
};

const past = new Map(); // recording -> what it was before each change of this session
// what: { edit: a correction of the transcript } | { notes: a change of the summary } | { spell: { from, to } }
export function change(dir, what, lang) {
  const now = load(dir);
  if (!now.machine) return 0;
  const before = { edits: now.edits, notes: now.notes, ...(what.spell ? { spell: true } : {}) };
  let places = 0;
  if (what.edit) now.edits = [...now.edits, what.edit];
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
