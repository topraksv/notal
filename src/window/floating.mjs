// What floats above the page: the list of people to choose from, and the note after a change with the way back.
import { $, button, icon, make, put } from './dom.mjs';

const low = s => s.toLocaleLowerCase('tr').trim();

export const face = (name, me) => make('span', {
  className: me ? 'face me' : 'face', ariaHidden: 'true',
  textContent: name ? /\d+$/.exec(name)?.[0] ?? name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr') : '?',
});

// Next to what was clicked, inside both the window and its column.
export function place(box, anchor, column = document.body) {
  const a = anchor.getBoundingClientRect(), gap = 6;
  box.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = box, below = a.bottom + gap + h < innerHeight - 10;
  const left = Math.max(10, Math.min(innerWidth - w - 10, column.getBoundingClientRect().right - w, a.left));
  box.style.left = `${left}px`; box.style.top = `${Math.max(48, below ? a.bottom + gap : a.top - gap - h)}px`;
  // It grows out of the button that opened it, so which row a menu belongs to stays in sight.
  box.style.transformOrigin = `${Math.max(0, Math.min(w, a.left + a.width / 2 - left))}px ${below ? '0' : '100%'}`;
}

let closing = null; // ends the open list
export const closeMenu = () => closing?.(null);
// people: [{ who, name, me }] of this meeting. known: names from other meetings. nobody: label for "no one".
// now: who it is today. While nothing is typed that one leads the list, ticked, and choosing it changes nothing.
// Resolves to { who, name }, { name }, { nobody: true } or null.
export function pick(anchor, { title, hint, addAs, people, known = [], nobody = null, now }) {
  closeMenu();
  const box = $('menu'), [head, { firstChild: input }, list] = box.children;
  head.textContent = title;
  input.value = '';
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
    if (nobody && !typed) rows.push({ value: { nobody: true }, text: nobody, face: '' });
    for (const p of people) if (fits(p.name)) rows.push({ value: { who: p.who, name: p.name }, text: p.name, me: p.me });
    for (const n of others.filter(fits).slice(0, 5)) rows.push({ value: { name: n }, text: n });
    if (typed && !rows.some(r => low(r.text) === low(typed))) rows.push({ value: { name: typed }, text: addAs.replace('{name}', typed), face: typed });
    if (!typed) {
      const same = rows.find(r => r.text === now);
      rows = [{ text: now, ...same, value: null }, ...rows.filter(r => r !== same)];
    }
    rows.forEach((r, i) => {
      r.node = make(
        'div', { role: 'option', id: `person-${i}`, className: 'k-menu-item' }, face(r.face ?? r.text, r.me),
        make('span', { textContent: r.text }),
      );
      if (!r.value) r.node.setAttribute('aria-checked', 'true');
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
      } else if (e.key === 'Enter') { e.preventDefault(); if (rows[at]) closing(rows[at].value); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closing(null); }
    };
    fill();
    place(box, anchor);
    input.focus({ preventScroll: true });
    setTimeout(() => { if (closing) document.addEventListener('pointerdown', outside, true); });
  });
}

const root = document.documentElement, hold = name => parseFloat(getComputedStyle(root).getPropertyValue(`--motion-${name}-hold`));
let timer = 0, over = null, next = null; // next: a note that waits for the way back to leave
// buttons: [[label, action], ...]. Stays while the pointer or the keyboard is on it. left: what is still to be done once the note
// leaves without one of its buttons. Only another such note takes its place; any other waits behind it. tone: 'error' or 'warning', for what went wrong.
export function toast(text, buttons = [], left = null, tone = null) {
  if (over && !left) { next = [text, buttons, null, tone]; return; }
  const waiting = next;
  next = null;
  endToast();
  next = waiting;
  const box = $('toast'), stay = hold(buttons.length || tone === 'error' ? 'undo' : 'notice'), count = buttons.length && root.hasAttribute('data-still') ? make('small', { ariaHidden: 'true' }) : null;
  const act = ([label, then]) => button(label, () => { over = null; endToast(); then(); });
  const bar = make('div', { className: 'k-undo', data: tone ? { tone } : {} }, tone && icon('alert'), make('span', { textContent: text }), count, ...buttons.map(act));
  bar.style.setProperty('--k-left', `${stay}ms`);
  // the line that runs out starts anew with the time it stands for; without motion the seconds are said instead
  const wait = () => {
    for (const a of bar.getAnimations({ subtree: true })) if (a.animationName === 'k-drain') a.currentTime = 0;
    let ms = stay;
    const tick = () => {
      if (ms <= 0) return endToast();
      if (count) put(count, String(Math.ceil(ms / 1000)));
      ms -= 1000;
      timer = setTimeout(tick, Math.min(1000, ms + 1000));
    };
    clearTimeout(timer);
    tick();
  };
  box.replaceChildren(bar);
  box.hidden = false;
  box.onpointerenter = box.onfocusin = () => clearTimeout(timer);
  box.onpointerleave = box.onfocusout = wait;
  over = left;
  wait();
}
export function endToast() {
  const box = $('toast');
  clearTimeout(timer);
  if (!box.hidden) {
    // what is seen leaving is a picture of the note: the note itself is gone at once
    const ghost = box.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.inert = true;
    ghost.dataset.leaving = '';
    box.hidden = true;
    box.after(ghost);
    Promise.allSettled(ghost.getAnimations().map(a => a.finished)).then(() => ghost.remove());
  }
  const act = over, then = next;
  over = next = null;
  act?.();
  if (then) toast(...then);
}
// Moving on to another recording takes a note away, but not one whose way back is still open, nor a fault that waits behind it unseen.
export const hideToast = () => { if (next?.[3] !== 'error') next = null; if (!over) endToast(); };
// The way back without a walk to its button: the note is the last stop for Tab and may be gone by then.
// edits: this key can undo a change too, and one made after the delete waits behind the note and goes first.
export const takeBack = edits => Boolean(over) && !(edits && next?.[1].length) && ($('toast').querySelector('button').click(), true);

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
    if (e.key !== 'Enter' && e.key !== 'Escape' && (e.key !== 'Tab' || !next)) return;
    e.preventDefault();
    const go = e.key === 'Tab' ? next(e.shiftKey) : null;
    end(e.key !== 'Escape');
    go?.();
  };
  el.onblur = () => end(true);
}
