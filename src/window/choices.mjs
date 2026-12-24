// Choices one can see: a row with a sliding thumb, small pictures of the window, flags, and words as chips. Each stands where a drop-down would.
import { make } from './dom.mjs';

const FLAGS = {
  tr: '<rect width="24" height="16" fill="#e30a17"/><circle cx="8.6" cy="8" r="4" fill="#fff"/><circle cx="9.6" cy="8" r="3.2" fill="#e30a17"/><path fill="#fff" d="m11.4 8 3.6-1.17-2.22 3.06V6.11L15 9.17Z"/>',
  en: '<rect width="24" height="16" fill="#012169"/><path stroke="#fff" stroke-width="3.2" d="m0 0 24 16M24 0 0 16"/><path stroke="#c8102e" stroke-width="1.3" d="m0 0 24 16M24 0 0 16"/><path stroke="#fff" stroke-width="5.2" d="M12 0v16M0 8h24"/><path stroke="#c8102e" stroke-width="3" d="M12 0v16M0 8h24"/>',
};
const flag = lang => `<svg class="flag" viewBox="0 0 24 16" aria-hidden="true">${FLAGS[lang]}</svg>`;
export const TONGUES = ['tr', 'en'].map(value => ({ value, art: flag(value) })), TONGUE_NAMES = ['Türkçe', 'English'];

// The window itself, small: background, sidebar, a few lines and the button.
const scene = dark => {
  const [base, fold, pane, line, soft] = dark ? ['#10161c', '#24454f', '#2b343d', '#e9edf0', '#66727d']
    : ['#eceff0', '#c3d6d3', '#ffffff', '#29313a', '#a7b1ba'];
  return `<rect width="120" height="74" fill="${base}"/><path fill="${fold}" opacity=".75" d="M0 46c26-16 48 8 76-4s34-6 44-10v42H0Z"/><path fill="#8b9583" opacity="${dark ? .35 : .4}" d="M0 60c30-10 60 8 120-8v22H0Z"/><rect x="6" y="6" width="32" height="62" rx="7" fill="${pane}" opacity=".85"/><rect x="11" y="13" width="17" height="4" rx="2" fill="${line}"/><rect x="11" y="24" width="22" height="3" rx="1.5" fill="${soft}"/><rect x="11" y="31" width="18" height="3" rx="1.5" fill="${soft}"/><rect x="11" y="38" width="20" height="3" rx="1.5" fill="${soft}"/><rect x="58" y="15" width="42" height="5" rx="2.5" fill="${line}"/><rect x="66" y="24" width="26" height="3" rx="1.5" fill="${soft}"/><circle cx="79" cy="47" r="12" fill="${pane}" opacity=".8"/><circle cx="79" cy="47" r="6" fill="#ff453a"/>`;
};
export const look = theme => `<svg class="look" viewBox="0 0 120 74" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${scene(theme === 'dark')}${theme === 'auto' ? `<clipPath id="half"><path d="M76 0h44v74H44Z"/></clipPath><g clip-path="url(#half)">${scene(true)}</g>` : ''}</svg>`;

// The thumb of a row stands behind what is chosen; it glides only once it has a place. -> puts it there
export function thumbOf(box) {
  const thumb = box.querySelector('.thumb');
  const place = () => {
    const on = box.querySelector('[aria-checked=true], [aria-selected=true]');
    if (!thumb || !on?.offsetWidth) return;
    thumb.style.width = `${on.offsetWidth}px`;
    thumb.style.translate = `${on.offsetLeft}px 0`;
    requestAnimationFrame(() => thumb.classList.add('placed'));
  };
  new ResizeObserver(place).observe(box);
  return place;
}

// entries: [{ value, art }]. The names come later, because the language can change. Arrow keys move the choice, Tab leaves it.
export function choices(box, entries, onPick) {
  const all = entries.map(({ value, art = '' }) => {
    const b = make('button', { type: 'button', role: 'radio', data: { value } });
    b.innerHTML = `${art}<span></span>`;
    b.onclick = () => { if (b.getAttribute('aria-checked') !== 'true') { show(value); onPick(value, b); } };
    return b;
  });
  box.setAttribute('role', 'radiogroup');
  box.append(...all);
  const place = thumbOf(box);
  function show(value) {
    box.value = value;
    for (const b of all) { const on = b.dataset.value === String(value); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
    place();
  }
  box.onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    to.focus();
    to.click();
  };
  return { show, name: (title, names) => {
    box.ariaLabel = title;
    all.forEach((b, i) => { const s = b.lastElementChild; if (s.textContent !== names[i]) { s.textContent = names[i]; place(); } });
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
    return make('span', { className: 'chip' }, make('span', { textContent: word }), x);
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
