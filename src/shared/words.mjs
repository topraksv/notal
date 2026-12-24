// What the window and the main process say in the same way.
export const KINDS = ['decision', 'task', 'open']; // of the points in a summary, in the order they are shown

export const clock = s => [s / 3600, (s / 60) % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
export const short = s => clock(s).replace(/^00:/, ''); // without the hours while there are none

// Puts one text in place of another. Whole words only: "Konuşmacı 1" is not "Konuşmacı 12".
export const replaceWord = (text, from, to, flags = 'gu') => text.replace(
  new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(from)}(?![\\p{L}\\p{N}])`, flags), () => to,
);

// What one correction changed, when it is a single word or two: worth asking whether it should always be written so.
export function spelling(before, after) {
  const a = before.split(/\s+/), b = after.split(/\s+/), least = Math.min(a.length, b.length);
  let i = 0, j = 0;
  while (i < least && a[i] === b[i]) i++;
  while (j < least - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const clean = l => l.join(' ').replace(/^[\s"'“”‘’(]+|[\s"'“”‘’).,!?:;…]+$/g, '');
  const from = clean(a.slice(i, a.length - j)), to = clean(b.slice(i, b.length - j)), few = s => s.split(' ').length <= 3;
  return from && to && from !== to && few(from) && few(to) && from.length >= 4 ? { from, to } : null;
}

export const localeOf = lang => (lang === 'en' ? 'en-GB' : 'tr-TR');
export const dayText = (due, lang) => new Date(`${due}T12:00`).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'long' });
