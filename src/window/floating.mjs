// What floats above the page: the list of people to choose from, and the note after a change with the way back.
import { $, make } from './dom.mjs';

const low = s => s.toLocaleLowerCase('tr').trim();

export const face = (name, me) => make('span', {
  className: me ? 'face me' : 'face', ariaHidden: 'true',
  textContent: name ? /\d+$/.exec(name)?.[0] ?? name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr') : '?',
});

// Next to what was clicked, and always inside the window.
export function place(box, anchor) {
  const a = anchor.getBoundingClientRect(), gap = 6;
  box.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = box, below = a.bottom + gap + h < innerHeight - 10;
  box.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, a.left))}px`; box.style.top = `${Math.max(48, below ? a.bottom + gap : a.top - gap - h)}px`;
}

let closing = null; // ends the open list
export const closeMenu = () => closing?.(null);
// people: [{ who, name, me }] of this meeting. known: names from other meetings. nobody: label for "no one". Resolves to { who, name } | { name } | {
// nobody: true } | null.
export function pick(anchor, { title, hint, addAs, people, known = [], nobody = null, start = '' }) {
  closeMenu();
  const box = $('menu'), [head, input, list] = box.children;
  head.textContent = title;
  input.value = start;
  input.placeholder = hint;
  input.ariaLabel = title;
  let rows = [], at = -1;
  const others = known.filter(n => !people.some(p => low(p.name) === low(n)));
  const mark = i => {
    at = i;
    rows.forEach((r, k) => r.node.setAttribute('aria-selected', k === i));
    rows[i]?.node.scrollIntoView({ block: 'nearest' });
    if (rows[i]) input.setAttribute('aria-activedescendant', rows[i].node.id);
  };
  const fill = () => {
    const typed = input.value.trim(), fits = n => low(n).includes(low(typed));
    rows = [];
    if (nobody && !typed) rows.push({ value: { nobody: true }, text: nobody });
    for (const p of people) if (fits(p.name)) rows.push({ value: { who: p.who, name: p.name }, text: p.name, me: p.me });
    for (const n of others.filter(fits).slice(0, 5)) rows.push({ value: { name: n }, text: n });
    if (typed && !rows.some(r => low(r.text) === low(typed))) rows.push({ value: { name: typed }, text: addAs.replace('{name}', typed), add: typed });
    rows.forEach((r, i) => {
      r.node = make(
        'div', { role: 'option', id: `person-${i}`, className: 'option' }, face(r.value.nobody ? '' : r.add ?? r.text, r.me),
        make('span', { textContent: r.text }),
      );
    });
    list.replaceChildren(...rows.map(r => r.node));
    const same = rows.findIndex(r => low(r.text) === low(typed));
    mark(typed ? (same >= 0 ? same : 0) : -1);
    if (!box.hidden) place(box, anchor);
  };
  return new Promise(done => {
    const outside = e => { if (!box.contains(e.target)) closing(null); };
    closing = value => {
      closing = null;
      box.hidden = true;
      document.removeEventListener('pointerdown', outside, true);
      if (box.contains(document.activeElement) || document.activeElement === document.body) anchor.focus?.({ preventScroll: true });
      done(value);
    };
    input.oninput = fill;
    list.onpointermove = e => { const i = rows.findIndex(r => r.node.contains(e.target)); if (i >= 0 && i !== at) mark(i); };
    list.onclick = e => { const r = rows.find(x => x.node.contains(e.target)); if (r) closing(r.value); };
    input.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (rows.length) mark((at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % rows.length);
      }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (rows[at]) closing(rows[at].value);
      } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closing(null); }
    };
    fill();
    place(box, anchor);
    input.focus({ preventScroll: true });
    input.select();
    setTimeout(() => { if (closing) document.addEventListener('pointerdown', outside, true); });
  });
}

let timer = 0;
// buttons: [[label, action], ...]. Stays while the pointer or the keyboard is on it.
export function toast(text, buttons = []) {
  const box = $('toast');
  clearTimeout(timer);
  const wait = () => { clearTimeout(timer); timer = setTimeout(hideToast, 8000); };
  box.replaceChildren(make('span', { textContent: text }), ...buttons.map(([textContent, act]) => make('button', {
    className: 'button', textContent, onclick: () => {
      hideToast();
      act();
    },
  })));
  box.hidden = false;
  box.classList.remove('in');
  void box.offsetWidth;
  box.classList.add('in');
  box.onpointerenter = box.onfocusin = () => clearTimeout(timer); box.onpointerleave = box.onfocusout = wait; wait();
}
export function hideToast() { clearTimeout(timer); $('toast').hidden = true; }

// Turns a text on the page into a field and back. save(text) only when it changed; next(back) for the Tab key.
export function write(el, { save, next = null, empty = false, at = null }) {
  if (el.isContentEditable) return;
  const before = el.textContent;
  let over = false;
  el.contentEditable = 'plaintext-only';
  el.classList.add('writing');
  el.focus({ preventScroll: true });
  const range = (at && document.caretRangeFromPoint(...at)) || document.createRange();
  if (!el.contains(range.startContainer)) { range.selectNodeContents(el); range.collapse(false); }
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  const end = keep => {
    if (over) return;
    over = true;
    el.onkeydown = el.onblur = null;
    el.removeAttribute('contenteditable');
    el.classList.remove('writing');
    getSelection().removeAllRanges();
    const now = el.textContent.replace(/\s+/g, ' ').trim();
    if (keep && now !== before.trim() && (now || empty)) save(now); else { el.textContent = before; if (!keep || !now) save(null); }
  };
  el.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      end(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      end(false);
    } else if (e.key === 'Tab' && next) { e.preventDefault(); const go = next(e.shiftKey); end(true); go?.(); }
  };
  el.onblur = () => end(true);
}
