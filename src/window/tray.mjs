// The menu at the notification area. The window exists only while it is used; the main process decides where it stands and when it goes.
import { along } from '../shared/along.mjs';
import { THEMED, mark } from '../shared/brand/logo.mjs';
import { jobText, strings } from '../shared/strings.mjs';
import { short } from '../shared/words.mjs';
import { $, put as write } from './dom.mjs';

const { api } = window, root = document.documentElement; let state = null, ticking = null;
$('mark').innerHTML = mark(THEMED);
const sides = $('mark').querySelectorAll('.sides rect');
const put = (id, text) => write($(id), text);
const bar = () => {
  const { job, phase, lang } = state, t = strings(lang);
  put('job-text', phase === 'recording' && job.step !== 'queued' ? t.pausedNote : jobText(job, t));
  $('job-bar').value = along(job);
};
const time = () => put('clock', short(state.since ? (Date.now() - state.since) / 1000 : 0));

api.on('menu', s => {
  const opens = s.open && !state?.open;
  state = s;
  const t = strings(s.lang), { phase, job, last } = s, running = phase === 'recording' || phase === 'saving';
  root.lang = s.lang; root.toggleAttribute('data-still', !s.motion); document.body.dataset.phase = phase;
  put('title', { waiting: t.waiting, live: `${s.app} ${t.live}`, recording: t.recording, saving: t.saving }[phase]);
  put('sub', running ? s.name : phase === 'live' ? t.notRecorded : '');
  $('running').hidden = !running;
  $('record').hidden = running;
  put('record-text', phase === 'live' ? t.recordThis : t.recordNow);
  put('stop', t.stop);
  $('stop').disabled = phase === 'saving';
  $('mic').setAttribute('aria-checked', s.mic); $('mic').disabled = phase === 'saving'; put('mic-text', t.mic); $('mic').title = s.mic ? t.micOn : t.micOff;
  $('job').hidden = !job;
  if (job) { put('job-name', job.name); bar(); }
  $('last').hidden = !last || last.id === job?.id;
  if (last) { put('last-name', last.name); put('last-text', t.lastOne); }
  put('folder-text', t.folderShort); put('open-text', t.openApp); put('settings-text', t.settings); put('quit-text', t.quit);
  clearInterval(ticking);
  if (s.open && (running || job)) { const move = () => { if (running) time(); if (job) bar(); }; move(); ticking = setInterval(move, 250); }
  if (!running) level(0);
  if (opens) {
    document.activeElement?.blur();
    document.body.classList.remove('gone');
    $('menu').style.animation = 'none';
    void $('menu').offsetWidth;
    $('menu').style.animation = '';
  }
  document.body.classList.toggle('gone', !s.open);
  if (s.open) api.menuHeight(Math.ceil($('menu').getBoundingClientRect().height));
});

function level(v) {
  $('level').style.transform = `scaleX(${v.toFixed(2)})`;
  sides.forEach((r, i) => { r.style.transform = v ? `scaleY(${(0.6 + v * 1.5 * (i ? 0.8 : 1)).toFixed(2)})` : ''; });
}
api.on('level', level);

for (const id of ['record', 'stop', 'mic', 'folder', 'open', 'settings', 'quit']) $(id).onclick = () => api.menu({ act: id });
$('last').onclick = () => api.menu({ act: 'show', id: state.last.id }); $('job').onclick = () => api.menu({ act: 'show', id: state.job.id });
const entries = () => [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled);
document.onkeydown = e => {
  if (e.key === 'Escape') return api.menu({ act: 'close' });
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  const all = entries(), at = all.indexOf(document.activeElement);
  all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length].focus();
  e.preventDefault();
};
