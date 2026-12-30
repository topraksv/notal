// The texts of one recording: transcript, summary and chat, and the user's corrections to them. Only what changed is drawn again, so that a long meeting
// stays light and nobody loses their place.
import { KINDS, along, clock, dayText, localeOf, short, spelling } from '../shared/words.mjs';
import { calendar } from './calendar.mjs';
import { TONGUES, TONGUE_NAMES, choices, words as chips } from './choices.mjs';
import { $, button, icon, make, meter, put, share } from './dom.mjs';
import { closeMenu, face, hideToast, pick, place, takeBack, toast, write } from './floating.mjs';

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

// app: { t(), row(): the recording as the list knows it, settings(), jobText(job), busy(): a meeting is being recorded }
export function page(app) {
  const { api } = window, sheet = $('sheet');
  let id = null, tab = 'summary', data = null, key = '', drawn = '', hovered = null, writing = false;
  const t = () => app.t(), words = { decision: ['decisions', 'addDecision'], task: ['tasks', 'addTask'], open: ['opens', 'addOpen'] };
  const jump = s => { const v = $('video'); if (!v.getAttribute('src')) return toLine(s); v.currentTime = s; v.play().catch(() => {}); };
  // the video is gone: what was said there is still to be read
  const toLine = s => {
    show('transcript');
    const line = nodes('.line').findLast(l => l.line?.start <= s + 0.1);
    if (line) { line.scrollIntoView({ block: 'center' }); focusLine(line); }
  };
  const nodes = which => [...sheet.querySelectorAll(which)];
  const { settings } = app, tabs = ['transcript', 'summary', 'chat'];
  const editable = () => { const { job } = app.row(); return !job || ['second', 'summary', 'keep'].includes(job.step); };
  const people = () => data.people.map(p => ({ ...p, me: p.who === 'me' }));

  // ---- changes ----

  const take = next => { if (next) { data = next; draw(); } return next; };
  const undo = async () => { hideToast(); const mine = id, next = await api.undo(mine); if (mine === id) take(next); };
  const back = () => [t().undo, undo];
  async function change(what, said, more = []) {
    const mine = id, next = await api.change({ id: mine, ...what });
    if (mine !== id) return null;
    if (!next) { draw(); return null; }
    take(next);
    toast(typeof said === 'function' ? said(next) : said, [...more, back()]);
    return next;
  }
  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), text);

  // What the empty field says: the name that stands now, or what to do where a voice has only a number yet.
  const hint = name => (!name || /\d+$/.test(name) || name === t().others ? t().newPerson : name);

  async function sayWho(anchor, line, part = null) {
    const chosen = await pick(anchor, {
      title: part ? `${t().whoSaid} ${t().onlySentence}` : t().whoSaid, hint: hint(line.name), addAs: t().addPerson, people: people(), known: data.known,
      now: line.name,
    });
    if (!chosen || chosen.who === line.who) return;
    const who = chosen.who ?? `new${Date.now().toString(36)}`;
    change({ edit: {
      op: 'who', c: line.c, start: (part ?? line).start, end: (part ?? line).end, was: line.who, who, ...(chosen.who ? {} : { name: chosen.name }),
    } }, t().changed);
  }
  // A name for a voice; the name of someone who is in the meeting already means the two are one person.
  async function whoIs(chip, person) {
    const chosen = await pick(chip, {
      title: t().whoIs, hint: hint(person.name), addAs: t().addPerson, people: people().filter(p => p.who !== person.who),
      known: data.known.filter(n => n !== person.name), now: person.name,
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
        const all = nodes('.s'),
          to = all.indexOf(span) + (up ? -1 : 1),
          { at: when } = all[to]?.closest('.line')?.dataset ?? {},
          k = all[to]?.dataset.i;
        return () => setTimeout(() => editSentence(nodes('.line').find(l => l.dataset.at === when)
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

  const isFixed = part => part.fixed !== undefined;
  const lineNode = l => {
    const said = l.parts.flatMap((p, i) => [
      i ? ' ' : null, make('span', { className: isFixed(p) ? 's fixed' : 's', textContent: p.text, data: { i } }),
      isFixed(p) ? make('button', { className: 'was', tabIndex: -1, title: t().fixedMark, ariaLabel: t().fixedMark, data: { i } }, icon('spark')) : null,
    ]);
    const who = make('button', { className: l.who === 'me' ? 'who me' : 'who', tabIndex: -1, textContent: l.name, title: t().whoSaid });
    const box = make(
      'div', { className: 'line', tabIndex: -1, data: { at: l.start } },
      make('time', { textContent: short(l.start) }), make('div', {}, who, make('p', {}, ...said)),
    );
    box.line = l;
    return box;
  };
  // A new name for a speaker touches half of a long meeting: the lines keep their place and only the words change.
  const lineAgain = (box, l) => {
    const who = box.querySelector('.who'), all = box.querySelectorAll('.s');
    if (all.length !== l.parts.length || l.parts.some((p, i) => isFixed(p) !== all[i].classList.contains('fixed'))) return false;
    put(who, l.name);
    who.className = l.who === 'me' ? 'who me' : 'who';
    l.parts.forEach((p, i) => { if (!all[i].isContentEditable) put(all[i], p.text); });
    box.line = l;
    return true;
  };
  // What stood there before Claude corrected it, and the way back.
  function showWas(mark) {
    const { line } = mark.closest('.line'), part = line.parts[+mark.dataset.i];
    if (closePop() === mark) return;
    openPop(
      mark, t().fixedMark, make('small', { textContent: t().fixedLine }), make('p', { textContent: part.fixed }),
      make('footer', {}, button(t().close, closePop), button(t().putBack, () => {
        closePop();
        change({ edit: { op: 'text', by: 'back', c: line.c, start: part.start, end: part.end, was: line.who, old: part.text, text: part.fixed } }, t().changed);
      }, 'k-primary')),
    );
  }
  const head = (title, note) => make('div', {}, make('b', { textContent: title }), make('small', { textContent: note }));
  // Above the lines: what Claude changed, or the offer to have it done.
  function drawFixes(row, lines) {
    const box = $('fixes'), n = data.fixed, offer = !n && !row.fixed;
    box.hidden = tab !== 'transcript' || !lines?.length || Boolean(row.job) || !(n || offer);
    if (box.hidden) return;
    const [title, note] = n ? [fill(t().fixed, { n }), t().fixedNote] : data.once ? [t().once, t().onceNote] : [t().fixOffer, t().fixOfferNote];
    box.replaceChildren(
      head(title, note),
      n ? button(t().unfix, () => change({ unfix: true }, t().unfixed))
      : data.once ? button(t().listen, () => api.again({ id, steps: 'second' })) : button(t().withClaude, askClaude),
    );
  }
  const chatNode = m => make(
    'div', { className: 'line chat' }, make('time', { textContent: m.time }),
    make('div', {}, make('b', { className: 'who', textContent: m.who }), make('p', { textContent: m.text })),
  );

  // ---- summary ----

  const itemNode = i => {
    const task = i.kind === 'task', when = i.due ? dayText(i.due, settings().lang) : i.said, owner = () => setOwner(li);
    const say = make('p', { className: 'say', tabIndex: 0, textContent: i.text, title: editable() ? t().overviewHint : '' });
    const about = () => make(
      'small', {}, make('button', { className: 'owner', textContent: i.name ?? t().nobody, onclick: owner }),
      make('button', { className: 'due', textContent: when || t().addDate, onclick: e => setDue(e.currentTarget, i) }),
    );
    const by = () => make('button', { className: 'by', title: t().owner, ariaLabel: `${t().owner} ${i.name ?? t().nobody}`, onclick: owner }, face(i.name, i.who === 'me'));
    const li = make(
      'li', { tabIndex: -1, className: task ? 'task' : '' }, task ? by() : make('span', { className: 'dot' }),
      make('div', {}, say, task ? about() : null),
      i.at === null ? null : make('button', { className: 'at', title: t().play, textContent: short(i.at), onclick: () => jump(i.at) }),
      make('button', { className: 'k-icon-button del', title: t().remove, ariaLabel: t().remove, onclick: () => drop(i) }, icon('cross')),
    );
    li.item = i;
    return li;
  };
  const drop = i => { if (editable()) change({ notes: { id: i.id, deleted: true } }, t().removed); };
  function setDue(anchor, i) {
    if (!editable() || closePop() === anchor) return;
    openPop(anchor, t().addDate, calendar(i.due, { t: t(), locale: localeOf(settings().lang), onPick: async due => {
      closePop();
      if (due === i.due) return anchor.focus();
      await change({ notes: { id: i.id, due } }, t().changed);
      nodes('li').find(li => li.item?.id === i.id)?.querySelector('.due').focus({ preventScroll: true });
    } }));
  }
  async function setOwner(li) {
    if (!editable()) return;
    const chosen = await pick(li.querySelector('.by'), {
      title: t().owner, hint: hint(li.item.name), addAs: t().addPerson, people: people(), known: data.known, nobody: t().nobody,
      now: li.item.name ?? t().nobody,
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
    const p = make('p', { className: 'say' }), li = make('li', { className: 'born' }, make('span', { className: 'dot' }), make('div', {}, p));
    ul.append(li);
    writing = true;
    li.scrollIntoView({ block: 'nearest' });
    write(p, { save: text => { writing = false; li.remove(); if (text) change({ notes: { add: kind, text } }, t().changed); } });
  }
  function summaryItems(n) {
    const claude = n.by === 'claude', out = [], add = (key, data, build) => out.push({ key, data, build });
    const again = () => (claude ? askClaude() : api.again({ id, steps: 'summary' }));
    const addTopics = () => {
      if (!n.topics?.length) return;
      const topic = x => make(
        'li', {}, make('button', { className: 'at', title: t().play, textContent: short(x.at), onclick: () => jump(x.at) }), make('p', { textContent: x.text }),
      );
      add('h-topics', t().topics, textContent => make('h3', { textContent }));
      add('l-topics', n.topics, list => make('ul', { className: 'cards topics' }, ...list.map(topic)));
    };
    if (n.stale) add('stale', t().stale, () => make(
      'div', { className: 'strip' }, head(t().stale, t().refreshNote), button(t().refresh, again),
    ));
    add('overview', n.overview, () => make('p', {
      className: 'say over', tabIndex: 0, textContent: n.overview, title: t().overviewHint, data: { empty: t().overviewEmpty },
    }));
    add('check', [n.by, t().check, !n.items.length], () => make(
      'div', { className: 'foot check' }, make('span', { textContent: `${claude ? t().byClaude : t().byHere} ${t().check}` }),
      claude || n.items.length ? button(claude ? t().againClaude : t().withClaude, askClaude) : null,
    ));
    // the model on this computer looks for no decisions and no tasks, so an empty list would say something that nobody knows
    if (!claude && !n.items.length) add('claude', t().noItems, () => make(
      'div', { className: 'strip' }, head(t().noItems, t().noItemsNote), button(t().withClaude, askClaude),
    ));
    if (!claude) addTopics();
    for (const kind of KINDS) {
      if (claude || n.items.some(i => i.kind === kind)) add(`h-${kind}`, t()[words[kind][0]], textContent => make('h3', { textContent }));
      add(`l-${kind}`, kind, () => make('ul', { className: 'cards', data: { kind } }));
      add(`a-${kind}`, t()[words[kind][1]], text => make(
        'button', { className: 'add', onclick: () => addItem(kind, sheet.querySelector(`[data-kind=${kind}]`)) }, icon('plus'), text,
      ));
    }
    if (claude) addTopics();
    return out;
  }

  // ---- drawing ----

  function draw() {
    const row = app.row(), texts = data;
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
    for (const n of tabs) { $(`tab-${n}`).setAttribute('aria-selected', tab === n); $(`tab-${n}`).tabIndex = tab === n ? 0 : -1; }
    $('tab-chat').hidden = !texts.chat.length;
    $('d-copy').hidden = !ready;
    $('draft').hidden = !(tab === 'summary' && ready);
    $('redo').hidden = tab !== 'transcript' || !lines || Boolean(row.job);
    $('redo').disabled = !texts.again;
    $('redo').title = $('redo').ariaLabel = texts.again ? t().redo : t().redoNoSound;
    $('pencil').hidden = true;
    drawPeople(lines);
    drawFixes(row, lines);
    if (!ready) return void sheet.replaceChildren(waiting(row, lines));
    if (tab === 'summary') {
      patch(sheet, summaryItems(texts.notes));
      for (const kind of KINDS)
        patch(sheet.querySelector(`[data-kind=${kind}]`), texts.notes.items.filter(i => i.kind === kind).map(i => ({
          key: i.id, data: [i, editable(), settings().lang], build: () => itemNode(i),
        })));
    } else if (tab === 'transcript') {
      const seen = {};
      patch(sheet, lines.map(l => {
        const k = `${l.c}|${l.start}`;
        seen[k] = (seen[k] ?? 0) + 1;
        return { key: `${k}|${seen[k]}`, data: l, build: lineNode, update: lineAgain };
      }));
      if (sheet.firstElementChild && !sheet.querySelector('[tabindex="0"]')) sheet.firstElementChild.tabIndex = 0;
    } else patch(sheet, texts.chat.map((m, i) => ({ key: i, data: m, build: chatNode })));
  }

  function waiting({ job, error, todo }, lines) {
    const p = textContent => make('p', { textContent });
    const wait = (...all) => make('div', { className: 'k-empty wait' }, ...all);
    if (job) return wait(make('p', { id: 'wait', textContent: app.jobText(job) }), job.step === 'queued' ? null : meter(along(job), 'bar', 'wait'));
    if (error || todo) return wait(p(error === 'memory' ? t().failedMemory : error ? t().failed : t().stopped), button(t().retry, () => api.retry(id)));
    const empty = (name, ...all) => wait(make('span', {}, icon(name)), ...all);
    if (lines && !lines.length) return empty('mute', p(t().noSpeech));
    if (tab !== 'summary') return empty('mic', p(t().noTranscript));
    return empty('spark', p(t().noSummary), lines && make(
      'div', { className: 'actions' }, button(t().makeSummary, () => api.again({ id, steps: 'summary' })), button(t().withClaude, askClaude, 'k-primary'),
    ));
  }

  // Everyone heard on the recording.
  function drawPeople(lines) {
    const all = lines ? people() : [], alone = all.length === 1 && all[0].me;
    $('people').hidden = tab !== 'transcript' || !all.length || alone;
    const free = p => !p.me && editable();
    patch($('people'), all.map(p => ({ key: p.who, data: [p, editable(), t().speakerHint], build: () => {
      const chip = make('button', { className: 'k-chip', title: free(p) ? t().speakerHint : p.name, disabled: !free(p) }, face(p.name, p.me), make('span', { textContent: p.name }));
      chip.onclick = () => whoIs(chip, p);
      return chip;
    } })));
  }

  // ---- one listener for everything on the sheet ----

  const partOf = e => e.target.closest?.('.s') ?? null;
  let click = 0;
  sheet.onclick = e => {
    if (e.target.isContentEditable) return;
    const mark = e.target.closest('.was');
    if (mark) return showWas(mark);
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
  sheet.onpointerleave = e => { if (!e.relatedTarget?.closest?.('#pencil')) $('pencil').hidden = true; };
  $('pencil').onclick = () => editSentence(hovered);
  const focusLine = box => { sheet.querySelector('.line[tabindex="0"]')?.setAttribute('tabindex', -1); box.tabIndex = 0; box.focus({ preventScroll: true }); };
  sheet.onkeydown = e => {
    const box = e.target.closest('.line'), li = e.target.closest('li');
    if (e.key === 'Delete' && li?.item) return drop(li.item);
    if (e.target.matches('.say') && ['Enter', 'F2'].includes(e.key)) { e.preventDefault(); return editSay(e.target); }
    if (e.target !== box || !box?.line) return;
    const to = { ArrowDown: box.nextElementSibling, ArrowUp: box.previousElementSibling }[e.key];
    if (to) { focusLine(to); to.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' || e.key === ' ') jump(box.line.start);
    else if (e.key === 'F2') editSentence(box.querySelector('.s'));
    else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && editable()) sayWho(box.querySelector('.who'), box.line);
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z'
      || e.target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    const edits = id && data?.undo;
    if (!takeBack(edits)) { if (!edits) return; undo(); }
    e.preventDefault();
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
    if (on && follow && !writing && $('menu').hidden) on.scrollIntoView({ block: 'nearest', behavior: settings().motion ? 'smooth' : 'auto' });
  };

  // ---- tabs, copying, the draft, making it again ----

  const show = name => { if (tab === name) return; tab = name; closeMenu(); closePop(); if (data) draw(); };
  for (const n of tabs) $(`tab-${n}`).onclick = () => show(n);
  $('tabs').onkeydown = e => {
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
    else if (tab === 'chat') api.copy({ text: data.chat.map(m => `[${m.time}] ${m.who}: ${m.text}`).join('\r\n') });
    else api.copy({ text: data.lines.map(l => `[${clock(l.start)}] ${l.name}: ${l.text}`).join('\r\n') });
    b.classList.add('done');
    setTimeout(() => b.classList.remove('done'), 1500);
  };

  // What opens next to a button. Pressing the same button again closes it.
  const box = $('pop');
  let holder = null;
  const leave = e => { if (!box.contains(e.target) && !holder.contains(e.target)) closePop(); };
  const escape = e => { if (e.key === 'Escape') { e.stopPropagation(); const back = holder; closePop(); back.focus(); } };
  function closePop() {
    if (box.hidden) return null;
    const was = holder;
    box.hidden = true;
    holder = null;
    document.removeEventListener('pointerdown', leave, true);
    document.removeEventListener('keydown', escape, true);
    return was;
  }
  function openPop(anchor, label, ...content) {
    holder = anchor;
    box.ariaLabel = label;
    box.replaceChildren(...content);
    place(box, anchor, anchor.matches('.due') ? undefined : sheet);
    (box.querySelector('[tabindex="0"]') ?? box.querySelector('.k-button'))?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', leave, true);
    document.addEventListener('keydown', escape, true);
  }
  $('draft').onclick = () => {
    if (closePop() === $('draft')) return;
    const { owners } = data.notes, list = make('div', { className: 'choices' }), names = [null, ...owners.map(o => o.name)];
    const send = async to => {
      const owner = names[list.value];
      if (!await api.draft({ id, to, owner })) return;
      box.replaceChildren(
        make('p', { textContent: to === 'mail' ? t().draftMail : t().draftTeams, role: 'status' }),
        make('footer', {}, button(t().copyAgain, () => api.draft({ id, to: 'again', owner })), button(t().close, closePop, 'k-primary')),
      );
      place(box, $('draft'), sheet);
    };
    const who = choices(list, names.map((_, value) => ({ value })), () => {}, { className: 'k-option', onEnter: () => send('mail') });
    who.name(t().draft, [t().draftAll, ...owners.map(o => fill(t().draftOne, { name: o.name, n: o.count }))]);
    who.show(0);
    openPop(
      $('draft'), t().draft,
      make('h2', { textContent: t().draft }), list, make('p', { className: 'foot', textContent: t().draftNote }),
      make('footer', {}, button('Teams', () => send('teams')), button(t().mail, () => send('mail'), 'k-primary')),
    );
  };

  // ---- the user's own Claude ----

  // then: the recording that waits for the connection
  const setUp = $('claude-ask');
  const say = (text, how = '') => { $('claude-state').textContent = text; $('claude-state').className = how; };
  let then = null, linked = false, outdated = false;
  const openClaude = async which => {
    const r = await api.claude(which);
    if (r === 'connect') return connect(which);
    if (r === 'missing') toast(t().claudeMissing, [], null, 'error'); else if (r) toast(t().claudeOpened);
  };
  const askClaude = () => openClaude(id);
  function connect(which) {
    then = which;
    say(outdated ? t().claudeOld : '');
    $('claude-hand').hidden = true;
    $('claude-yes').disabled = false;
    delete $('claude-yes').dataset.done;
    if (!setUp.open) setUp.showModal();
  }
  $('claude-yes').onclick = async () => {
    $('claude-yes').disabled = $('claude-yes').ariaBusy = true;
    let r;
    try { r = await api.claudeConnect(); } finally { $('claude-yes').ariaBusy = false; $('claude-yes').disabled = linked; }
    if (linked) return;
    say(r === 'open' ? t().claudeWait : r === 'missing' ? t().claudeMissing : t().claudeFailed, r === 'open' ? 'waiting' : 'bad');
    $('claude-hand').hidden = r === 'failed';
  };
  $('claude-no').onclick = () => { then = null; app.close(setUp); };

  const ask = $('redo-ask'),
    speech = choices($('redo-speech'), TONGUES, () => {}),
    terms = chips($('redo-terms'));
  $('redo').onclick = () => {
    const row = app.row();
    speech.name(t().speech, TONGUE_NAMES);
    speech.show(row.speech ?? settings().speech);
    terms.show(settings().terms, { label: t().terms, hint: t().termsHint, del: t().removeWord });
    $('redo-note').textContent = fill(t().redoNote, { n: Math.max(1, Math.ceil((row.seconds ?? 60) / 60 * 0.3 + 0.5)) });
    ask.showModal();
  };
  $('redo-no').onclick = () => app.close(ask);
  $('redo-yes').onclick = () => { app.close(ask); api.again({ id, speech: $('redo-speech').value, terms: terms.value }); };

  return {
    connect() { connect(null); },
    // The extension was installed in Claude, or taken out of it.
    linked(on, old) {
      const now = on && !linked;
      linked = on;
      outdated = old;
      if (now && setUp.open) {
        say(t().claudeDone, 'good');
        $('claude-yes').dataset.done = '';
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
        closePop();
        sheet.replaceChildren();
        sheet.kept = null;
      }
      const now = [row.transcript, row.summary, row.claude, row.fixed, row.chat, row.todo, row.error, row.job?.step, row.name, app.busy(), settings().lang].join('|');
      if (now === key) return;
      key = now;
      const texts = await api.texts(row.id);
      if (row.id !== id || key !== now) return;
      if (texts && !writing) { data = texts; draw(); } else if (writing) key = '';
    },
    progress(job) { if ($('wait')) { put($('wait'), app.jobText(job)); if ($('bar')) share($('bar'), along(job)); } },
    reset() { if (id === null) return; id = null; key = ''; closeMenu(); closePop(); hideToast(); $('pencil').hidden = true; },
  };
}
