// The summary of a recording: what the model found, what the user made of it, and how both are shown.
//   özet.json   { overview, overviewBy, items: [{ id, kind: 'task' | 'decision' | 'open', text, who, name, due, said, at, by, edited, deleted }], topics: [{ at, text }], names, from }
//   who: a person of the transcript, so that a new name reaches the summary too. name: anyone else. from: the transcript it was made from.
import { createHash } from 'node:crypto';
import { clock } from '../transcribe/speech.mjs';
import { renameIn } from './voices.mjs';

export const KINDS = ['decision', 'task', 'open'];
const HEADS = { tr: { overview: 'Özet', decision: 'Kararlar', task: 'Aksiyonlar', open: 'Açık konular', topics: 'Konuşulanlar', none: 'Yok', nobody: 'Sahibi belli değil', check: 'Yapay zekâ hazırladı, hata yapabilir. Kontrol et.' }, en: { overview: 'Summary', decision: 'Decisions', task: 'Action items', open: 'Open questions', topics: 'What was discussed', none: 'None', nobody: 'No owner', check: 'Written by AI, which can make mistakes. Please check.' } };
export const heads = lang => HEADS[lang] ?? HEADS.tr;

// Names do not count: a new name for a speaker changes nothing in what was said.
export const markOf = phrases => createHash('sha1').update(phrases.map(p => `${p.who}\t${p.text}`).join('\n')).digest('hex').slice(0, 12);

const low = s => s.toLocaleLowerCase('tr'), stems = s => new Set((low(s).match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => w.length > 2).map(w => w.slice(0, 5)));
const alike = (a, b) => { const x = stems(a), y = stems(b); let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.max(1, Math.min(x.size, y.size)); };
const touched = i => i.edited || i.deleted || i.by === 'user';

// What the model found this time, next to what the user wrote, changed or threw away: that stays as it is, also when the model says it again.
export function merge(before, found, names) {
  const mine = (before?.items ?? []).filter(touched), ids = Object.entries(names), free = found.items.filter(i => !mine.some(m => m.kind === i.kind && Math.abs(m.at - i.at) <= 90 && Math.max(alike(m.text, i.text), m.was ? alike(m.was, i.text) : 0) >= 0.6)); let n = Math.max(0, ...mine.map(m => m.id));
  const items = [...mine, ...free.map(({ kind, text, who, due, said, at }) => { const id = who && ids.find(([, name]) => low(name) === low(who))?.[0]; return { id: ++n, kind, text, who: id ?? null, name: id ? null : who || null, due: due ?? null, said: said ?? '', at, by: 'model' }; })];
  const overview = before?.overviewBy === 'user' ? { overview: before.overview, overviewBy: 'user' } : { overview: found.overview, overviewBy: 'model' };
  return { ...overview, items: items.sort((a, b) => a.at - b.at), topics: (found.topics ?? []).map(({ at, text }) => ({ at, text })), names: { ...names }, from: found.from };
}

// A new transcript may number the people differently: tasks stay with their person. Someone it does not know keeps the name alone.
export function follow(notes, map, names) {
  return { ...notes, items: notes.items.map(i => (i.who ? { ...i, who: map[i.who] ?? null, name: map[i.who] ? i.name : names[i.who] ?? i.name } : i)), names: Object.fromEntries(Object.entries(notes.names ?? {}).filter(([id]) => map[id]).map(([id, n]) => [map[id], n])) };
}

// The user's hand in it. change: { id, text?, who?, name?, due?, deleted? } | { add: kind, text, at } | { overview }
export function amend(notes, change) {
  if ('overview' in change) return { ...notes, overview: change.overview, overviewBy: 'user' };
  if (change.add) return { ...notes, items: [...notes.items, { id: Math.max(0, ...notes.items.map(i => i.id)) + 1, kind: change.add, text: change.text, who: null, name: null, due: null, said: '', at: null, by: 'user' }] };
  const { id, ...patch } = change; return { ...notes, items: notes.items.map(i => (i.id === id ? { ...i, ...patch, ...('text' in patch ? { was: i.was ?? i.text } : {}), ...('due' in patch ? { said: '' } : {}), edited: true } : i)) };
}

// For the eye: today's names, nothing deleted. The texts may name "Konuşmacı 2", who has a real name since.
export function shown(notes, names) {
  const now = text => Object.entries(notes.names ?? {}).reduce((s, [id, was]) => (names[id] && names[id] !== was ? renameIn(s, was, names[id]) : s), text ?? '');
  return { overview: now(notes.overview), items: notes.items.filter(i => !i.deleted).map(({ id, kind, text, who, name, due, said, at }) => ({ id, kind, text: now(text), who, name: who ? names[who] ?? name : name ? now(name) : null, due, said, at })), topics: (notes.topics ?? []).map(({ at, text }) => ({ at, text: now(text) })) };
}

export const dayText = (due, lang) => new Date(`${due}T12:00`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long' });
const end = s => s.replace(/[\s.;,]+$/, '');

export function notesMarkdown(title, view, lang) {
  const t = heads(lang), when = i => (i.due ? ` (${dayText(i.due, lang)})` : i.said ? ` (${i.said})` : ''), at = i => (i.at === null ? '' : ` [${clock(i.at)}]`);
  const list = kind => view.items.filter(i => i.kind === kind).map(i => `- ${kind === 'task' ? `**${i.name ?? t.nobody}:** ${end(i.text)}${when(i)}` : end(i.text)}${at(i)}`).join('\n') || t.none;
  return `# ${title}: ${low(t.overview)}\n\n> ${t.check}\n\n## ${t.overview}\n${view.overview || t.none}\n${KINDS.map(k => `\n## ${t[k]}\n${list(k)}\n`).join('')}${view.topics?.length ? `\n## ${t.topics}\n${view.topics.map(x => `- ${end(x.text)} [${clock(x.at)}]`).join('\n')}\n` : ''}`;
}

// A summary written before December 2026 exists only as text.
export function parseNotes(md, names) {
  const byName = Object.fromEntries(Object.entries(names).map(([id, n]) => [n, id])), items = [], text = []; let kind = null;
  for (const line of md.split('\n').map(l => l.trim())) {
    const head = line.match(/^## (.+)$/)?.[1]; if (head) { kind = Object.values(HEADS).flatMap(h => Object.entries(h)).find(([, v]) => v === head)?.[0] ?? null; continue; } if (!line || line.startsWith('# ')) continue;
    if (kind === 'overview') { text.push(line); continue; } const m = line.match(/^- (?:\*\*(.+?):\*\* )?(.*?)(?: \(([^()]*)\))?(?: \[(\d+):(\d\d):(\d\d)\])?$/); if (!m || !KINDS.includes(kind)) continue;
    const [, who, said, when, h, min, s] = m, id = byName[who]; items.push({ id: items.length + 1, kind, text: said, who: id ?? null, name: id || !who || Object.values(HEADS).some(x => x.nobody === who) ? null : who, due: null, said: when ?? '', at: h ? +h * 3600 + +min * 60 + +s : null, by: 'model' });
  }
  return { overview: text.join(' '), overviewBy: 'model', items, names, from: null };
}
