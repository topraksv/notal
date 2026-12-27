import { THEMED, mark } from '../shared/brand/logo.mjs';
import { strings } from '../shared/strings.mjs';
import { choices } from './choices.mjs';
import { $, wear } from './dom.mjs';

const { api } = window;
let edited = false;
$('mark').innerHTML = mark({ ...THEMED, small: true });
const answer = record => api.answer({ record, edited, name: $('name').value, source: $('source').value ?? '' });

api.on('ask', ({ app, name, sources, ...looks }) => {
  const t = strings(looks.lang);
  wear(looks);
  $('title').textContent = app ? `${app} ${t.askTitle}` : t.askManual;
  $('l-name').textContent = t.askName;
  $('l-source').textContent = t.askSource;
  $('yes').firstChild.textContent = t.recordNow;
  $('no').firstChild.textContent = t.notNow;
  $('name').value = name;
  const pick = choices($('source'), sources.map(({ id }) => ({ value: id })), () => {}, { className: 'k-option', onEnter: () => answer(true) });
  pick.name(t.askSource, sources.map(s => s.name));
  pick.show(sources[0]?.id);
  api.resize(document.querySelector('form').offsetHeight);
});
api.on('ask:name', name => { if (!edited) $('name').value = name; }); // the calendar answers a moment later
$('name').oninput = () => { edited = true; };
document.querySelector('form').onsubmit = e => { e.preventDefault(); answer(true); };
$('no').onclick = () => answer(false);
document.onkeydown = e => { if (e.key === 'Escape') answer(false); };
