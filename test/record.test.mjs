// The user's corrections, the notes, and what runs after a meeting: with made-up models, on real files.
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { along } from '../src/shared/along.mjs';
import { draft } from '../src/main/draft.mjs';
import { watchDisk } from '../src/main/disk.mjs';
import { fileOf, has, left, readInfo, writeFile, writeInfo, writeJson } from '../src/main/library.mjs';
import { goLive, spoken } from '../src/main/live.mjs';
import { amend, follow, merge, notesMarkdown, shown } from '../src/main/summary.mjs';
import { carry, corrected, reading, respell, sameVoices } from '../src/main/corrections.mjs';
import { spelling } from '../src/shared/words.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notal-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (who, start, text, c = 1) => ({ c, who, start, end: start + 2, text });
const machine = () => ({
  language: 'tr',
  phrases: [
    say('0', 0, 'Servis yeri açık mı?'), say('0', 2.2, 'Bakar mısın?'), say('me', 5, 'Bakarım.', 0), say('1', 9, 'Servis yeri kapalı.'),
    say('2', 20, 'Ben de aynı kişiyim.'),
  ],
  prints: { 0: [1, 0, 0], 1: [0, 1, 0], 2: [0, 0.9, 0.1], me: [0, 0, 1] }, names: { me: 'Ben', 0: 'Konuşmacı 1', 1: 'Konuşmacı 2', 2: 'Konuşmacı 3' },
});
const lines = (m, e) => reading(m, e).lines.map(l => `${l.name}: ${l.text}`);

