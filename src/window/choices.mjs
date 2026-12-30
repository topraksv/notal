// Choices one can see: a row with a sliding knob, small pictures of the window, flags, a list, and words as chips. Each stands where a drop-down would.
import { icon, make, put } from './dom.mjs';

// Drawn, because Windows shows a flag's emoji as the letters "TR".
const flag = lang => { const e = icon(lang); e.classList.add('flag'); e.ariaHidden = 'true'; return e; };
export const TONGUES = ['tr', 'en'].map(value => ({ value, art: () => [flag(value)] })), TONGUE_NAMES = ['Türkçe', 'English'];

// A small screen in the look it chooses: { scheme: 'dark' } or { palette: 'clay' }.
export const swatch = data => make('span', { className: 'k-swatch', data }, make('i'), make('i'), make('i'), make('i'));

// entries: [{ value, art: () => elements }]. The names come later, because the language can change. Arrow keys move the choice, Tab leaves it, Enter is the
// caller's: one press on what is chosen already says yes to all of it.
export function choices(box, entries, onPick, { className = '', onEnter = null } = {}) {
  const all = entries.map(({ value, art }) => {
    const b = make('button', { type: 'button', role: 'radio', className, data: { value } }, ...(art?.() ?? []), make('span'));
    b.onclick = () => { if (b.getAttribute('aria-checked') !== 'true') { show(value); onPick(value, b); } };
    return b;
  });
  box.setAttribute('role', 'radiogroup');
  box.replaceChildren(...all);
  function show(value) {
    box.value = value;
    for (const b of all) { const on = b.dataset.value === String(value); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
  }
  box.onkeydown = e => {
    if (e.key === 'Enter' && onEnter) { e.preventDefault(); return onEnter(); }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    to.focus();
    to.click();
  };
  return { show, name: (title, names) => {
    box.ariaLabel = title;
    all.forEach((b, i) => { put(b.lastElementChild, names[i]); b.title = className === 'k-option' ? names[i] : ''; });
  } };
}

// Words as chips with a field behind them. Enter or a comma adds, Backspace in the empty field takes the last one back.
export function words(box, onChange) {
  const list = make('span', { className: 'chips' }), input = make('input', { type: 'text', maxLength: 60, spellcheck: false });
  box.append(list, input);
  let all = [], remove = '';
  const chip = (word, i) => {
    const drop = () => { set(all.filter((_, k) => k !== i)); input.focus(); };
    const x = make('button', { type: 'button', textContent: '×', title: remove, ariaLabel: `${remove}: ${word}`, onclick: drop });
    return make('span', { className: 'k-badge' }, make('span', { textContent: word }), x);
  };
  const draw = () => list.replaceChildren(...all.map(chip));
  const set = next => { all = next; draw(); onChange?.(all.join(', ')); };
  const take = () => {
    const fresh = input.value.split(',').map(w => w.replace(/\s+/g, ' ').trim()).filter(w => w
      && !all.some(a => a.toLocaleLowerCase('tr') === w.toLocaleLowerCase('tr')));
    input.value = '';
    if (fresh.length) set([...all, ...fresh]);
  };
  input.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); take(); } else if (e.key === 'Backspace' && !input.value && all.length) set(all.slice(0, -1));
  };
  input.onblur = take;
  box.onclick = e => { if (e.target === box || e.target === list) input.focus(); };
  return {
    get value() { take(); return all.join(', '); },
    show(text, { label, hint, del }) {
      const next = text.split(',').map(w => w.trim()).filter(Boolean);
      input.ariaLabel = label;
      input.placeholder = hint;
      if (next.join() === all.join() && del === remove) return;
      remove = del;
      all = next;
      draw();
    },
  };
}
