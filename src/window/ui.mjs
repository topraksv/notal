import { lockup, speak } from '../shared/brand/logo.mjs';
import { FPS, KEEP, QUALITIES, box, perHour } from '../shared/quality.mjs';
import { jobText as textOf, phaseText, strings } from '../shared/strings.mjs';
import { along, localeOf, short } from '../shared/words.mjs';
import { groundOnPage } from '../kit/ui/ground-dom.js';
import { openFrom } from '../kit/ui/reveal-dom.js';
import { TONGUES, TONGUE_NAMES, choices, swatch, words } from './choices.mjs';
import { $, icon, make, meter, put, share, wear } from './dom.mjs';
import { endToast, toast } from './floating.mjs';
import { glass } from './glass.mjs';
import { intro } from './intro.mjs';
import { page } from './page.mjs';
import { player } from './player.mjs';
import { Recorder, warmUp } from './recorder.mjs';

const { api } = window, root = document.documentElement;
const SWITCHES = ['systemAudio', 'mic', 'enlarge', 'autoStart', 'transcript', 'summary', 'claude', 'motion', 'flat'];
let full = null, state = null, recorder = null, open = null, playing = null, visible = true, t = strings('tr');

// ---- ground and logo ----

// Fewer frames while a model works or the window is not in front. Behind a meeting the ground stands still: drawing it takes most of a processor core, and
// the words need that.
const ground = groundOnPage($('backdrop'), true, () => {
  const busy = state?.recordings.some(r => r.job && r.job.step !== 'queued'),
    front = document.hasFocus(),
    meeting = ['recording', 'saving', 'live'].includes(state?.phase);
  return {
    calm: open === null ? 0 : 1, warm: state?.phase === 'recording' ? 1 : 0,
    fps: !visible || !state?.settings.motion || (meeting && !front) ? 0 : !front || busy || open !== null ? 15 : meeting ? 20 : 30,
  };
});
$('enlarge').parentElement.hidden = /Mac/.test(navigator.platform); // there no app may size the window of another
ground.hold(() => {
  const b = $('action').getBoundingClientRect();
  return b.width && !root.classList.contains('opening') ? [b.x + b.width / 2, b.y + b.height / 2, b.width / 2] : null;
});
const pace = () => ground.update(true);
$('brand').innerHTML = lockup();
const sides = $('brand').querySelectorAll('.sides path');
onfocus = onblur = pace;
// A still ground has to be told that the button moved.
const moves = new ResizeObserver(pace);
for (const e of $('home').children) moves.observe(e);
$('home').onscroll = $('home').ontransitionend = pace;
// A press is answered where it landed: a main button's by the ground, any other's by light on the button. Glass is lit by the pointer already.
addEventListener('pointerdown', ({ target, clientX: x, clientY: y }) => {
  const b = target.closest('.k-button:enabled');
  if (!b || !state?.settings.motion) return;
  const r = b.getBoundingClientRect();
  if (b.matches('.k-primary')) return ground.press(x, y, Math.min(r.width, r.height) / 2);
  if (b.closest('.glass')) return;
  const light = make('i', { className: 'k-light' });
  light.style.setProperty('--k-x', `${x - r.x}px`);
  light.style.setProperty('--k-y', `${y - r.y}px`);
  b.append(light);
  Promise.allSettled(light.getAnimations({ subtree: true }).map(a => a.finished)).then(() => light.remove());
});

// ---- scheme and palette ----

const prefersDark = matchMedia('(prefers-color-scheme: dark)');

// The new look opens as a circle from the control that asked for it.
let painted = null;
function paint(from) {
  const { theme, palette, motion } = state.settings, scheme = theme === 'auto' ? (prefersDark.matches ? 'dark' : 'light') : theme;
  if (painted === scheme + palette) return;
  painted = scheme + palette; // the attributes change a moment later, so they cannot tell
  const flip = () => { Object.assign(root.dataset, { scheme, palette }); labelTheme(); colours = null; pace(); };
  if (!root.dataset.scheme || !motion || !visible) return flip();
  openFrom(from ?? $('theme-switch'), flip);
}
function labelTheme() { const b = $('theme-switch'); b.title = root.dataset.scheme === 'dark' ? t.toLight : t.toDark; b.ariaLabel = b.title; }
prefersDark.onchange = () => { if (state) paint(); };
const setLook = key => (value, from) => { state.settings[key] = value; paint(from); api.set({ [key]: value }); };
$('theme-switch').onclick = e => setLook('theme')(root.dataset.scheme === 'dark' ? 'light' : 'dark', e.currentTarget);