test('corrections lie on top of the transcript: name, speaker, words, two that are one', () => {
  const m = machine(), before = JSON.stringify(m);
  assert.deepEqual(lines(m, []), [
    'Konuşmacı 1: Servis yeri açık mı? Bakar mısın?', 'Ben: Bakarım.', 'Konuşmacı 2: Servis yeri kapalı.', 'Konuşmacı 3: Ben de aynı kişiyim.',
  ]);
  const edits = [
    { op: 'name', who: '1', name: 'Ayşe' }, { op: 'same', who: '2', as: '1' },
    { op: 'text', c: 1, start: 0, end: 2, was: '0', old: 'Servis yeri açık mı?', text: 'ServiceLayer açık mı?' },
    { op: 'who', c: 1, start: 2.2, end: 4.2, was: '0', who: 'newx', name: 'Can' },
  ];
  assert.deepEqual(lines(m, edits), [
    'Konuşmacı 1: ServiceLayer açık mı?', 'Can: Bakar mısın?', 'Ben: Bakarım.', 'Ayşe: Servis yeri kapalı.', 'Ayşe: Ben de aynı kişiyim.',
  ]);
  assert.equal(JSON.stringify(m), before);
  // an empty sentence goes
  assert.deepEqual(reading(m, edits).people.map(p => p.name), ['Konuşmacı 1', 'Can', 'Ben', 'Ayşe']);
  assert.deepEqual(lines(m, [{ op: 'text', c: 0, start: 5, end: 7, was: 'me', old: 'Bakarım.', text: '' }]).length, 3);
});
test('corrections survive a transcript that is made again: other numbers, moved edges, joined sentences', () => {
  const m = machine(),
    edits = [
      { op: 'name', who: '1', name: 'Ayşe' }, { op: 'same', who: '2', as: '1' },
      { op: 'text', c: 1, start: 9, end: 11, was: '1', old: 'Servis yeri kapalı.', text: 'ServiceLayer kapalı.' },
      { op: 'who', c: 1, start: 2.2, end: 4.2, was: '0', who: 'newx', name: 'Can' },
    ];
  const after = {
    ...machine(),
    phrases: [
      { ...say('1', 0.2, 'Servis yeri açık mı?') }, { ...say('1', 2.4, 'Bakar mısın?') }, say('me', 5, 'Bakarım.', 0),
      { c: 1, who: '0', start: 8.8, end: 13, text: 'Servis yeri kapalı. Yarın açılır.' },
    ],
    prints: { 0: [0.05, 1, 0], 1: [1, 0.05, 0], me: [0, 0, 1] }, names: { me: 'Ben', 0: 'Konuşmacı 1', 1: 'Konuşmacı 2' },
  };
  assert.deepEqual(lines(after, carry(m, edits, after)), [
    'Konuşmacı 2: Servis yeri açık mı?', 'Can: Bakar mısın?', 'Ben: Bakarım.', 'Ayşe: ServiceLayer kapalı. Yarın açılır.',
  ]);
});
test('a correction leaves the short sentences next to it alone', () => {
  const s = (start, end, text) => ({ c: 1, who: '0', start, end, text }),
    m = { ...machine(), phrases: [s(0, 2, 'Raporu gönderdim.'), s(2, 2.4, 'Evet.'), s(2.4, 5, 'Yarın bakarız.')] };
  assert.deepEqual(corrected(m, [{
    op: 'text', c: 1, start: 0, end: 2, was: '0', old: 'Raporu gönderdim.', text: 'Raporu yolladım.',
  }]).phrases.map(p => p.text), ['Raporu yolladım.', 'Evet.', 'Yarın bakarız.']);
  assert.deepEqual(corrected(m, [{ op: 'who', c: 1, start: 2.4, end: 5, was: '0', who: '1' }]).phrases.map(p => p.who), ['0', '0', '1']);
});
test('made again with other numbers: people joined by hand stay joined, tasks stay with their person', () => {
  const before = machine(), after = { ...machine(), prints: { 0: [0, 1, 0], 1: [1, 0, 0], me: [0, 0, 1] } }, map = sameVoices(before, after);
  assert.deepEqual(map, { me: 'me', 0: '1', 1: '0' });
  assert.deepEqual(carry(before, [{ op: 'same', who: '1', as: 'newx' }, { op: 'same', who: 'newx', as: '0' }], after), [
    { op: 'same', who: '0', as: 'newx' }, { op: 'same', who: 'newx', as: '1' },
  ]);
  const n = follow({
    items: [{ id: 1, who: '1', name: null }, { id: 2, who: '2', name: null }, { id: 3, who: null, name: 'Biri' }], names: { 1: 'Ayşe' },
  }, map, { 1: 'Ayşe', 2: 'Can' });
  assert.deepEqual(n.items.map(i => [i.who, i.name]), [['0', null], [null, 'Can'], [null, 'Biri']]); assert.deepEqual(n.names, { 0: 'Ayşe' });
});
test('a folder that was moved away is not made again', () => {
  const dir = path.join(tmp(), 'gitti');
  assert.throws(() => writeFile(dir, 'summary', 'x'), /folder gone/);
  assert.equal(fs.existsSync(dir), false);
});
test('a word written another way: asked about, and changed everywhere', () => {
  assert.deepEqual(spelling('Bunu servis yeri üzerinden alalım.', 'Bunu ServiceLayer üzerinden alalım.'), { from: 'servis yeri', to: 'ServiceLayer' });
  assert.equal(spelling('Bir iki.', 'Tamamen başka uzun bir cümle oldu.'), null);
  assert.equal(spelling('a b', 'a b'), null);
  assert.equal(
    respell('Servis yeri ve servis yerine, SERVİS YERİ', [{ from: 'servis yeri', to: 'ServiceLayer' }]),
    'ServiceLayer ve servis yerine, SERVİS YERİ'.replace('SERVİS YERİ', respell('SERVİS YERİ', [{ from: 'servis yeri', to: 'ServiceLayer' }])),
  );
});

