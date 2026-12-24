// One recording as the window shows it, and the user's changes to it. Every change can be taken back.
import { parseTranscript } from '../transcribe/speech.mjs';
import { draft, owners } from './draft.mjs';
import { fileOf, has, readInfo, readJson, writeFile, writeJson } from './library.mjs';
import { amend, markOf, notesMarkdown, parseNotes, shown } from './notes.mjs';
import { canRestore } from './sound.mjs';
import { corrected, readable, reading, respell } from './texts.mjs';
import fs from 'node:fs';

const text = (dir, f) => { try { return fs.readFileSync(fileOf(dir, f), 'utf8'); } catch { return null; } };

// Recordings made before December 2026 have only the readable texts.
function fromText(dir) {
  const md = text(dir, 'transcript'); if (md === null) return null; const prints = readInfo(dir).voices ?? {}, ids = {}, me = ['Ben', 'Me']; let n = 0;
  const lines = parseTranscript(md), phrases = lines.map((l, i) => ({ c: me.includes(l.who) ? 0 : 1, who: ids[l.who] ??= me.includes(l.who) ? 'me' : String(n++), start: l.start, end: Math.max(l.start + 1, Math.min(l.start + 60, lines[i + 1]?.start ?? l.start + 5)), text: l.text }));
  return { phrases, names: Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name])), prints: Object.fromEntries(Object.entries(prints).filter(([name]) => ids[name]).map(([name, p]) => [ids[name], p])) };
}
export function load(dir) {
  const machine = readJson(dir, 'machine') ?? fromText(dir), edits = readJson(dir, 'edits', []); if (!machine) return { machine, edits, notes: null };
  const md = has(dir, 'notes') ? null : text(dir, 'summary'); return { machine, edits, notes: readJson(dir, 'notes') ?? (md && parseNotes(md, corrected(machine, edits).names)) };
}
const talk = dir => readJson(dir, 'talk')?.map(({ at, who, text }) => ({ time: new Date(at).toTimeString().slice(0, 5), who, text })) ?? [...(text(dir, 'chat') ?? '').matchAll(/^- \*\*([\d:.]+) (.+?):\*\* ([\s\S]*?)(?=\n- \*\*|\n\n|\n*$(?![\s\S]))/gm)].map(([, at, who, said]) => ({ time: at.slice(0, 5), who, text: said }));

export function view(dir, lang) {
  const { machine, edits, notes } = load(dir), chat = talk(dir), again = canRestore(dir), undo = Boolean(past.get(dir)?.length); if (!machine) return { lines: null, people: [], notes: null, chat, again, undo };
  const { lines, people } = reading(machine, edits), { phrases, names } = corrected(machine, edits), seen = notes && shown(notes, names);
  return { lines, people, notes: seen && { ...seen, by: notes.by ?? 'here', owners: owners(seen).filter(o => o.name !== names.me), stale: Boolean(notes.from && notes.from !== markOf(phrases)) }, chat, again, undo };
}

const title = dir => readInfo(dir).name ?? '', when = dir => { const { start } = readInfo(dir); return start ? new Date(start).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' }) : ''; };
// The readable texts always say what the window says.
export function writeTexts(dir, lang, { machine, edits, notes } = load(dir)) {
  if (!machine) return; writeFile(dir, 'transcript', readable(title(dir), when(dir), reading(machine, edits).lines));
  if (notes) writeFile(dir, 'summary', notesMarkdown(title(dir), shown(notes, corrected(machine, edits).names), lang));
}
export const draftOf = (dir, lang, owner, bare = false) => { const { machine, edits, notes } = load(dir); return notes && draft({ title: title(dir), view: shown(notes, corrected(machine, edits).names), lang, owner, bare }); };

const past = new Map(); // recording -> what it was before each change of this session
// what: { edit: a correction of the transcript } | { notes: a change of the summary } | { spell: { from, to } }
export function change(dir, what, lang) {
  const now = load(dir); if (!now.machine) return 0; const before = { edits: now.edits, notes: now.notes, ...(what.spell ? { spell: true } : {}) }; let places = 0;
  if (what.edit) now.edits = [...now.edits, what.edit];
  if (what.notes && now.notes) now.notes = amend(now.notes, what.notes);
  if (what.spell) for (const p of corrected(now.machine, now.edits).phrases) { const to = respell(p.text, [what.spell]); if (to !== p.text) { now.edits = [...now.edits, { op: 'text', c: p.c, start: p.start, end: p.end, was: p.who, old: p.text, text: to }]; places++; } }
  past.set(dir, [...(past.get(dir) ?? []).slice(-49), before]); save(dir, now, lang); return places;
}
export function undo(dir, lang) { const list = past.get(dir); if (!list?.length) return null; const now = load(dir), { spell = false, ...before } = list.pop(); save(dir, { ...now, ...before }, lang); return { spell, name: now.edits.length > before.edits.length && now.edits.at(-1).op === 'name' }; }
export const forget = dir => past.delete(dir); // the transcript was made anew, or the folder has another name
export const newNotes = dir => { for (const b of past.get(dir) ?? []) delete b.notes; }; // a new summary: corrections of the transcript can still be taken back

function save(dir, { machine, edits, notes }, lang) {
  if (!has(dir, 'machine')) writeJson(dir, 'machine', machine); writeJson(dir, 'edits', edits); if (notes) writeJson(dir, 'notes', notes);
  clearTimeout(waiting.get(dir)?.timer); waiting.set(dir, { lang, timer: setTimeout(() => settle(dir), 300) }); // the readable texts follow a moment later, so that the window answers at once
}
const waiting = new Map(), settle = dir => { const w = waiting.get(dir); waiting.delete(dir); clearTimeout(w.timer); if (fs.existsSync(dir)) writeTexts(dir, w.lang); };
export const flush = () => { for (const dir of [...waiting.keys()]) settle(dir); }; // before the app ends