// ---- list ----

const locale = () => localeOf(state.settings.lang);
const dayOf = d => {
  const a = new Date(d).setHours(0, 0, 0, 0), today = new Date().setHours(0, 0, 0, 0), n = Math.round((today - a) / 864e5);
  return n === 0 ? t.today : n === 1 ? t.yesterday : new Date(d).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
};
const timeOf = d => new Date(d).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const length = s => {
  if (!s) return '';
  const m = Math.round(s / 60), h = Math.floor(m / 60);
  return s < 60 ? `${s} ${t.seconds}` : [h && `${h} ${t.hours}`, m % 60 && `${m % 60} ${t.minutes}`].filter(Boolean).join(' ');
};
const inRecording = () => state.phase === 'recording', jobText = (j, brief) => textOf(j, t, { phase: state.phase, brief });

let listed = '', known = null; // what the list shows now; ids seen before
function item(r) {
  const running = r.job && r.job.step !== 'queued';
  const about = r.job ? jobText(r.job, true) : r.error || r.todo ? (r.error ? t.failed : t.stopped).replace(/\.$/, '')
    : [dayOf(r.start), timeOf(r.start), length(r.seconds)].filter(Boolean).join(' · ');
  return make('div', { className: known && !known.has(r.id) ? 'slot new' : 'slot', data: { id: r.id } }, make(
    'button', { className: 'item', data: { id: r.id }, onclick: () => select(r.id) },
    make('b', { textContent: r.name, title: r.name }), make('span', { className: r.job ? 'job' : r.error ? 'failed' : '', textContent: about }),
    running ? meter(along(r.job)) : null,
  ), make('button', { className: 'k-icon-button bin', title: t.bin, ariaLabel: t.bin, tabIndex: -1, onclick: e => press(e, r) }, icon('bin')));
}

