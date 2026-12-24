import { THEMED, mark } from '../shared/brand/logo.mjs';
import { strings } from '../shared/strings.mjs';
import { $, make } from './dom.mjs';

const { api } = window;
let edited = false;
$('mark').innerHTML = mark({ ...THEMED, small: true });
const answer = record => api.answer({ record, edited, name: $('name').value, source: document.querySelector('[name=source]:checked')?.value ?? '' });
const option = ({ id, name }, i) => make('label', { className: 'option', title: name },
  make('input', { type: 'radio', name: 'source', value: id, checked: !i }), make('span', { textContent: name }));

api.on('ask', ({ app, name, sources, lang, motion }) => {
  const t = strings(lang);
  document.documentElement.lang = lang; document.documentElement.toggleAttribute('data-still', !motion);
  $('title').textContent = app ? `${app} ${t.askTitle}` : t.askManual;
  $('l-name').textContent = t.askName;
  $('l-source').textContent = t.askSource;
  $('yes').firstChild.textContent = t.recordNow;
  $('no').firstChild.textContent = t.notNow;
  $('name').value = name;
  $('source').replaceChildren(...sources.map(option));
  api.resize(document.querySelector('form').offsetHeight);
});
api.on('ask:name', name => { if (!edited) $('name').value = name; }); // the calendar answers a moment later
$('name').oninput = () => { edited = true; };
document.querySelector('form').onsubmit = e => { e.preventDefault(); answer(true); };
$('no').onclick = () => answer(false);
document.onkeydown = e => { if (e.key === 'Escape') answer(false); };