const found = (...items) => ({
  overview: 'Konuşmacı 2 raporu anlattı.', from: 'x',
  items: items.map(([kind, text, who, at, due]) => ({ kind, text, who, at, due: due ?? null, said: due ? 'cumaya' : '' })),
});
test('what the user did to the summary stays when it is made again', () => {
  const names = machine().names;
  let n = merge(null, found([
    'task', 'Raporu hazırlamak', 'Konuşmacı 2', 30, '2026-12-25',
  ], ['task', 'Sunucuyu taşımak', 'Ben', 60], ['decision', 'Kod yazılmayacak', null, 90], ['task', 'Aranacak kişi', 'Dışarıdan Biri', 95]), names);
  assert.deepEqual(n.items.map(i => [i.who, i.name]), [['1', null], ['me', null], [null, null], [null, 'Dışarıdan Biri']]);
  n = amend(n, { id: 1, text: 'Raporu ve sunumu hazırlamak' });
  n = amend(n, { id: 2, deleted: true });
  n = amend(n, { add: 'task', text: 'Müşteriyi aramak' });
  n = amend(n, { id: 3, who: 'me' });
  const again = merge(
      n, found(['task', 'Raporu hazırlamak', 'Konuşmacı 2', 32], ['task', 'Sunucuyu taşımak', 'Ben', 61], ['task', 'Yeni iş', 'Ben', 200]), names,
    ),
    view = shown(again, { ...names, 1: 'Ayşe' });
  // a new name reaches the summary
  assert.deepEqual(view.items.filter(i => i.kind === 'task').map(i => i.text).sort(), ['Müşteriyi aramak', 'Raporu ve sunumu hazırlamak', 'Yeni iş']);
  assert.equal(view.overview, 'Ayşe raporu anlattı.');
  assert.equal(view.items.find(i => /Raporu/.test(i.text)).name, 'Ayşe');
  assert.equal(new Set(again.items.map(i => i.id)).size, again.items.length);
  assert.equal(merge(amend(n, { overview: 'Benim özetim.' }), found(), names).overview, 'Benim özetim.');
  const told = merge(null, { ...found(), topics: [{ at: 65, text: 'Konuşmacı 2 raporu anlattı.' }] }, names);
  assert.match(notesMarkdown('X', shown(told, { ...names, 1: 'Ayşe' }), 'tr'), /## Konuşulanlar\n- Ayşe raporu anlattı \[00:01:05\]/);
  const md = notesMarkdown('X', view, 'tr');
  assert.match(md, /- \*\*Ayşe:\*\* Raporu ve sunumu hazırlamak \(25 Aralık\) \[00:00:30\]/);
  assert.equal(md.match(/^## /gm).length, 4);
});
test('a draft for one person holds only their tasks, and is safe HTML', () => {
  const view = {
      overview: 'Kısa.',
      items: [
        { kind: 'task', text: 'Rapor <b>', name: 'Ayşe', due: '2026-12-25', said: '' }, { kind: 'task', text: 'Sunum', name: null, due: null, said: 'yakında' },
        { kind: 'decision', text: 'Kod yok' },
      ],
    },
    all = draft({ title: 'Portal toplantısı', view, lang: 'tr' }),
    one = draft({ title: 'Portal toplantısı', view, lang: 'tr', owner: 'Ayşe' });
  assert.match(
    all.text, /Portal toplantısının notları[\s\S]*Kararlar\r\n- Kod yok[\s\S]*- Ayşe: Rapor <b> \(25 Aralık\)\r\n- Sahibi belli değil: Sunum \(yakında\)/,
  );
  assert.match(all.html, /Rapor &lt;b&gt;/);
  assert.ok(!one.text.includes('Sunum') && !one.text.includes('Kod yok') && one.text.includes('Ayşe için'));
  assert.ok(!draft({ title: 'X', view, lang: 'tr', bare: true }).text.includes('Merhaba'));
});

test('live work: starts late, follows the recording, rests on strain, gives up when it must', async () => {
  let t = 0, memory = 16 * 2 ** 30, power = true;
  const posts = [], engines = [], start = o => {
      let bad;
      const e = { done: new Promise((_, r) => { bad = r; }), post: m => posts.push(m), stop: () => { e.stopped = true; }, fail: m => bad(new Error(m)), o };
      engines.push(e);
      return e;
    }, states = [];
  const live = goLive({ start, samples: () => t * 16, power: () => power, now: () => t, free: () => memory, onChange: s => states.push(s) });
  live.tick();
  assert.equal(engines.length, 0);
  t = 9000;
  live.tick();
  assert.equal(engines.length, 1);
  assert.deepEqual(posts.at(-1), { written: 144000 });
  engines[0].o.onState({ written: 7 });
  assert.deepEqual(live.state(), { at: 7, later: false });
  assert.equal(live.strain(), true);
  assert.equal(live.strain(), false); // it rests already, so something else has to give way
  assert.ok(posts.some(p => p.pause === true));
  t = 75000;
  live.tick();
  assert.ok(posts.slice(-2).some(p => p.pause === false));
  power = false;
  live.tick();
  assert.ok(posts.slice(-2).some(p => p.pause === true));
  power = true;
  live.tick();
  engines[0].fail('x');
  await sleep(1);
  t = 90000;
  live.tick();
  assert.equal(engines.length, 2);
  memory = 2 ** 30;
  live.tick();
  assert.equal(engines[1].stopped, true);
  assert.equal(live.state().later, true);
  assert.equal(live.finish(), null);
  t = 0;
  memory = 16 * 2 ** 30;
  const second = goLive({ start, samples: () => 1, now: () => t, free: () => memory });
  t = 9000;
  second.tick();
  const engine = second.finish();
  assert.equal(engine, engines.at(-1));
  assert.deepEqual(posts.at(-1), { pause: false, stay: false });
});
test('the disk: a word first, then no picture, at the very end no recording', async () => {
  let free = 50 * 2 ** 30;
  const said = [],
    watch = () => watchDisk({
      folder: '.', perHour: 2, space: async () => free, onLow: m => said.push(m), onNoPicture: first => said.push(first ? 'start' : 'picture'),
      onFull: () => said.push('full'),
    }),
    w = watch();
  await w.ready;
  for (const mb of [1800, 1700, 500, 400, 100, 50]) { free = mb * 2 ** 20; await w.look(); }
  assert.deepEqual(said, [35, 'picture', 'full']); w.stop();
  free = 800 * 2 ** 20;
  const other = watch();
  await other.ready; assert.equal(said.at(-1), 'start'); other.stop();
});
test('what is left to do is known after a crash', () => {
  const dir = tmp();
  assert.equal(left(dir), null);
  writeFile(dir, 'sound', 'x');
  assert.deepEqual(left(dir), ['transcript', 'summary', 'keep']);
  writeInfo(dir, { todo: ['summary', 'keep'] });
  assert.deepEqual(left(dir), ['summary', 'keep']);
  writeInfo(dir, { todo: [] });
  assert.equal(left(dir), null);
  fs.rmSync(dir, { recursive: true });
});

// ---- after the meeting ----

const { Jobs } = await import('../src/main/jobs.mjs');
const recording = info => {
  const dir = path.join(tmp(), 'X');
  fs.mkdirSync(dir);
  writeFile(dir, 'video', 'v');
  writeFile(dir, 'sound', 'pcm!');
  writeInfo(dir, { name: 'X', start: '2026-12-23T10:00:00', seconds: 60, ...info });
  return dir;
};
const result = {
  phrases: [{ c: 0, who: 'me', start: 1, end: 2, text: 'Merhaba.' }, { c: 1, who: 0, start: 3, end: 4, text: 'Servis yeri açık.' }],
  prints: { me: [0, 1], 0: [1, 0] }, alone: 90,
};
function office(answers, more = {}) {
  const calls = [],
    settings = { summary: true, lang: 'tr', speech: 'tr', terms: 'KVKK', spellings: [{ from: 'servis yeri', to: 'ServiceLayer' }] },
    o = { learned: [], voices: [{ name: 'Ayşe', print: [1, 0], heard: 1 }], busy: false, named: d => d };
  const engine = (task, job, options) => {
    let end;
    const e = { task, job, options, stop: () => end.reject(new Error('stopped')), done: new Promise((resolve, reject) => { end = { resolve, reject }; }) };
    e.done.catch(() => {});
    calls.push(e);
    const a = answers.shift();
    if (a) setTimeout(() => (a instanceof Error ? end.reject(a) : end.resolve(a)));
    return e;
  };
  const jobs = new Jobs({
    settings: () => settings, busy: () => o.busy, names: () => ({ me: 'Ben', others: 'Karşı taraf', speaker: 'Konuşmacı', room: 'Odadaki' }),
    voices: () => o.voices, engine,
    sound: { keep: async d => {
      writeFile(d, 'kept', 'small');
      fs.rmSync(fileOf(d, 'sound'));
    }, restore: async d => writeFile(d, 'sound', 'again') },
    onChange() {}, onLost() {}, onNamed: d => o.named(d), learn: p => o.learned.push(p), free: () => 2 ** 40, ...more,
  });
  return Object.assign(o, { jobs, calls, settings, rest: async () => { for (let i = 0; i < 400 && (jobs.now || jobs.queue.length); i++) await sleep(10); } });
}
const quiet = async fn => { const { error } = console; console.error = () => {}; try { await fn(); } finally { console.error = error; } };

test('sound becomes transcript, summary and a small file; known voices and spellings are used, chat is included', async () => {
  const dir = recording(), o = office([result, found(['task', 'Bakmak', 'Ayşe', 3])]);
  writeJson(dir, 'talk', [{ at: new Date('2026-12-23T10:00:02').toISOString(), who: 'Can', text: 'Link burada' }]);
  o.jobs.add(dir);
  await o.rest();
  const md = fs.readFileSync(fileOf(dir, 'transcript'), 'utf8');
  assert.match(md, /Ayşe:\*\* ServiceLayer açık\./);
  assert.match(fs.readFileSync(fileOf(dir, 'summary'), 'utf8'), /\*\*Ayşe:\*\* Bakmak/);
  assert.ok(has(dir, 'kept') && !has(dir, 'sound'));
  assert.equal(left(dir), null);
  assert.deepEqual(o.calls.map(c => c.task), ['transcribe', 'summarize']);
  assert.deepEqual(o.calls[1].job.lines.map(l => [l.who, Boolean(l.chat)]), [['Ben', false], ['Can', true], ['Ayşe', false]]);
  assert.match(o.calls[0].job.terms, /KVKK, ServiceLayer, Ayşe, X/);
  assert.deepEqual(o.learned, [[0, 1]]);
});
test('made again: the sound comes back, corrections and changed tasks stay', async () => {
  const dir = recording(), o = office([result, found(['task', 'Bakmak', 'Ayşe', 3])]), { change, view } = await import('../src/main/record.mjs');
  o.jobs.add(dir);
  await o.rest();
  change(dir, { edit: { op: 'text', c: 0, start: 1, end: 2, was: 'me', old: 'Merhaba.', text: 'Selam.' } }, 'tr');
  change(dir, { notes: { id: 1, text: 'Sunucuya bakmak' } }, 'tr');
  assert.equal(view(dir).notes.stale, true);
  const second = office([result, found(['task', 'Bakmak', 'Ayşe', 3])]);
  second.jobs.add(dir, ['restore', 'transcript', 'summary', 'keep']);
  await second.rest();
  const v = view(dir);
  assert.equal(v.lines[0].text, 'Selam.');
  assert.deepEqual(v.notes.items.map(i => i.text), ['Sunucuya bakmak']);
  assert.equal(v.notes.stale, false);
});
test('the engine that listened live gives the transcript; name and folder follow', async () => {
  const dir = recording(), o = office([found()]), live = { done: Promise.resolve(result), stop() {}, post() {} }, to = path.join(path.dirname(dir), 'Y');
  o.named = async d => { for (let i = 0; d !== to; i++) try { fs.renameSync(d, to); break; } catch (e) { if (i > 20) throw e; await sleep(100); } return to; };
  o.jobs.add(dir, undefined, live, sleep(30).then(() => writeInfo(dir, { people: ['Can Er'] })));
  await o.rest();
  assert.deepEqual(o.calls.map(c => c.task), ['summarize']);
  assert.ok(has(to, 'summary') && has(to, 'kept') && !fs.existsSync(dir));
  assert.ok(o.calls[0].job.people.includes('Can Er'));
});
test('a recording is deleted in the middle of its job: the model stops, nothing is written, the next one goes on', async () => {
  const dir = recording(), next = recording(), waiting = recording(), o = office([]);
  for (const d of [dir, next, waiting]) o.jobs.add(d);
  await sleep(20);
  await o.jobs.drop(waiting);
  await o.jobs.drop(dir);
  assert.ok(!o.jobs.touches(dir) && !o.jobs.touches(waiting) && o.jobs.touches(next));
  await assert.rejects(o.calls[0].done, /stopped/);
  const { error } = JSON.parse(fs.readFileSync(fileOf(dir, 'info'), 'utf8'));
  assert.ok(!error && !has(dir, 'transcript'));
  await sleep(20);
  assert.deepEqual(o.calls.map(c => c.task), ['transcribe', 'transcribe']); // no second try on the processor
  await o.jobs.drop(next);
  assert.equal(o.jobs.now, null);
});
test('graphics fail: the processor does it. Everything fails: the error is kept and the sound too', () => quiet(async () => {
  const dir = recording(), o = office([new Error('gpu'), result, found()]);
  o.jobs.add(dir);
  await o.rest();
  assert.deepEqual(o.calls.map(c => c.job.device), [undefined, 'CPU', undefined]);
  assert.equal(readInfo(dir).error, null);
  const bad = recording(), p = office([new Error('a'), new Error('b')]);
  p.jobs.add(bad);
  await p.rest();
  assert.equal(readInfo(bad).error, 'b');
  assert.ok(has(bad, 'sound'));
  assert.deepEqual(left(bad), ['transcript', 'summary', 'keep']);
}));
test('a meeting that begins stops the model; it goes on afterwards, and closing the app is no failed try', async () => {
  const dir = recording(), o = office([null, result, found()]);
  o.jobs.add(dir);
  await sleep(30);
  o.busy = true;
  await sleep(1100);
  assert.equal(o.calls.length, 1);
  o.busy = false;
  await sleep(1200);
  await o.rest();
  assert.deepEqual(o.calls.map(c => c.job.device), [undefined, undefined, undefined]);
  assert.ok(has(dir, 'summary'));
  const other = recording(), p = office([null]);
  p.jobs.add(other);
  await sleep(30);
  p.jobs.quit();
  await sleep(10);
  assert.equal(readInfo(other).tries, 0);
  assert.equal(readInfo(other).error, undefined);
  assert.deepEqual(left(other), ['transcript', 'summary', 'keep']);
});
test('an engine from the meeting moves the bar too, and gives way to the next recording', async () => {
  const dir = recording(), o = office([result, found()]), heard = [];
  let stop;
  const running = { done: new Promise((_, no) => { stop = () => no(new Error('stopped')); }), post() {}, stop: () => stop(), listen: x => heard.push(x) };
  o.jobs.add(dir, undefined, running);
  await sleep(30);
  heard[0].onProgress({ at: 0.5, next: 0.6, ms: 1000 });
  assert.ok(o.jobs.now.progress >= 0.5);
  o.busy = true;
  await sleep(1100);
  assert.equal(o.calls.length, 0);
  o.busy = false;
  await sleep(1200);
  await o.rest();
  assert.deepEqual(o.calls.map(c => c.task), ['transcribe', 'summarize']);
  assert.ok(has(dir, 'summary'));
});
test('a meeting nobody records holds nothing up: the transcript goes on, away from the graphics chip', async () => {
  const dir = recording(), o = office([result, found()], { calm: () => true });
  o.jobs.add(dir);
  await o.rest();
  assert.deepEqual(o.calls.map(c => [c.task, c.job.device, c.job.stay]), [['transcribe', 'CPU', true], ['summarize', undefined, undefined]]);
  assert.ok(has(dir, 'summary'));
});
test('the bar moves between two messages, never jumps past the next one and never goes back', async () => {
  const n = { progress: 0.2, next: 0.4, ms: 1000, told: 0 }, at = [0, 200, 500, 900, 2000, 60000].map(t => along(n, t));
  assert.equal(at[0], 0.2);
  assert.ok(at.every((v, i) => !i || v > at[i - 1]));
  assert.ok(at.at(-1) < 0.4 + 1e-9);
  assert.equal(along({ progress: 0.5 }, 1e6), 0.5);
  const dir = recording(), o = office([null]);
  o.jobs.add(dir);
  await sleep(30);
  const say = o.calls[0].options.onProgress, now = () => o.jobs.now.progress;
  say({ at: 0.3, next: 0.5, ms: 1000 });
  const first = now();
  say({ at: 0.1, next: 0.2, ms: 1000 });
  assert.ok(first >= 0.3 && now() >= first);
  say({ at: 1, next: 1, ms: 0 });
  assert.equal(now(), 1);
  o.jobs.quit();
});
test('short memory: a model waits for room, and is ended before the computer runs out', async () => {
  let free = 8e9;
  const dir = recording(), o = office([null, result, found()], { free: () => free });
  o.jobs.add(dir);
  await sleep(30);
  assert.equal(o.calls.length, 1);
  free = 5e8;
  await sleep(1100);
  assert.ok(o.jobs.now.short);
  assert.equal(o.calls.length, 1);
  free = 9e9;
  await sleep(1100);
  await o.rest();
  assert.deepEqual(o.calls.map(c => c.task), ['transcribe', 'transcribe', 'summarize']);
  assert.equal(readInfo(dir).error, null);
  assert.ok(has(dir, 'summary'));
});
test('how sure a sentence is goes along to the summary, until the user corrects it', async () => {
  const { corrected } = await import('../src/main/corrections.mjs'),
    machine = {
      names: { 0: 'Can' },
      phrases: [{ c: 1, who: '0', start: 0, end: 2, text: 'Sunmu hazrlar', sure: 0.4 }, { c: 1, who: '0', start: 3, end: 5, text: 'Tamam.' }],
    };
  assert.equal(corrected(machine).phrases[0].sure, 0.4);
  assert.ok(!('sure' in corrected(machine).phrases[1]));
  assert.ok(!('sure' in corrected(machine, [{ op: 'text', c: 1, start: 0, end: 2, text: 'Sunumu hazırlar' }]).phrases[0]));
});
test('a correction made while the summary is written is not lost', async () => {
  const dir = recording(), o = office([result, null]), { change, undo, view } = await import('../src/main/record.mjs');
  o.jobs.add(dir);
  await sleep(60);
  assert.equal(o.jobs.now.step, 'summary');
  assert.ok(o.jobs.settled(dir));
  change(dir, { edit: { op: 'name', who: '0', name: 'Zeynep' } }, 'tr');
  assert.equal(view(dir).people.find(p => p.who === '0').name, 'Zeynep');
  o.jobs.quit();
  undo(dir, 'tr');
  assert.equal(view(dir).people.find(p => p.who === '0').name, 'Ayşe');
});

test('a transcript made again: corrections survive another speaker and a joined sentence, voices are matched surest first', () => {
  const say = (who, start, end, text) => ({ c: 1, who, start, end, text }),
    before = { phrases: [say('0', 0, 2, 'servis leyır hazır'), say('0', 2, 4, 'yarın bakarız')], names: { 0: 'A', 1: 'B' }, prints: { 0: [1, 0, 0] } };
  const edits = [
    { op: 'text', c: 1, start: 0, end: 2, was: '0', old: 'servis leyır hazır', text: 'ServiceLayer hazır' },
    { op: 'text', c: 1, start: 2, end: 4, was: '0', old: 'yarın bakarız', text: 'cuma bakarız' },
  ];
  const other = { ...before, phrases: before.phrases.map(p => ({ ...p, who: '1' })), prints: { 1: [0, 1, 0] } },
    joined = { ...before, phrases: [say('0', 0, 4, 'servis leyır hazır yarın bakarız')] },
    text = m => corrected(m, carry(before, edits, m)).phrases.map(p => p.text).join(' ');
  assert.equal(text(other), 'ServiceLayer hazır cuma bakarız'); assert.equal(text(joined), 'ServiceLayer hazır cuma bakarız');
  assert.deepEqual(sameVoices({ prints: { 0: [0.6, 0.8], 1: [0, 1] } }, { prints: { 0: [0, 1], 1: [1, 0.1] } }), { me: 'me', 1: '0', 0: '1' });
});

test('what is on the screen during a meeting: the draft gives way to the sentences that were written', () => {
  const s = spoken({ most: 3 }), w = (c, start, text) => ({ c, start, end: start + 0.4, text });
  s.draft({ words: [w(1, 0, 'açtı'), w(1, 0.5, 'ama')], open: [w(0, 3, 'tamam')] });
  assert.deepEqual(s.lines(), [{ c: 1, text: '', draft: 'açtı ama' }, { c: 0, text: '', draft: 'tamam' }]);
  s.whisper({ reached: 2, said: [w(1, 0, 'Açtı'), w(1, 0.5, 'ama.'), w(0, 0.4, 'Hı.')] });
  assert.deepEqual(s.lines(), [{ c: 1, text: 'Açtı ama.', draft: '' }, { c: 0, text: 'Hı.', draft: 'tamam' }]);
  s.draft({ words: [w(0, 3, 'tamam')], open: [w(1, 5, 'süper')] });
  assert.deepEqual(s.lines().at(-1), { c: 1, text: '', draft: 'süper' });
  for (let i = 6; i < 12; i++) s.draft({ words: [w(i % 2, i, 'a')], open: [] });
  assert.equal(s.lines().length, 3);
  s.clear();
  assert.ok(s.lines().every(l => !l.draft));
});