// A deleted recording leaves the list at once and goes to the Recycle Bin when the note with the way back is gone.
// The next row's bin slides under the pointer: no click counts within half a second, nor one from a mouse that has not moved.
let still = false, last = 0;
$('list').onpointermove = () => { still = false; };
const press = ({ detail, pointerType, timeStamp }, r) => {
  const mouse = pointerType === 'mouse';
  if (detail > 1 || mouse && still || pointerType && timeStamp - last < 500) return;
  still ||= mouse;
  last = timeStamp;
  bin(r);
};
const going = new Set(); // { id, start }: the id is the folder's name, which a new title or a finished transcript changes
const items = () => [...$('list').querySelectorAll('.item')];
function bin(r) {
  const it = { id: r.id, start: r.start }, was = open === r.id, at = state.recordings.findIndex(x => x.id === r.id);
  if (playing === r.video) release(); // paused behind the start page too
  if (was) open = null;
  const rows = [...$('list').children], tops = new Map(rows.map(e => [e.dataset.id, e.getBoundingClientRect().y]));
  going.add(it);
  render(full);
  items().at(Math.min(at, state.recordings.length - 1))?.focus();
  leave(rows.find(e => e.dataset.id === it.id), tops);
  const back = () => {
    going.delete(it);
    if (was && open === null) open = it.id;
    render(full);
    if (document.activeElement === document.body) items().find(b => b.dataset.id === it.id)?.focus();
  };
  toast(t.binned.replace('{name}', () => r.name), [[t.undo, back]], async () => {
    const gone = await api.remove(it.id).catch(() => false);
    going.delete(it);
    if (!gone) { render(full); toast(t.binFailed, [], null, 'error'); }
  });
}
// The list is already drawn without the row: what is seen leaving is its old node laid over the others, and they slide from where they stood.
function leave(row, tops) {
  if (!row || !state.settings.motion) return;
  const list = $('list');
  for (const e of list.children) {
    const by = tops.get(e.dataset.id) - e.getBoundingClientRect().y;
    if (by) { e.style.setProperty('--by', `${by}px`); e.classList.add('slid'); }
  }
  row.style.top = `${tops.get(row.dataset.id) - list.getBoundingClientRect().y + list.scrollTop}px`;
  row.dataset.leaving = '';
  row.inert = true;
  list.append(row);
  Promise.allSettled(row.getAnimations().map(a => a.finished)).then(() => row.remove());
}
function renderList() {
  const key = JSON.stringify([
    state.recordings.map(r => [r.id, r.name, r.seconds, r.job?.step, r.job?.opening, r.error, r.todo]), inRecording(), state.settings.lang,
    new Date().toDateString(),
  ]);
  if (key !== listed) {
    listed = key;
    $('list').replaceChildren(...(state.recordings.length ? state.recordings.map(item) : [make('p', { className: 'foot', textContent: t.empty })]));
    known = new Set(state.recordings.map(r => r.id));
  }
  // one stop for Tab, the arrows go through the list
  const all = items(), stop = all.find(b => b === document.activeElement) ?? all.find(b => b.dataset.id === open) ?? all[0];
  for (const b of all) { b.setAttribute('aria-current', b.dataset.id === open); b.tabIndex = b === stop ? 0 : -1; }
}
$('list').onkeydown = e => {
  const line = e.target.closest('.slot');
  if (e.key === 'Delete' && e.target.matches('.item')) return e.repeat || line.querySelector('.bin').click();
  const to = { ArrowDown: line?.nextElementSibling, ArrowUp: line?.previousElementSibling }[e.key]?.querySelector(':not([inert]) > .item');
  if (!to) return;
  e.preventDefault();
  e.target.tabIndex = -1;
  to.tabIndex = 0;
  to.focus();
};

// Progress of the running job: a few texts change, nothing is rebuilt. News comes from the models now and then, the bar moves all the time.
api.on('progress', p => { const r = state?.recordings.find(x => x.id === p.id); if (r?.job) Object.assign(r.job, p); });
setInterval(() => {
  const r = document.hidden || !state ? null : state.recordings.find(x => x.job && x.job.step !== 'queued');
  if (!r || inRecording()) return;
  const b = [...$('list').children].find(x => x.dataset.id === r.id), bar = b?.querySelector('.k-progress');
  if (bar) { put(b.querySelector('.job'), jobText(r.job, true)); share(bar, along(r.job)); }
  if (open === r.id) texts.progress(r.job);
}, 250);

// ---- one recording ----

function select(id) {
  if (open === id) return;
  const list = $('list'), top = list.offsetTop;
  open = id;
  render(full);
  $('detail').scrollTop = 0;
  const pushed = list.offsetTop - top;
  if (pushed) { list.scrollTop += pushed; items().find(b => b.dataset.id === id)?.scrollIntoView({ block: 'nearest' }); }
}

const chosen = () => state.recordings.find(r => r.id === open);
const texts = page({
  t: () => t, jobText, settings: () => state.settings, row: () => chosen() ?? {}, busy: inRecording,
  close: d => close(d),
});
function renderDetail() {
  const r = chosen(), { job } = r, title = $('d-name');
  if (document.activeElement !== title && title.textContent !== r.name) title.textContent = r.name;
  title.title = job ? '' : t.renameHint;
  if (job) title.removeAttribute('contenteditable'); else if (!title.isContentEditable) title.contentEditable = 'plaintext-only';
  $('d-meta').textContent = [
    new Date(r.start).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }), timeOf(r.start), length(r.seconds),
    r.app && { zoom: 'Zoom', teams: 'Teams' }[r.app], !r.video && t.noVideo, r.video && r.videoEnd !== null && t.videoEnded.replace('{t}', short(r.videoEnd)),
  ].filter(Boolean).join(' · ');
  $('stage').hidden = !r.video;
  if (playing !== r.video) { if (r.video) $('video').src = playing = r.video; else release(); }
  texts.show(r);
}

