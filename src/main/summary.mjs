// The summary of a recording: what the model found, what the user made of it, and how both are shown.
// özet.json   { overview, overviewBy, items: [{ id, kind: 'task' | 'decision' | 'open', text, who, name, due, said, at, by, edited, deleted }], topics: [{
// at, text }], names, from }
//   who: a person of the transcript, so that a new name reaches the summary too. name: anyone else. from: the transcript it was made from.
import { createHash } from 'node:crypto';
import { KINDS, clock, dayText, replaceWord } from '../shared/words.mjs';

const HEADS = {
  tr: {
    overview: 'Özet', decision: 'Kararlar', task: 'Aksiyonlar', open: 'Açık konular', topics: 'Konuşulanlar', none: 'Yok', nobody: 'Sahibi belli değil',
    check: 'Yapay zekâ hazırladı, hata yapabilir. Kontrol et.', here: 'Bu özet yalnızca konuşulan konuları anlatır. Kararları ve aksiyonları Claude çıkarır.',
  },
  en: {
    overview: 'Summary', decision: 'Decisions', task: 'Action items', open: 'Open questions', topics: 'What was discussed', none: 'None', nobody: 'No owner',
    check: 'Written by AI, which can make mistakes. Please check.', here: 'This summary only tells what was discussed. Decisions and action items come from Claude.',
  },
};
const heads = lang => HEADS[lang] ?? HEADS.tr;

// Names do not count: a new name for a speaker changes nothing in what was said.
export const markOf = phrases => createHash('sha1').update(phrases.map(p => `${p.who}\t${p.text}`).join('\n')).digest('hex').slice(0, 12);

const low = s => s.toLocaleLowerCase('tr'), stems = s => new Set((low(s).match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => w.length > 2).map(w => w.slice(0, 5)));
const alike = (a, b) => {
  const x = stems(a), y = stems(b);
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.max(1, Math.min(x.size, y.size));
};
const touched = i => i.edited || i.deleted || i.by === 'user';

// What the model found this time, next to what the user wrote, changed or threw away: that stays as it is, also when the model says it again.
export function merge(before, found, names) {
  const mine = (before?.items ?? []).filter(touched),
    ids = Object.entries(names),
    free = found.items.filter(i => !mine.some(m => m.kind === i.kind && Math.abs(m.at - i.at) <= 90
      && Math.max(alike(m.text, i.text), m.was ? alike(m.was, i.text) : 0) >= 0.6));
  let n = Math.max(0, ...mine.map(m => m.id));
  const items = [...mine, ...free.map(({ kind, text, who, due, said, at }) => {
    const id = who && ids.find(([, name]) => low(name) === low(who))?.[0];
    return { id: ++n, kind, text, who: id ?? null, name: id ? null : who || null, due: due ?? null, said: said ?? '', at, by: 'model' };
  })];
  const overview = before?.overviewBy === 'user' ? { overview: before.overview, overviewBy: 'user' } : { overview: found.overview, overviewBy: 'model' };
  return {
    ...overview, items: items.sort((a, b) => a.at - b.at), topics: (found.topics ?? []).map(({ at, text }) => ({ at, text })), names: { ...names },
    from: found.from,
  };
}

// A new transcript may number the people differently: tasks stay with their person. Someone it does not know keeps the name alone.
export function follow(notes, map, names) {
  return {
    ...notes, items: notes.items.map(i => (i.who ? { ...i, who: map[i.who] ?? null, name: map[i.who] ? i.name : names[i.who] ?? i.name } : i)),
    names: Object.fromEntries(Object.entries(notes.names ?? {}).filter(([id]) => map[id]).map(([id, n]) => [map[id], n])),
  };
}

// The user's hand in it. change: { id, text?, who?, name?, due?, deleted? } | { add: kind, text, at } | { overview }
export function amend(notes, change) {
  if ('overview' in change) return { ...notes, overview: change.overview, overviewBy: 'user' };
  if (change.add)
    return {
      ...notes,
      items: [
        ...notes.items,
        {
          id: Math.max(0, ...notes.items.map(i => i.id)) + 1, kind: change.add, text: change.text, who: null, name: null, due: null, said: '', at: null,
          by: 'user',
        },
      ],
    };
  const { id, ...patch } = change;
  return {
    ...notes,
    items: notes.items.map(i => (i.id === id ? {
      ...i, ...patch, ...('text' in patch ? { was: i.was ?? i.text } : {}), ...('due' in patch ? { said: '' } : {}), edited: true,
    } : i)),
  };
}

