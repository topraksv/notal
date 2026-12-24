// The texts of one recording: transcript, summary and chat, and the user's corrections to them. Only what changed is drawn again, so that a long meeting
// stays light and nobody loses their place.
import { along } from '../shared/along.mjs';
import { KINDS, clock, short, spelling } from '../shared/words.mjs';
import { choices, flag, words as chips } from './choices.mjs';
import { $, icon, make, put } from './dom.mjs';
import { closeMenu, face, hideToast, pick, place, toast, write } from './floating.mjs';


// items: [{ key, data, build, update }]. A node stays as long as its data stays; update(node, data) changes it where it is, or says false when it cannot.
function patch(parent, items) {
  const old = parent.kept ?? new Map(), kept = new Map(), keys = new Set(items.map(i => i.key));
  for (const [k, { node }] of old) if (!keys.has(k)) node.remove();
  items.forEach(({ key, data, build, update }, i) => {
    const sign = JSON.stringify(data), was = old.get(key);
    let node = was?.node;
    if (was?.sign !== sign && !(was && update?.(node, data))) { node = build(data); if (was) was.node.replaceWith(node); }
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
    kept.set(key, { sign, node });
  });
  parent.kept = kept;
}

// app: { t(), locale(), row(): the recording as the list knows it, settings(), jobText(job), busy(): a meeting is being recorded }
export function page(app) {
  const { api } = window, sheet = $('sheet'); let id = null, tab = 'summary', data = null, key = '', drawn = '', hovered = null, writing = false;
  const t = () => app.t(), words = { decision: ['decisions', 'addDecision'], task: ['tasks', 'addTask'], open: ['opens', 'addOpen'] };
  const jump = s => { const v = $('video'); if (!v.getAttribute('src')) return toLine(s); v.currentTime = s; v.play().catch(() => {}); };
  // the video is gone: what was said there is still to be read
  const toLine = s => {
    show('transcript');
    const line = [...sheet.querySelectorAll('.line')].findLast(l => l.line?.start <= s + 0.1);
    if (line) { line.scrollIntoView({ block: 'center' }); focusLine(line); }
  };
  const editable = () => { const { job } = app.row(); return !job || ['summary', 'keep'].includes(job.step); };
  const people = () => data.people.map(p => ({ ...p, me: p.who === 'me' }));

  // ---- changes ----

  const take = next => { if (next) { data = next; draw(); } return next; };
  const undo = async () => { hideToast(); const mine = id, next = await api.undo(mine); if (mine === id) take(next); };
  const back = () => [t().undo, undo];
  async function change(what, said, more = []) {
    const mine = id, next = await api.change({ id: mine, ...what });
    if (mine !== id) return null;
    if (!next) { draw(); return null; }
    take(next); toast(typeof said === 'function' ? said(next) : said, [...more, back()]);
    return next;
  }
  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), text);

  async function sayWho(anchor, line, part = null) {
    const chosen = await pick(anchor, {
      title: part ? `${t().whoSaid} ${t().onlySentence}` : t().whoSaid, hint: t().newPerson, addAs: t().addPerson, people: people(), known: data.known,
    });
    if (!chosen || chosen.who === line.who) return;
    const who = chosen.who ?? `new${Date.now().toString(36)}`;
    change({ edit: {
      op: 'who', c: line.c, start: (part ?? line).start, end: (part ?? line).end, was: line.who, who, ...(chosen.who ? {} : { name: chosen.name }),
    } }, t().changed);
  }
  // A name for a voice; the name of someone who is in the meeting already means the two are one person.
  async function whoIs(chip, person) {
    const number = /\d+$/.test(person.name) || person.name === t().others,
      chosen = await pick(chip, {
        title: t().whoIs, hint: t().newPerson, addAs: t().addPerson, people: people().filter(p => p.who !== person.who), known: data.known,
        start: number ? '' : person.name,
      });
    if (!chosen || chosen.name === person.name) return;
    if (chosen.who) change({ edit: { op: 'same', who: person.who, as: chosen.who } }, fill(t().merged, { a: person.name, b: chosen.name }));
    else change({ edit: { op: 'name', who: person.who, name: chosen.name } }, fill(t().renamed, { b: chosen.name }));
  }

  function editSentence(span, at = null) {
    if (!span || !editable()) return;
    const box = span.closest('.line'), line = box.line, i = +span.dataset.i, part = line.parts[i];
    $('pencil').hidden = true;
    writing = true;
    write(span, {
      at, empty: true, next: up => {
        const all = [...sheet.querySelectorAll('.s')],
          to = all.indexOf(span) + (up ? -1 : 1),
          { at: when } = all[to]?.closest('.line')?.dataset ?? {},
          k = all[to]?.dataset.i;
        return () => setTimeout(() => editSentence([...sheet.querySelectorAll('.line')].find(l => l.dataset.at === when)
          ?.querySelector(`[data-i="${k}"]`)), 120);
      },
      save: async text => {
        writing = false;
        if (text === null) return;
        const fix = text && spelling(part.text, text),
          next = await change({ edit: {
            op: 'text', c: line.c, start: part.start, end: part.end, was: line.who, old: part.text, text,
          } }, text ? t().changed : t().removed);
        if (next && fix)
          toast(fill(t().alwaysAsk, { word: fix.to }), [
            [t().always, () => change({ spell: fix }, n => (n.places ? fill(t().alwaysDone, { n: n.places }) : t().alwaysNext))], back(),
          ]);
      },
    });
  }

  // ---- transcript ----

  const lineNode = l => {
    const box = make('div', { className: 'line', tabIndex: -1, data: { at: l.start } }, make('time', { textContent: short(l.start) }), make('div', {}, make('button', {
      className: l.who === 'me' ? 'who me' : 'who', tabIndex: -1, textContent: l.name, title: t().whoSaid,
    }), make('p', {}, ...l.parts.flatMap((p, i) => [i ? ' ' : null, make('span', { className: 's', textContent: p.text, data: { i } })]))));
    box.line = l;
    return box;
  };
  // A new name for a speaker touches half of a long meeting: the lines keep their place and only the words change.
  const lineAgain = (box, l) => {
    const who = box.querySelector('.who'), all = box.querySelectorAll('.s');
    if (all.length !== l.parts.length) return false;
    put(who, l.name);
    who.className = l.who === 'me' ? 'who me' : 'who';
    l.parts.forEach((p, i) => { if (!all[i].isContentEditable) put(all[i], p.text); }); box.line = l;
    return true;
  };
  const chatNode = m => make(
    'div', { className: 'line chat' }, make('time', { textContent: m.time }),
    make('div', {}, make('b', { className: 'who', textContent: m.who }), make('p', { textContent: m.text })),
  );

  // ---- summary ----

  const dayText = due => new Date(`${due}T12:00`).toLocaleDateString(app.locale(), { day: 'numeric', month: 'long' });
  const itemNode = i => {
    const task = i.kind === 'task', li = make('li', { tabIndex: -1, className: task ? 'task' : '' });
    li.item = i;
    const owner = () => setOwner(li);
    const date = make('input', { type: 'date', value: i.due ?? '', tabIndex: -1, ariaHidden: 'true' }), when = i.due ? dayText(i.due) : i.said;
    date.onchange = () => change({ notes: { id: i.id, due: date.value || null } }, t().changed);
    li.append(task ? make('button', {
      className: 'by', title: t().owner, ariaLabel: `${t().owner} ${i.name ?? t().nobody}`, onclick: owner,
    }, face(i.name, i.who === 'me')) : make('span', { className: 'dot' }),
    make('div', {}, make('p', {
      className: 'say', tabIndex: 0, textContent: i.text, title: editable() ? t().overviewHint : '',
    }), task ? make('small', {}, make('button', {
      className: i.name ? 'owner' : 'owner none', textContent: i.name ?? t().nobody, onclick: owner,
    }), make('span', { className: 'when' }, make('button', { className: when ? 'due' : 'due none', textContent: when || t().addDate, onclick: () => {
      if (editable()) date.showPicker();
    } }), date)) : null),
    i.at === null ? '' : make('button', { className: 'at', title: t().play, textContent: short(i.at), onclick: () => jump(i.at) }), make('button', {
      className: 'icon del', title: t().remove, ariaLabel: t().remove, onclick: () => drop(i),
    }, icon('cross')));
    return li;
  };
  const drop = i => { if (editable()) change({ notes: { id: i.id, deleted: true } }, t().removed); };
  async function setOwner(li) {
    if (!editable()) return;
    const chosen = await pick(li.querySelector('.by'), {
      title: t().owner, hint: t().newPerson, addAs: t().addPerson, people: people(), known: data.known, nobody: t().nobody,
    });
    if (!chosen) return;
    change({ notes: { id: li.item.id, who: chosen.who ?? null, name: chosen.who || chosen.nobody ? null : chosen.name } }, t().changed);
  }
  const editSay = (p, at) => {
    const li = p.closest('li');
    if (!editable()) return;
    writing = true;
    write(p, { at, save: text => { writing = false; if (text !== null) change({ notes: li ? { id: li.item.id, text } : { overview: text } }, t().changed); } });
  };
  function addItem(kind, ul) {
    if (!editable()) return;
    const p = make('p', { className: 'say' }), li = make('li', {}, make('span', { className: 'dot' }), make('div', {}, p));
    ul.append(li);
    writing = true;
    li.scrollIntoView({ block: 'nearest' });
    write(p, { save: text => { writing = false; li.remove(); if (text) change({ notes: { add: kind, text } }, t().changed); } });
  }
  function summaryItems(n) {
    const out = [];
    if (n.stale)
      out.push({
        key: 'stale', data: t().stale,
        build: () => make('div', { className: 'strip' }, make(
          'div', {}, make('b', { textContent: t().stale }), make('small', { textContent: t().refreshNote }),
        ), make('button', {
          className: 'button', textContent: t().refresh, onclick: () => (n.by === 'claude' ? askClaude() : api.again({ id, steps: 'summary' })),
        })),
      });
    out.push({
      key: 'overview', data: n.overview,
      build: () => make('p', { className: 'say over', tabIndex: 0, textContent: n.overview, title: t().overviewHint, data: { empty: t().overviewEmpty } }),
    });
    out.push({
      key: 'check', data: [n.by, t().check],
      build: () => make('div', { className: 'foot check' }, make(
        'span', { textContent: `${n.by === 'claude' ? t().byClaude : t().byHere} ${t().check}` },
      ), make('button', {
        className: 'button', textContent: n.by === 'claude' ? t().againClaude : t().withClaude, onclick: askClaude,
      })),
    });
    for (const kind of KINDS)
      out.push({
        key: `h-${kind}`, data: t()[words[kind][0]], build: textContent => make('h3', { textContent }),
      }, {
        key: `l-${kind}`, data: kind, build: () => make('ul', { className: 'cards', data: { kind } }),
      }, {
        key: `a-${kind}`, data: t()[words[kind][1]],
        build: text => make('button', { className: 'add', onclick: () => addItem(kind, sheet.querySelector(`[data-kind=${kind}]`)) }, icon('plus'), text),
      });
    if (n.topics?.length)
      out.push({
        key: 'h-topics', data: t().topics, build: textContent => make('h3', { textContent }),
      }, {
        key: 'l-topics', data: n.topics,
        build: list => make('ul', { className: 'cards topics' }, ...list.map(x => make('li', {}, make('button', {
          className: 'at', title: t().play, textContent: short(x.at), onclick: () => jump(x.at),
        }), make('p', { textContent: x.text })))),
      });
    return out;
  }

  // ---- drawing ----

  function draw() {
    const row = app.row(), { job } = row, texts = data, { settings } = app;
    if (tab === 'chat' && !texts.chat.length) tab = 'transcript';
    const lines = texts.lines, view = [id, tab, settings().lang].join('|'), fresh = view !== drawn;
    const ready = { summary: texts.notes, transcript: lines?.length, chat: texts.chat.length }[tab];
    if (fresh || !ready || sheet.kept === null) {
      sheet.replaceChildren();
      sheet.kept = null;
      sheet.classList.add('fresh');
      drawn = view;
      setTimeout(() => sheet.classList.remove('fresh'), 700);
    }
    for (const n of ['summary', 'transcript', 'chat']) { $(`tab-${n}`).setAttribute('aria-selected', tab === n); $(`tab-${n}`).tabIndex = tab === n ? 0 : -1; }
    $('tab-chat').hidden = !texts.chat.length;
    app.thumbs();
    $('d-copy').hidden = !ready; $('draft').hidden = !(tab === 'summary' && ready); $('pencil').hidden = true;
    const busy = Boolean(job), again = tab === 'transcript' && lines && !busy;
    $('again').hidden = !again;
    if (again) { $('again').firstElementChild.textContent = texts.again ? t().redoHint : t().redoNoSound; $('redo').disabled = !texts.again; }
    drawPeople(lines);
    if (!ready) return void sheet.replaceChildren(waiting(row, lines));
    if (tab === 'summary') {
      patch(sheet, summaryItems(texts.notes));
      for (const kind of KINDS)
        patch(sheet.querySelector(`[data-kind=${kind}]`), texts.notes.items.filter(i => i.kind === kind).map(i => ({
          key: i.id, data: [i, editable(), settings().lang], build: () => itemNode(i),
        })));
    }
    else if (tab === 'transcript') {
      const seen = {};
      patch(sheet, lines.map(l => {
        const k = `${l.c}|${l.start}`;
        seen[k] = (seen[k] ?? 0) + 1;
        return { key: `${k}|${seen[k]}`, data: l, build: lineNode, update: lineAgain };
      }));
      if (sheet.firstElementChild && !sheet.querySelector('[tabindex="0"]')) sheet.firstElementChild.tabIndex = 0;
    }
    else patch(sheet, texts.chat.map((m, i) => ({ key: i, data: m, build: chatNode })));
  }

  function waiting(row, lines) {
    const { job } = row,
      retry = () => make('button', { className: 'button', textContent: t().retry, onclick: () => api.retry(id) }),
      p = textContent => make('p', { textContent });
    return make('div', { className: 'wait' }, ...(job ? [
      Object.assign(p(app.jobText(job)), { id: 'wait' }), job.step === 'queued' ? null : make('progress', { id: 'bar', max: 1, value: along(job) }), null,
    ]
      : row.error ? [p(row.error === 'memory' ? t().failedMemory : t().failed), retry()] : row.todo ? [p(t().stopped), retry()]
      : [
        p(lines && !lines.length ? t().noSpeech : tab === 'summary' ? t().noSummary : t().noTranscript),
        tab === 'summary' && lines?.length ? make('button', {
          className: 'button', textContent: t().makeSummary, onclick: () => api.again({ id, steps: 'summary' }),
        }) : null,
        tab === 'summary' && lines?.length ? make('button', { className: 'button main', textContent: t().withClaude, onclick: askClaude }) : null,
      ]));
  }

  // Everyone heard on the recording.
  function drawPeople(lines) {
    const all = lines ? people() : [], alone = all.length === 1 && all[0].me;
    $('people').hidden = tab !== 'transcript' || !all.length || alone;
    patch($('people'), all.map(p => ({ key: p.who, data: [p, editable(), t().speakerHint], build: () => {
      const chip = make('button', {
        className: 'person', title: p.me || !editable() ? '' : t().speakerHint, disabled: p.me || !editable(),
      }, face(p.name, p.me), make('span', { textContent: p.name }));
      chip.onclick = () => whoIs(chip, p);
      return chip;
    } })));
  }

  // ---- one listener for everything on the sheet ----

  const partOf = e => { const span = e.target.closest?.('.s'); return span ?? null; };
  let click = 0;
  sheet.onclick = e => {
    if (e.target.isContentEditable) return;
    const say = e.target.closest('.say');
    if (say) return editSay(say, [e.clientX, e.clientY]);
    const box = e.target.closest('.line');
    if (!box?.line || getSelection().toString()) return;
    focusLine(box);
    if (e.target.closest('.who')) return editable() && void sayWho(e.target, box.line);
    // a second click means: correct it
    clearTimeout(click);
    const span = partOf(e), start = span ? box.line.parts[+span.dataset.i].start : box.line.start;
    if (!app.row().video) return span && editSentence(span, [e.clientX, e.clientY]);
    if (e.detail === 1) click = setTimeout(() => jump(start), 220);
  };
  sheet.ondblclick = e => {
    const span = partOf(e);
    if (!span) return;
    clearTimeout(click);
    getSelection().removeAllRanges();
    editSentence(span, [e.clientX, e.clientY]);
  };
  sheet.oncontextmenu = e => {
    const span = partOf(e), box = span?.closest('.line');
    if (!box || !editable()) return;
    e.preventDefault();
    sayWho(span, box.line, box.line.parts[+span.dataset.i]);
  };
  sheet.onpointerover = e => {
    const box = e.target.closest('.line'), pencil = $('pencil');
    if (!box?.line || writing || !editable()) return;
    hovered = partOf(e) ?? (hovered?.closest('.line') === box ? hovered : box.querySelector('.s'));
    if (pencil.over === box && !pencil.hidden) return;
    const b = box.getBoundingClientRect();
    pencil.over = box;
    pencil.hidden = false;
    pencil.style.left = `${b.right - 38}px`;
    pencil.style.top = `${b.top + 3}px`;
  };
  $('detail').addEventListener('scroll', () => { $('pencil').hidden = true; closeMenu(); }, { passive: true });
  $('sheet').onpointerleave = e => { if (e.relatedTarget?.closest?.('#pencil') === null || !e.relatedTarget) $('pencil').hidden = true; };
  $('pencil').onclick = () => editSentence(hovered);
  const focusLine = box => { sheet.querySelector('.line[tabindex="0"]')?.setAttribute('tabindex', -1); box.tabIndex = 0; box.focus({ preventScroll: true }); };
  sheet.onkeydown = e => {
    const box = e.target.closest('.line'), li = e.target.closest('li');
    if (e.key === 'Delete' && li?.item) return drop(li.item);
    if (e.target.matches('.say') && ['Enter', 'F2'].includes(e.key)) { e.preventDefault(); return editSay(e.target); }
    if (e.target !== box || !box?.line) return;
    const to = { ArrowDown: box.nextElementSibling, ArrowUp: box.previousElementSibling }[e.key];
    if (to) {
      focusLine(to);
      to.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === ' ') jump(box.line.start);
    else if (e.key === 'F2') editSentence(box.querySelector('.s'));
    else if (e.key.toLowerCase() === 's' && !e.ctrlKey && editable()) sayWho(box.querySelector('.who'), box.line); else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z' && id && data?.undo
      && !e.target.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      undo();
    }
  });

  // The line that is being spoken. Two nodes change, however long the meeting is.
  let on = null;
  $('video').ontimeupdate = () => {
    const lines = tab === 'transcript' && data?.lines, now = $('video').currentTime + 0.2;
    let a = 0, b = lines ? lines.length : 0;
    while (a < b) { const m = a + b >> 1; if (lines[m].start <= now) a = m + 1; else b = m; }
    // who scrolled away to read something else is left alone
    const next = !$('video').paused && a ? sheet.children[a - 1] : null;
    if (next === on) return;
    const old = on?.getBoundingClientRect(), follow = !old?.height || old.bottom > 60 && old.top < innerHeight;
    on?.classList.remove('on');
    on = next?.line ? next : null;
    on?.classList.add('on');
    if (on && follow && !writing && $('menu').hidden) on.scrollIntoView({ block: 'nearest', behavior: app.settings().motion ? 'smooth' : 'auto' });
  };

  // ---- tabs, copying, the draft, making it again ----

  const tabs = ['transcript', 'summary', 'chat'], show = name => { if (tab === name) return; tab = name; closeMenu(); closeDraft(); if (data) draw(); };
  for (const n of tabs) $(`tab-${n}`).onclick = () => show(n);
  $('tab-summary').parentElement.onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    const all = tabs.filter(n => !$(`tab-${n}`).hidden), to = all[(all.indexOf(tab) + step + all.length) % all.length];
    show(to);
    $(`tab-${to}`).focus();
    e.preventDefault();
  };
  $('d-copy').onclick = e => {
    const b = e.currentTarget;
    if (tab === 'summary') api.draft({ id, to: 'copy', owner: null });
    else
      api.copy({ text: (tab === 'chat' ? data.chat.map(m => `[${m.time}] ${m.who}: ${m.text}`)
        : data.lines.map(l => `[${clock(l.start)}] ${l.name}: ${l.text}`)).join('\r\n') });
    b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1500);
  };

  const box = $('drafts'), closeDraft = () => {
      if (box.hidden) return;
      box.hidden = true;
      document.removeEventListener('pointerdown', leave, true);
      document.removeEventListener('keydown', escape, true);
    }, leave = e => {
      if (!box.contains(e.target) && !$('draft').contains(e.target)) closeDraft();
    }, escape = e => { if (e.key === 'Escape') { e.stopPropagation(); closeDraft(); $('draft').focus(); } };
  $('draft').onclick = () => {
    if (!box.hidden) return closeDraft();
    let owner = null;
    const { owners } = data.notes, choice = (label, value) => {
      const input = make('input', { type: 'radio', name: 'owner', checked: value === null, onchange: () => { owner = value; } });
      return make('label', { className: 'option' }, input, make('span', { textContent: label }));
    };
    const send = async to => {
      if (!await api.draft({ id, to, owner })) return;
      box.replaceChildren(make('p', {
        textContent: to === 'mail' ? t().draftMail : t().draftTeams, role: 'status',
      }), make('footer', {}, make('button', {
        className: 'button', textContent: t().copyAgain, onclick: () => api.draft({ id, to: 'again', owner }),
      }), make('button', { className: 'button main', textContent: t().close, onclick: closeDraft })));
      place(box, $('draft'));
    };
    box.ariaLabel = t().draft;
    box.replaceChildren(make('h2', { textContent: t().draft }), make(
      'div', { role: 'radiogroup', className: 'choices' }, choice(t().draftAll, null),
      ...owners.map(o => choice(fill(t().draftOne, { name: o.name, n: o.count }), o.name)),
    ), make('p', { className: 'foot', textContent: t().draftNote }), make('footer', {}, make('button', {
      className: 'button', textContent: 'Teams', onclick: () => send('teams'),
    }), make('button', { className: 'button main', textContent: t().mail, onclick: () => send('mail') })));
    place(box, $('draft'));
    box.querySelector('input').focus();
    document.addEventListener('pointerdown', leave, true);
    document.addEventListener('keydown', escape, true);
  };

  // ---- the user's own Claude ----

  // then: the recording that waits for the connection
  const setUp = $('claude-ask'), say = (text, how = '') => { $('claude-state').textContent = text; $('claude-state').className = how; };
  let then = null, linked = false;
  const openClaude = async which => {
    const r = await api.claude(which);
    if (r === 'connect') return connect(which);
    if (r) toast(r === 'missing' ? t().claudeMissing : t().claudeOpened);
  };
  const askClaude = () => openClaude(id);
  function connect(which) { then = which; say(''); $('claude-hand').hidden = true; $('claude-yes').disabled = false; if (!setUp.open) setUp.showModal(); }
  $('claude-yes').onclick = async () => {
    $('claude-yes').disabled = true;
    const r = await api.claudeConnect();
    if (linked) return;
    say(r === 'open' ? t().claudeWait : r === 'missing' ? t().claudeMissing : t().claudeFailed, r === 'open' ? 'waiting' : 'bad');
    $('claude-hand').hidden = r === 'failed';
    $('claude-yes').disabled = false;
  };
  $('claude-no').onclick = () => { then = null; app.close(setUp); };

  const ask = $('redo-ask'),
    speech = choices($('redo-speech'), ['tr', 'en'].map(value => ({ value, art: flag(value) })), () => {}),
    terms = chips($('redo-terms'));
  $('redo').onclick = () => {
    const row = app.row();
    speech.name(t().speech, ['Türkçe', 'English']);
    speech.show(row.speech ?? app.settings().speech);
    terms.show(app.settings().terms, { label: t().terms, hint: t().termsHint, del: t().removeWord });
    $('redo-note').textContent = fill(t().redoNote, { n: Math.max(1, Math.ceil((row.seconds ?? 60) / 60 * 0.23 + 0.5)) });
    ask.showModal();
  };
  $('redo-no').onclick = () => app.close(ask);
  $('redo-yes').onclick = () => { app.close(ask); api.again({ id, speech: $('redo-speech').value, terms: terms.value }); };

  return {
    connect() { connect(null); },
    // The extension was installed in Claude, or taken out of it.
    linked(on) {
      const now = on && !linked;
      linked = on;
      if (now && setUp.open) {
        say(t().claudeDone, 'good');
        $('claude-hand').hidden = true;
        setTimeout(() => { if (setUp.open) app.close(setUp); if (then) openClaude(then); then = null; }, 1400);
      }
    },
    // Called with every new state; asks for the texts only when they may have changed.
    async show(row) {
      if (row.id !== id) {
        id = row.id;
        data = null;
        tab = 'transcript';
        key = drawn = '';
        hideToast();
        closeMenu();
        closeDraft();
        sheet.replaceChildren();
        sheet.kept = null;
      }
      const now = [row.transcript, row.summary, row.claude, row.chat, row.todo, row.error, row.job?.step, row.name, app.busy(), app.settings().lang].join('|');
      if (now === key) return;
      key = now;
      const texts = await api.texts(row.id);
      if (row.id !== id || key !== now) return;
      if (texts && !writing) { data = texts; draw(); } else if (writing) key = '';
    },
    progress(job) { if ($('wait')) { put($('wait'), app.jobText(job)); if ($('bar')) $('bar').value = along(job); } },
    reset() { id = null; key = ''; closeMenu(); closeDraft(); hideToast(); $('pencil').hidden = true; },
  };
}