// Windows does not rename a folder with an open file in it.
function release() { playing = null; $('video').removeAttribute('src'); $('video').load(); }
api.on('release', id => { if (open === id && $('video').paused) release(); });
const label = e => { e.title = e.ariaLabel = t[e.dataset.label]; };
player((button, text) => { button.dataset.label = text; label(button); });
$('d-show').onclick = () => api.show(open);
let edge = null;
const sizes = new ResizeObserver(() => { edge = null; });
sizes.observe($('stage'));
sizes.observe($('detail'));
$('detail').onscroll = e => $('detail').classList.toggle('scrolled', e.target.scrollTop > (edge ??= document.querySelector('.text').offsetTop + 10));
$('d-name').onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Escape') { e.target.textContent = chosen()?.name ?? ''; e.target.blur(); }
};
$('d-name').onblur = e => {
  const r = chosen(), name = e.target.textContent.replace(/\s+/g, ' ').trim();
  getSelection().removeAllRanges();
  if (!r || !name || name === r.name) { e.target.textContent = r?.name ?? ''; return; }
  release();
  setTimeout(() => api.rename({ id: r.id, name }), 150);
};

// ---- everything ----

function render(s) {
  const before = state, has = id => state.recordings.some(r => r.id === id);
  // what is shown leaves out what is being deleted, under a new name too
  for (const g of going) if (!s.recordings.some(r => r.id === g.id))
    g.id = s.recordings.find(r => r.start === g.start && !full.recordings.some(x => x.id === r.id))?.id ?? g.id;
  full = s;
  const hidden = new Set([...going].map(g => g.id));
  state = { ...s, recordings: s.recordings.filter(r => !hidden.has(r.id)) };
  t = strings(s.settings.lang);
  const { phase, settings } = s;
  // show the running recording; what was being typed is saved first
  if (phase === 'recording' && before?.phase !== 'recording') { document.activeElement?.blur(); open = null; }
  if (open && !has(open)) open = null;
  if (open === null) texts.reset();
  if (s.last && s.last !== before?.last && open === null && has(s.last)) open = s.last; // just finished, or renamed
  wear({ ...settings, palette: root.dataset.palette }); // paint() changes the palette, with the scheme and in the same circle
  $('app').dataset.phase = phase;
  paint();
  labelTheme();
  for (const e of document.querySelectorAll('[data-t]')) put(e, t[e.dataset.t]);
  for (const e of document.querySelectorAll('[data-label]')) label(e);
  const rec = phase === 'recording',
    title = phaseText(s, t),
    hint = { waiting: t.waitingHint, live: t.liveHint }[phase] ?? s.name;
  put($('now-title'), title);
  put($('now-sub'), open !== null && s.notice ? s.notice : rec ? s.name : '');
  $('now-sub').title = $('now-sub').textContent;
  $('now').setAttribute('aria-current', open === null);
  put($('headline'), title);
  put($('hint'), hint);
  $('small').hidden = !(rec && s.small);
  $('next-note').hidden = !rec;
  const action = $('action'), text = rec || phase === 'saving' ? t.stop : t.recordNow;
  action.disabled = phase === 'saving';
  action.ariaLabel = text;
  put($('action-text'), text);
  if (!rec) spokenView([]);
  laterView();
  $('headset').hidden = !(rec && s.echo);
  put($('auto-note'), s.startBlocked ? t.startBlocked : t.autoStartNote);
  $('auto-note').classList.toggle('bad', Boolean(s.startBlocked));
  $('notice').hidden = !s.notice;
  put($('notice').lastElementChild, s.notice ?? '');
  put($('folder'), settings.folder);
  put($('known'), s.known.length ? s.known.join(', ') : t.voicesNone);
  $('forget').parentElement.hidden = !s.known.length;
  if (!holding) put($('forget-hint'), t.forgetHold);
  for (const id of SWITCHES) $(id).checked = settings[id];
  choiceView(settings, s.display);
  waysView(s);
  $('home').hidden = open !== null;
  $('detail').hidden = open === null;
  if (open === null) $('video').pause();
  renderList();
  if (open !== null) renderDetail();
  pace();
  if (!before) begin(s);
  if (!rec || !settings.motion) speak(sides);
}

