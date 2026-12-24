// The notes as a message to send by hand: plain text for any window, HTML for mail and Teams. The app itself never sends anything and never guesses an address.
import { dayText } from '../shared/words.mjs';
import { bare as end, heads } from './summary.mjs';

const TEXT = {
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
  const t = TEXT[lang] ?? TEXT.tr,
    h = heads(lang),
    name = title.replace(/\s+toplantısı$/i, lang === 'en' ? '$&' : ''),
    of = kind => view.items.filter(i => i.kind === kind && (!owner || i.name === owner));
  const day = i => (i.due ? dayText(i.due, lang) : i.said), task = i => [owner ? null : i.name ?? h.nobody, end(i.text), day(i)];
  const parts = owner ? [[h.task, of('task').map(task)]] : [
      [h.decision, of('decision').map(i => [null, end(i.text), ''])], [h.task, of('task').map(task)], [h.open, of('open').map(i => [null, end(i.text), ''])],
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
