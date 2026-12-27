// A month to pick a day from. Chromium's own calendar takes neither the palette nor the glass.
import { button, icon, make, put } from './dom.mjs';

// The local day: toISOString() would say yesterday after midnight in Istanbul.
const dayOf = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

// The weeks of a month, seven places each; a place outside the month is null. first: the day a week starts with, 1 for Monday to 7 for Sunday.
export function weeks(year, month, first) {
  const blank = (new Date(year, month, 1).getDay() - first + 7) % 7, days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((blank + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const n = w * 7 + d - blank + 1;
    return n > 0 && n <= days ? n : null;
  }));
}

// chosen: 'YYYY-MM-DD' or null. onPick gets the same, null for no date.
export function calendar(chosen, { t, locale, onPick }) {
  const today = dayOf(new Date()), first = new Intl.Locale(locale).getWeekInfo().firstDay, say = (d, how) => d.toLocaleDateString(locale, how);
  let at = new Date(`${chosen ?? today}T00:00`); // where the keyboard stands
  const by = n => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n);
  const month = n => {
    const last = new Date(at.getFullYear(), at.getMonth() + n + 1, 0).getDate();
    return new Date(at.getFullYear(), at.getMonth() + n, Math.min(at.getDate(), last));
  };
  const name = make('b', { ariaLive: 'polite' }), grid = make('div', { role: 'grid' });
  const cell = n => {
    if (!n) return make('span', { role: 'gridcell' });
    const d = new Date(at.getFullYear(), at.getMonth(), n), day = dayOf(d);
    const b = make('button', {
      type: 'button', role: 'gridcell', tabIndex: n === at.getDate() ? 0 : -1, textContent: n, onclick: () => onPick(day),
      ariaLabel: say(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), ariaSelected: day === chosen,
    });
    if (day === today) b.ariaCurrent = 'date';
    return b;
  };
  function show(d, focus) {
    at = d;
    put(name, say(at, { month: 'long', year: 'numeric' }));
    grid.ariaLabel = name.textContent;
    const row = (...cells) => make('div', { className: 'week', role: 'row' }, ...cells);
    const heads = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, first + i)).map(x => make( // 1 January 2024 was a Monday
      'span', { role: 'columnheader', ariaLabel: say(x, { weekday: 'long' }), textContent: say(x, { weekday: 'short' }) },
    ));
    grid.replaceChildren(row(...heads), ...weeks(at.getFullYear(), at.getMonth(), first).map(w => row(...w.map(cell))));
    if (focus) grid.querySelector('[tabindex="0"]').focus();
  }
  grid.onkeydown = e => {
    const place = (at.getDay() - first + 7) % 7;
    const to = {
      ArrowLeft: () => by(-1), ArrowRight: () => by(1), ArrowUp: () => by(-7), ArrowDown: () => by(7), Home: () => by(-place), End: () => by(6 - place),
      PageUp: () => month(-1), PageDown: () => month(1),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    show(to(), true);
  };
  const turn = (n, label, art) => make('button', { type: 'button', className: 'k-icon-button', title: label, ariaLabel: label, onclick: () => show(month(n)) }, icon(art));
  show(at);
  return make(
    'div', { className: 'calendar' }, make('header', {}, name, turn(-1, t.monthBefore, 'back'), turn(1, t.monthAfter, 'on')), grid,
    make('footer', {}, chosen && button(t.noDate, () => onPick(null)), button(t.today, () => onPick(today))),
  );
}