// The transcript is made after the meeting; what stands on the screen until then is a draft.
function laterView() {
  $('later').hidden = !(state?.phase === 'recording' && state.later);
  put($('later'), $('spoken').hidden ? t.later : t.laterDraft);
}

// What was just said. The words that may still change are paler.
let reading = false; // scrolled back: new words do not pull the text away
$('spoken').onscroll = ({ target: b }) => { reading = b.scrollHeight - b.scrollTop - b.clientHeight > 30; };
new ResizeObserver(() => { if (!reading) $('spoken').scrollTop = $('spoken').scrollHeight; }).observe($('spoken')); // a warning makes the box smaller
function spokenView(lines) {
  const box = $('spoken');
  if (!lines.length) reading = false;
  box.hidden = state?.phase !== 'recording' || !lines.length;
  while (box.children.length > lines.length) box.lastChild.remove();
  while (box.children.length < lines.length) box.append(make('p', {}, make('b'), make('span'), make('i')));
  for (const [i, { c, text, draft }] of lines.entries()) for (const [k, s] of [c ? t.others : t.me, text, draft].entries()) put(box.children[i].children[k], s);
  if (!reading) box.scrollTop = box.scrollHeight;
  laterView();
}
api.on('spoken', spokenView);

// The logo is drawn when the app starts, but never keeps anyone from a meeting that is already running.
let shownOnce;
const onScreen = new Promise(done => { shownOnce = done; });
async function begin({ opening, shown, settings, phase }) {
  if (shown) shownOnce();
  setTimeout(() => { if (!recorder) warmUp(); }, opening ? 5000 : 1000);
  if (!opening || !settings.motion || phase !== 'waiting') return root.classList.remove('opening');
  $('brand').style.visibility = 'hidden';
  await Promise.race([onScreen, new Promise(done => setTimeout(done, 1500))]);
  try { await intro($('brand')); } finally { root.classList.remove('opening'); $('brand').style.visibility = ''; }
}

// Every choice shows all it offers. The first page hides its quality while it records, so the settings have it too.
const save = key => value => api.set({ [key]: value }),
  sizes4 = Object.keys(QUALITIES),
  row = values => values.map(value => ({ value }));
const picks = {
  choice: choices($('choice'), row(sizes4), save('quality')), quality: choices($('quality'), row(sizes4), save('quality')),
  fps: choices($('fps'), row(FPS), save('fps')), keepVideo: choices($('keepVideo'), row(KEEP), save('keepVideo')),
  speech: choices($('speech'), TONGUES, save('speech')), lang: choices($('lang'), TONGUES, save('lang')),
  theme: choices(
    $('theme'), [['auto', 'light', 'dark'], ['light', 'light'], ['dark', 'dark']]
      .map(([value, ...shown]) => ({ value, art: () => shown.map(scheme => swatch({ scheme })) })), setLook('theme'), { className: 'k-tile' },
  ),
  palette: choices(
    $('palette'), ['sage', 'clay', 'ocean'].map(value => ({ value, art: () => [swatch({ palette: value })] })), setLook('palette'), { className: 'k-tile' },
  ),
};
const terms = words($('terms'), save('terms'));
function choiceView(settings, display) {
  const quality = [t.quality, sizes4.map(id => QUALITIES[id].name)], names = {
    choice: quality, quality, fps: [t.fps, FPS.map(String)],
    keepVideo: [t.keepVideo, KEEP.map(n => (n ? `${n} ${t.days}` : t.forever))], speech: [t.speech, TONGUE_NAMES], lang: [t.lang, TONGUE_NAMES],
    theme: [t.theme, [t.themeAuto, t.themeLight, t.themeDark]], palette: [t.palette, [t.paletteSage, t.paletteClay, t.paletteOcean]],
  };
  for (const [id, pick] of Object.entries(picks)) { pick.name(...names[id]); pick.show(settings[id === 'choice' ? 'quality' : id]); }
  if (!$('terms').contains(document.activeElement)) terms.show(settings.terms, { label: t.terms, hint: t.termsHint, del: t.removeWord });
  const wanted = QUALITIES[settings.quality], real = box(settings.quality, display);
  const each = t.perHour.replace('{n}', perHour(settings).toLocaleString(locale(), { maximumFractionDigits: 1 }));
  const size = real.height < wanted.height
    ? t.qualityLimit.replace('{screen}', `${display.width} × ${display.height}`).replace('{name}', wanted.name)
    : `${real.width} × ${real.height}, ${settings.fps} ${t.frames}, ${each}`;
  for (const id of ['choice-note', 'quality-note']) put($(id), size);
}