// For the eye: today's names, nothing deleted. The texts may name "Konuşmacı 2", who has a real name since.
export function shown(notes, names) {
  const now = text => Object.entries(notes.names ?? {})
    .reduce((s, [id, was]) => (names[id] && names[id] !== was ? replaceWord(s, was, names[id]) : s), text ?? '');
  return {
    overview: now(notes.overview),
    items: notes.items.filter(i => !i.deleted).map(({ id, kind, text, who, name, due, said, at }) => ({
      id, kind, text: now(text), who, name: who ? names[who] ?? name : name ? now(name) : null, due, said, at,
    })),
    topics: (notes.topics ?? []).map(({ at, text }) => ({ at, text: now(text) })),
  };
}

const unstopped = s => s.replace(/[\s.;,]+$/, '');

// by: 'claude', or the model on this computer: that one looks for no decisions and no tasks, so nothing is said about those that are missing.
export function notesMarkdown(title, view, lang, by) {
  const t = heads(lang), here = by !== 'claude' && !view.items.length, kinds = here ? [] : KINDS,
    when = i => (i.due ? ` (${dayText(i.due, lang)})` : i.said ? ` (${i.said})` : ''),
    at = i => (i.at === null ? '' : ` [${clock(i.at)}]`);
  const list = kind => view.items.filter(i => i.kind === kind)
    .map(i => `- ${kind === 'task' ? `**${i.name ?? t.nobody}:** ${unstopped(i.text)}${when(i)}` : unstopped(i.text)}${at(i)}`)
    .join('\n')
    || t.none;
  return `# ${title}: ${low(t.overview)}\n\n> ${t.check}${here ? ` ${t.here}` : ''}\n\n## ${t.overview}\n${view.overview || t.none}\n${kinds.map(k => `\n## ${t[k]}\n${list(k)}\n`).join('')}${view.topics?.length ? `\n## ${t.topics}\n${view.topics.map(x => `- ${unstopped(x.text)} [${clock(x.at)}]`).join('\n')}\n` : ''}`;
}

// The notes as a message to send by hand: plain text for any window, HTML for mail and Teams. The app itself never sends anything and never guesses an
// address.
const LETTER = {
  tr: {
    hello: 'Merhaba,', intro: m => `${m} toplantısının notları aşağıda.`, one: (m, who) => `${m} toplantısından ${who} için çıkan aksiyonlar aşağıda.`,
    bye: 'Eksik ya da yanlış bir madde varsa yazın, düzeltirim.', subject: m => `${m}: toplantı notları`,
  },
  en: {
    hello: 'Hello,', intro: m => `Below are the notes of the meeting “${m}”.`,
    one: (m, who) => `Below are the action items for ${who} from the meeting “${m}”.`,
    bye: 'If something is missing or wrong, let me know and I will correct it.', subject: m => `${m}: meeting notes`,
  },
};
const safe = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// owner: only the action items of this person; null for everything. bare: the notes alone, without the words of a letter.
export function draft({ title, view, lang, owner = null, bare = false }) {
  const t = LETTER[lang] ?? LETTER.tr,
    h = heads(lang),
    name = title.replace(/\s+toplantısı$/i, lang === 'en' ? '$&' : ''),
    of = kind => view.items.filter(i => i.kind === kind && (!owner || i.name === owner));
  const day = i => (i.due ? dayText(i.due, lang) : i.said), task = i => [owner ? null : i.name ?? h.nobody, unstopped(i.text), day(i)];
  const parts = owner ? [[h.task, of('task').map(task)]] : [
      [h.decision, of('decision').map(i => [null, unstopped(i.text), ''])], [h.task, of('task').map(task)], [h.open, of('open').map(i => [null, unstopped(i.text), ''])],
    ],
    full = parts.filter(([, l]) => l.length);
  const intro = owner ? t.one(name, owner) : t.intro(name), over = owner ? '' : view.overview;
  const row = ([who, what, when]) => `<li>${who ? `<b>${safe(who)}:</b> ` : ''}${safe(what)}${when ? ` (${safe(when)})` : ''}</li>`;
  return {
    subject: t.subject(title),
    text: [
      ...(bare ? [title] : [t.hello, '', intro]), ...(over ? ['', over] : []),
      ...full.flatMap(([head, list]) => ['', head, ...list.map(([who, what, when]) => `- ${who ? `${who}: ` : ''}${what}${when ? ` (${when})` : ''}`)]),
      ...(bare ? [] : ['', t.bye]),
    ].join('\r\n'),
    html: [
      ...(bare ? [`<p><b>${safe(title)}</b></p>`] : [`<p>${t.hello}</p>`, `<p>${safe(intro)}</p>`]), ...(over ? [`<p>${safe(over)}</p>`] : []),
      ...full.map(([head, list]) => `<p><b>${safe(head)}</b></p><ul>${list.map(row).join('')}</ul>`), ...(bare ? [] : [`<p>${t.bye}</p>`]),
    ].join(''),
  };
}
export const owners = view => {
  const n = {};
  for (const i of view.items) if (i.kind === 'task' && i.name) n[i.name] = (n[i.name] ?? 0) + 1;
  return Object.entries(n).map(([name, count]) => ({ name, count }));
};