// Who writes the summary: this computer, the user's own Claude, or both.
function waysView({ settings, linked, outdated }) {
  $('speech').parentElement.inert = document.querySelector('.ways').inert = !settings.transcript;
  $('claude-fact').textContent = linked ? t.claudeLinked : outdated ? t.claudeOld : t.claudeUnlinked;
  $('claude-fact').classList.toggle('good', linked);
  $('claude-open').hidden = linked;
  texts.linked(linked, outdated);
  const { transcript, summary, claude } = settings;
  put($('ways-note'), !transcript ? t.waysOff : summary && claude ? t.waysBoth : summary ? t.waysHere : claude ? t.waysClaude : t.waysNone);
}

// ---- settings ----

$('now').onclick = () => select(null);
for (const id of SWITCHES) $(id).onchange = e => api.set({ [id]: e.target.checked });
$('pick').onclick = () => { endToast(); api.pickFolder(); }; // a delete still waiting belongs to the folder of now
$('open').onclick = api.openFolder;
// Held until it is full, because a forgotten voice does not come back. Who cannot hold it, with a key or a screen reader, is asked once more.
const forget = $('forget'), kit = name => parseFloat(getComputedStyle(root).getPropertyValue(name));
let holding = 0, pressed = 0, sure = 0;
const letGo = () => { clearTimeout(holding); holding = 0; delete forget.dataset.held; put($('forget-hint'), t.forgetHold); };
forget.onpointerdown = e => {
  if (e.button || holding) return;
  pressed = e.timeStamp;
  forget.dataset.held = '';
  const steps = kit('--hold-button-countdown'), fill = left => {
    if (!left) { letGo(); return forget.checkVisibility() && api.forgetVoices(); } // Escape may have closed the settings under the finger
    if (root.hasAttribute('data-still')) put($('forget-hint'), t.forgetCount.replace('{n}', left));
    holding = setTimeout(fill, kit('--motion-hold-to-delete') / steps, left - 1);
  };
  fill(steps);
};
forget.onpointerup = forget.onpointerleave = forget.onpointercancel = letGo;
const unsure = () => { clearTimeout(sure); sure = 0; putKey('forget'); };
const putKey = key => { const e = forget.lastElementChild; e.dataset.t = key; put(e, t[key]); };
forget.onkeydown = e => { if (e.repeat) e.preventDefault(); }; // a key kept down would answer its own question
forget.onclick = e => {
  if (e.pointerType && (e.detail > 1 || e.timeStamp - pressed > 16)) return; // quicker than a hand: a screen reader is
  if (sure) { unsure(); return api.forgetVoices(); }
  putKey('forgetSure');
  sure = setTimeout(unsure, 4000);
};
const sheet = $('settings');
const close = d => {
  if (!d.open || d.classList.contains('closing')) return;
  d.classList.add('closing');
  setTimeout(() => { d.close(); d.classList.remove('closing'); }, 150);
};
const openSheet = () => { if (!sheet.open) sheet.showModal(); api.claudeLook(); };
$('settings-open').onclick = openSheet;
$('claude-open').onclick = () => texts.connect();
$('claude').addEventListener('change', e => { if (e.target.checked && !state.linked) texts.connect(); });
$('settings-close').onclick = () => close(sheet);
for (const d of [sheet, $('redo-ask'), $('claude-ask')]) {
  d.onclick = e => { if (e.target === d) close(d); };
  d.oncancel = e => { e.preventDefault(); close(d); };
}
$('action').onclick = () => (state.phase === 'recording' ? api.stop() : api.ask());
const setMic = on => { if (!recorder) return; $('mic-live').checked = on; recorder.setMic(on); api.mic(on); };
$('mic-live').onchange = e => setMic(e.target.checked);

// Asked for in the menu at the notification area.
let listening = false;
api.on('listen', v => { listening = v; });
api.on('go', ({ settings, id, mic }) => {
  if (mic !== undefined) return setMic(mic);
  if (settings) return openSheet();
  if (state?.recordings.some(r => r.id === id)) { close(sheet); select(id); }
});

// ---- adding a file ----

let adding = false;
const mayAdd = () => state && !['recording', 'saving'].includes(state.phase);
const note = text => { $('adding').hidden = !text; put($('adding'), text); };
async function add(file) {
  if (!file || !state) return;
  if (!mayAdd() || adding) return toast(adding ? t.addBusy : t.addLater, [], null, 'warning');
  adding = true;
  $('add').disabled = true;
  const worker = new Worker('import-worker.mjs', { type: 'module' }), reading = t.adding.replace('{name}', file.name);
  let opened = null;
  note(reading);
  const take = async ({ seconds, sound, progress }) => {
    if (seconds) return opened = api.addBegin(file, seconds);
    await opened;
    await api.addSound(sound);
    note(`${reading}, ${t.percent.replace('{n}', Math.round(progress * 100))}`);
    worker.postMessage({});
  };
  try {
    await new Promise((done, bad) => {
      worker.onerror = e => bad(new Error(e.message));
      worker.onmessage = ({ data }) => { if (data.error) bad(new Error(data.error)); else if (data.done) done(); else take(data).catch(bad); };
      worker.postMessage({ file });
    });
    await api.addEnd(false);
  } catch (e) {
    if (opened) await api.addEnd(true).catch(() => {});
    toast(e.message === 'sound' ? t.addNoSound : t.addFailed, [], null, 'error');
  }
  note('');
  worker.terminate();
  adding = false;
  $('add').disabled = false;
}
$('add').onclick = () => $('file').click();
$('file').onchange = e => { add(e.target.files[0]); e.target.value = ''; };
let over = 0;
const drops = e => [...e.dataTransfer.items].some(i => i.kind === 'file'), drag = on => document.body.classList.toggle('dropping', on);
ondragenter = e => { if (drops(e)) { over++; if (mayAdd()) drag(true); } };
ondragleave = () => { over = Math.max(0, over - 1); if (!over) drag(false); };
ondragover = e => e.preventDefault();
ondrop = e => { e.preventDefault(); over = 0; drag(false); add(e.dataTransfer.files[0]); };

// ---- the running recording: clock and waveform, in the accent colour when I speak ----

const BEAT = 66; // one bar every so many milliseconds; between two bars the row glides on
let colours = null, bars = [], born = 0, drawn = 0, gliding = false, silentSince = 0, warned = false, told = false;
const showsWave = () => visible && open === null && recorder?.ready;
function drawWave(now) {
  const c = $('wave'), scale = devicePixelRatio, w = Math.round(c.clientWidth * scale), h = Math.round(c.clientHeight * scale);
  if (!w || !h) return;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  if (!colours) { const s = getComputedStyle(c); colours = { me: s.outlineColor, others: s.color }; }
  const x = c.getContext('2d'), step = 5 * scale, wide = 3 * scale, gone = state.settings.motion ? Math.max(0, (now - born) / BEAT) : 1;
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[bars.length - 1 - i], tall = Math.max(wide, b.loud * h * 0.92), at = w - (i + gone - 1) * step - wide;
    x.globalAlpha = Math.max(0, Math.min(1, at / (w * 0.18))) * (b.loud ? 1 : 0.35);
    if (at <= 0) break;
    x.fillStyle = b.me ? colours.me : colours.others;
    x.beginPath();
    x.roundRect(at, (h - tall) / 2, wide, tall, wide / 2);
    x.fill();
  }
}
// Thirty times a second, half as often behind the meeting.
function glide(now) {
  if (!showsWave()) { gliding = false; return; }
  requestAnimationFrame(glide);
  if (now - drawn < (document.hasFocus() ? 30 : 62)) return;
  drawn = now;
  drawWave(now);
}
setInterval(() => {
  if (!recorder?.ready) return;
  const l = recorder.levels(), now = Date.now(), at = performance.now();
  if (l.system > 0 || !recorder.inputs.system.on) silentSince = now;
  if (now - silentSince > 90000 && !warned) { warned = true; api.warn('silent'); }
  const loud = v => Math.max(0, (v - 0.22) / 0.7) ** 1.25, voice = Math.min(1, Math.max(loud(l.system), loud(l.mic)));
  let due = Math.floor((at - born) / BEAT);
  if (due > 200) { due = 1; born = at - BEAT; }
  born += due * BEAT;
  for (; due > 0; due--) bars.push({ loud: voice, me: l.mic > l.system });
  if (bars.length > 600) bars = bars.slice(-400);
  // the logo speaks along
  if (visible && state.settings.motion) speak(sides, voice);
  if (listening && (told = !told)) api.level(voice);
  if (!showsWave()) return;
  if (!gliding) { gliding = true; requestAnimationFrame(glide); }
  $('silent').hidden = now - silentSince < 30000;
  put($('clock'), short(state.since ? Math.floor((now - state.since) / 1000) : 0));
}, 50);

// ---- recording ----

api.on('visible', v => { visible = v; if (v) shownOnce(); else endToast(); pace(); });
api.on('state', render);
api.on('rec:start', async options => {
  const onWarning = kind => { if (kind === 'mic') setMic(false); api.warn(kind); };
  const r = recorder = new Recorder({
    onChunk: api.chunk, onSound: api.sound, onWarning, needSource: api.source, onStrain: api.strain, onBlind: api.pictureEnded,
  });
  try {
    silentSince = Date.now();
    warned = false;
    bars = Array(400).fill({ loud: 0 });
    born = performance.now();
    $('silent').hidden = true;
    $('clock').textContent = '00:00';
    $('mic-live').checked = options.mic;
    await r.start(options);
    r.ready = true;
    api.started(r.headset());
    await r.done; // rejects when the encoder fails
  } catch (e) { r.stop().catch(() => {}); if (recorder === r) recorder = null; api.finished({ error: e.message }); }
});
api.on('rec:switch', () => recorder?.openPicture());
api.on('rec:blind', () => recorder?.noPicture());
api.on('rec:stop', async () => {
  const r = recorder;
  if (!r) return;
  recorder = null;
  try { api.finished(await r.stop() ?? {}); } catch (e) { api.finished({ error: e.message }); }
});

// ---- the sound of a recording, small for keeping and large for the model ----

let atSound = null;
api.on('sound', ({ id, kind, size }) => {
  atSound?.terminate();
  const worker = atSound = new Worker('sound-worker.mjs', { type: 'module' });
  let told = 0;
  const end = error => { worker.terminate(); api.soundDone({ id, error }); };
  worker.onerror = e => end(e.message || 'sound');
  worker.onmessage = async ({ data }) => {
    if (data.done) return end(null);
    if (data.fail) return end(data.fail);
    if ('progress' in data) { if (Date.now() - told > 500) { told = Date.now(); api.soundProgress({ id, at: data.progress }); } return; }
    try {
      worker.postMessage({ id: data.id, value: data.read ? await api.readSound({ id, range: data.read }) : await api.writeSound({ id, piece: data.write }) });
    } catch (e) { worker.postMessage({ id: data.id, error: e.message }); }
  };
  worker.postMessage({ kind, size });
});
navigator.getBattery?.().then(b => {
  const tell = () => api.battery({ level: b.level, charging: b.charging });
  b.onlevelchange = b.onchargingchange = tell;
  tell();
});
glass();
api.ready();
