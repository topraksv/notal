import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { VERSION, cleanFound, fromLines } from '../src/claude/found.mjs';
import { refused } from '../src/claude/heard.mjs';
import { findClaude, isLinked, makeExtension, profilesIn, requestLink, take, takeAll, watchFolder } from '../src/main/claude.mjs';
import { change, load, undo, view, writeTexts } from '../src/main/record.mjs';
import { carry } from '../src/main/corrections.mjs';
import { readInfo, writeInfo, writeJson } from '../src/main/library.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notal-test-'));
function meeting(root, id = 'Haftalık 24.12.2026') {
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true }); writeInfo(dir, { name: 'Haftalık', start: '2026-12-24T07:00:00.000Z', seconds: 60 });
  writeJson(dir, 'machine', {
    language: 'tr', names: { me: 'Ben', 0: 'Ayşe' }, prints: {},
    phrases: [
      { c: 1, who: '0', start: 2, end: 5, text: 'Raporu cuma günü gönderirim.' },
      { c: 0, who: 'me', start: 20, end: 24, text: 'Tamam, yayını pazartesi yapıyoruz.' },
    ],
  });
  writeJson(dir, 'edits', []); writeTexts(dir, 'tr');
  return dir;
}
// Talks to the extension the way the Claude app does.
const talk = (root, ...calls) => new Promise((done, fail) => {
  const p = spawn(process.execPath, [path.resolve('src/claude/server.mjs')], { env: { ...process.env, NOTAL_FOLDER: root, NOTAL_SETTINGS: '' } });
  let out = '';
  p.stdout.on('data', d => { out += d; });
  p.on('error', fail);
  p.on('close', () => done(out.trim().split('\n').map(l => JSON.parse(l))));
  p.stdin.end(calls.map((c, i) => `${JSON.stringify({ jsonrpc: '2.0', ...(c.method.startsWith('notifications/') ? {} : { id: i }), ...c })}\n`).join(''));
});
const call = (name, args) => ({ method: 'tools/call', params: { name, arguments: args } });

test('what Claude hands over is checked', () => {
  assert.equal(cleanFound({ items: 'x' }), null); assert.equal(cleanFound(null), null);
  const f = cleanFound({
    overview: ' a  b ',
    items: [
      { kind: 'task', text: 'x', at: 3, due: '2026-02-30' }, { kind: 'evil', text: 'x', at: 1 }, { kind: 'open', text: '', at: 1 },
      { kind: 'open', text: 'y', at: -1 },
    ],
    topics: [{ at: 1, text: 'k' }, { text: 'no time' }],
  });
  assert.deepEqual(f, { overview: 'a b', items: [{ kind: 'task', text: 'x', who: null, due: null, said: '', at: 3 }], topics: [{ at: 1, text: 'k' }] });
  assert.equal(fromLines({ overview: 'o', items: [{ kind: 'task', text: 't', line: 9, due: 'cuma' }] }, [{ n: 1, at: 1 }]).problems.length, 2);
});

test('the extension lists, reads and saves, and nothing outside the recordings', async () => {
  const root = tmp(),
    dir = meeting(root),
    id = path.basename(dir),
    good = {
      id, overview: 'Rapor konuşuldu.', topics: [{ line: 1, text: 'Rapor' }],
      items: [{ kind: 'task', text: 'Raporu göndermek', line: 1, who: 'Ayşe', due: '2026-12-25', said: 'cuma günü' }],
    };
  const r = await talk(root, {
    method: 'initialize', params: { protocolVersion: '2025-06-18' },
  }, { method: 'notifications/initialized' }, { method: 'server/discover' }, { method: 'tools/list' }, call('list_meetings', {}), call('read_meeting', { id: 'latest' }), call('read_meeting', { id: '../..' }), call('save_notes', { ...good, items: [{ ...good.items[0], line: 7 }] }), call('save_notes', good));
  const by = n => r.find(x => x.id === n), text = n => by(n).result.content[0].text;
  assert.equal(r.length, 8);
  assert.equal(by(0).result.protocolVersion, '2025-06-18');
  assert.equal(by(2).error.code, -32601);
  assert.equal(by(3).result.tools.length, 4);
  assert.match(text(4), /Haftalık 24\.12\.2026 \| Haftalık/);
  assert.match(text(5), /\[1\] 00:00:02 Ayşe: Raporu cuma günü gönderirim\./);
  assert.match(text(5), /2026-12-24, Thursday/);
  assert.equal(by(6).result.isError, true);
  assert.match(text(7), /no line 7/);
  assert.equal(by(8).result.isError, undefined);
  assert.deepEqual(fs.readdirSync(root), [id]);
  const told = { lang: 'tr', terms: '' };
  assert.deepEqual(takeAll(root, told, () => true), []); assert.deepEqual(takeAll(root, told, () => false), [dir]); // not while something else writes there
  const { notes } = view(dir);
  assert.equal(notes.by, 'claude');
  assert.equal(notes.stale, false);
  assert.equal(notes.items[0].who, '0');
  assert.equal(notes.items[0].due, '2026-12-25');
  assert.ok(readInfo(dir).claude);
  assert.equal(fs.existsSync(path.join(dir, 'veri', 'claude.json')), false);
  assert.match(fs.readFileSync(path.join(dir, 'özet.md'), 'utf8'), /hata yapabilir/);
});

// ---- corrections ----

test('a correction has to be something that was heard', () => {
  const line = { text: 'Servis yerini bu hafta sonu açacağız, iki sunucu yeter.', other: 'servis leyıra bu hafta sonuna taşıyacağız iki sunucu yeter' }, ok = (t, l = line) => refused(t, l, 'ServiceLayer');
  assert.equal(ok('ServiceLayer’a bu hafta sonu taşıyacağız, iki sunucu yeter.'), null);
  assert.equal(ok('Servis yerini bu hafta sonuna taşıyacağız, iki sunucu yeter.'), null); // a bit of each
  assert.match(ok('Toplantı yarın saat onda başlayacak, herkes katılsın.'), /does not sound/);
  assert.match(ok('Servis yerini bu hafta sonu açacağız, üç sunucu yeter.'), /number/);
  assert.match(ok('Servis yerini bu hafta sonu açmayacağız, iki sunucu yeter.'), /yes into a no/);
  assert.match(ok('Servis yerini bu hafta sonu açacağız, iki sunucu kovuldu.'), /kovuldu|does not sound/);
  assert.match(ok('  '), /emptied/);
  assert.match(ok(line.other, { ...line, hand: true }), /the user wrote/);
  // corrected before: it is still measured by what was heard at first
  assert.match(refused('Bambaşka bir cümle kuruldu burada şimdi.', { text: 'Bambaşka bir cümle kuruldu burada.', first: line.text }), /does not sound/);
});

test('a correction does not turn round what was said, and names and numbers stay', () => {
  for (const [was, now, other = '', terms = ''] of [
    ['Raporu yarın yapmak lazım.', 'Raporu yarın yapmamak lazım.'], ['Herkes toplantıya gelmeli.', 'Herkes toplantıya gelmemeli.'],
    ['Bu adım gerekli diye düşünüyorum.', 'Bu adım gereksiz diye düşünüyorum.'], ['Toplantıyı saat ikiye aldık.', 'Toplantıyı saat üçe aldık.'],
    ['Ayın beşinde canlıya çıkıyoruz.', 'Ayın birinde canlıya çıkıyoruz.'], ['We can ship it on Friday.', 'We can’t ship it on Friday.'],
    ['Ali yapmadı, Veli yaptı.', 'Ali yaptı, Veli yapmadı.'], ['Bunu o yapacak.', 'Bunu Zeynep yapacak.', '', 'Zeynep'],
    ['Ahmet raporu cuma günü müşteriye gönderecek, biz testleri tamamlayacağız.', 'Raporu cuma günü müşteriye gönderecek, biz testleri tamamlayacağız.'],
  ]) assert.ok(refused(now, { text: was, other }, terms), now);
  for (const [was, now, other = '', terms = ''] of [
    ['Servis leyır üzerinden gidiyor.', 'ServiceLayer üzerinden gidiyor.', '', 'ServiceLayer'], ['Data vörs tarafında tablo açtık.', 'Dataverse tarafında tablo açtık.'],
    ['Bildirim izinlerini açılışta soruyoruz.', 'Bildirim izinlerini açılışta sormuyoruz.', 'bildirim izinlerini açılışta sormuyoruz'],
    ['Bunu bunu bunu yarın yapalım.', 'Bunu yarın yapalım.', 'bunu yarın yapalım'], ['Mecbur bilmek zorundayız.', 'Mecbur binmek zorundayız.'],
    ['Evet abone ol, tamamdır yarın bakarız.', 'Evet, tamamdır yarın bakarız.', 'evet tamamdır yarın bakarız'],
  ]) assert.equal(refused(now, { text: was, other }, terms), null, now);
});

const second = [
  [1, 2.1, 'raporu'], [1, 2.6, 'salı'], [1, 3.4, 'gönü'], [1, 4, 'gönderirim'], [0, 20.2, 'tamam'], [0, 21, 'yayını'], [0, 22, 'pazartesi'], [0, 23, 'yapıyoruz'],
].map(([c, start, text]) => ({ c, start, end: start + 0.4, text }));

test('Claude sees both hearings, and what it corrects is checked twice, marked, and can be taken back', async () => {
  const root = tmp(), dir = meeting(root), id = path.basename(dir), fix = corrections => call('save_corrections', { id, corrections });
  writeJson(dir, 'second', second);
  writeJson(dir, 'talk', [{ at: '2026-12-24T07:00:10.000Z', who: 'Can', text: 'Link burada' }]);
  writeTexts(dir, 'tr');
  const r = await talk(root, call('read_meeting', { id }), fix([
    { line: 1, text: 'Raporu salı günü gönderirim.' }, { line: 2, text: 'Tamam, yayını iptal ettik arkadaşlar.' }, { line: 3, text: 'Link' }, { line: 9, text: 'x' },
    { line: 2, text: 'Tamam, yayını pazartesi yapıyoruz.' },
  ]));
  const [seen, said] = r.map(x => x.result.content[0].text);
  assert.match(seen, /\[1\] 00:00:02 Ayşe: Raporu cuma günü gönderirim\.\n {2}~ raporu salı gönü gönderirim\n\[3\] 00:00:10 Can \(chat\): Link burada\n\[2\]/);
  assert.ok(!/~ tamam/.test(seen)); // both heard the same
  assert.match(said, /^Handed 1 corrections to Notal, which checks them once more\. Refused:\nline 2: .*\nline 3: it was typed.*\nline 9: there is no such line\nline 2: nothing changed/);
  // the file could come from anywhere: what does not fit is left out
  const { fixes } = JSON.parse(fs.readFileSync(path.join(dir, 'veri', 'claude-düzeltme.json'), 'utf8'));
  writeJson(dir, 'fixes', { fixes: [...fixes, { n: 2, old: 'Tamam, yayını pazartesi yapıyoruz.', text: 'Yayın iptal, herkes kovuldu.' }, null, { n: 1, old: 'eski', text: 'y' }] });
  assert.deepEqual(takeAll(root, { lang: 'tr' }, () => false), [dir]);
  let v = view(dir);
  assert.deepEqual(v.lines.map(l => l.text), ['Raporu salı günü gönderirim.', 'Tamam, yayını pazartesi yapıyoruz.']);
  assert.equal(v.fixed, 1);
  assert.equal(v.lines[0].parts[0].fixed, 'Raporu cuma günü gönderirim.');
  assert.ok(!v.lines[0].edited && readInfo(dir).fixed);
  // all of them back at once, and forth again
  change(dir, { unfix: true }, 'tr');
  assert.equal(view(dir).fixed, 0);
  undo(dir, 'tr');
  // one of them back: from then on the line is the user's
  const { start, end, text, fixed } = view(dir).lines[0].parts[0];
  change(dir, { edit: { op: 'text', by: 'back', c: 1, start, end, was: '0', old: text, text: fixed } }, 'tr');
  v = view(dir);
  assert.equal(v.lines[0].text, 'Raporu cuma günü gönderirim.');
  assert.ok(!v.lines[0].edited && v.fixed === 0);
  writeTexts(dir, 'tr');
  assert.equal(view(dir).once, false);
  assert.match((await talk(root, fix([{ line: 1, text: 'Raporu salı günü gönderirim.' }])))[0].result.content[0].text, /line 1: the user wrote this line/);
  // a transcript made anew begins without Claude's corrections
  const { machine, edits } = load(dir), own = { op: 'text', c: 0, start: 20, end: 24, was: 'me', old: 'Tamam, yayını pazartesi yapıyoruz.', text: 'Tamam.' };
  assert.deepEqual(carry(machine, [...edits, own], machine).map(e => e.text), ['Tamam.']);
});

test('corrections and notes that come together: the notes are up to date, and several calls add up', async () => {
  const root = tmp(), dir = meeting(root), id = path.basename(dir);
  writeJson(dir, 'second', second);
  writeTexts(dir, 'tr');
  await talk(root, call('save_corrections', { id, corrections: [{ line: 1, text: 'Raporu salı günü gönderirim.' }] }), call('save_corrections', { id, corrections: [{ line: 2, text: 'Tamam yayını pazartesi yapıyoruz' }] }), call('save_notes', { id, overview: 'Rapor konuşuldu.', topics: [], items: [{ kind: 'task', text: 'Raporu göndermek', line: 1, who: 'Ayşe' }] }));
  assert.deepEqual(takeAll(root, { lang: 'tr' }, () => false), [dir]);
  const v = view(dir);
  assert.equal(v.fixed, 2);
  assert.ok(v.notes.by === 'claude' && !v.notes.stale);
});

test('a transcript of an earlier Notal can be read and summarised, not corrected', async () => {
  const root = tmp(), dir = meeting(root), id = path.basename(dir);
  fs.rmSync(path.join(dir, 'veri', 'satırlar.json'));
  const r = await talk(root, call('read_meeting', { id }), call('save_corrections', { id, corrections: [{ line: 1, text: 'x' }] }));
  assert.match(r[0].result.content[0].text, /\[2\] 00:00:20 Ben: Tamam/);
  assert.ok(r[1].result.isError);
});

test('a second summary by Claude keeps what the user changed', () => {
  const dir = meeting(tmp()),
    found = {
      overview: 'o', items: [{ kind: 'task', text: 'Raporu göndermek', who: 'Ayşe', at: 2 }, { kind: 'decision', text: 'Yayın pazartesi yapılacak', at: 20 }],
      topics: [],
    };
  writeJson(dir, 'claude', found);
  assert.equal(take(dir, 'tr'), true);
  const [task, decision] = load(dir).notes.items;
  change(dir, { notes: { id: task.id, text: 'Satış raporunu göndermek' } }, 'tr');
  change(dir, { notes: { id: decision.id, deleted: true } }, 'tr');
  writeJson(dir, 'claude', found);
  take(dir, 'tr');
  assert.deepEqual(view(dir).notes.items.map(i => i.text), ['Satış raporunu göndermek']);
  assert.equal(load(dir).notes.by, 'claude');
  // half a file changes nothing
  fs.writeFileSync(path.join(dir, 'veri', 'claude.json'), '{"items":'); assert.equal(take(dir, 'tr'), false); assert.equal(view(dir).notes.items.length, 1);
});

test('the folder is watched from the first day on, before there is a recording', async () => {
  const root = path.join(tmp(), 'yeni', 'Kayıtlar');
  let stop;
  const heard = new Promise((done, fail) => { stop = watchFolder(root, done); setTimeout(() => fail(new Error('not heard')), 5000).unref(); });
  try { const dir = meeting(root); writeJson(dir, 'claude', { overview: 'o', items: [], topics: [] }); await heard; } finally { stop(); }
});

test('the extension file holds what Claude needs, and the link only names the meeting', async () => { // packed and unpacked with the system's own tar
  const dir = tmp(), file = await makeExtension(dir, { NOTAL_FOLDER: 'C:\\Kayıtlar', NOTAL_SETTINGS: 'x' }), out = tmp();
  assert.equal(fs.readFileSync(file).toString('latin1', 0, 2), 'PK'); // a zip, whatever its name
  execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', file, '-C', out]);
  assert.deepEqual(fs.readdirSync(out).sort(), ['found.mjs', 'heard.mjs', 'manifest.json', 'notal.png', 'server.mjs']);
  const r = execFileSync(process.execPath, [path.join(out, 'server.mjs')], { input: '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', encoding: 'utf8' });
  assert.match(r, /"result":\{\}/); // it runs with nothing but its own files
  const m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  assert.equal(m.server.mcp_config.env.NOTAL_FOLDER, 'C:\\Kayıtlar');
  assert.deepEqual(fs.readdirSync(dir), ['Notal.mcpb']);
  const link = new URL(requestLink('Haftalık & "x" 24.12.2026', 'tr'));
  assert.equal(link.protocol, 'claude:');
  assert.match(link.searchParams.get('q'), /“Haftalık & "x" 24\.12\.2026”/);
});
test('the Claude app is found with the profile the user works with', async () => {
  const exe = 'C:\\Program Files\\WindowsApps\\Claude_1_x64__y\\app\\Claude.exe',
    root = tmp(),
    at = path.join(root, 'work'),
    other = path.join(root, 'home'),
    put = (dir, name, version = VERSION) => {
      const d = path.join(dir, 'Claude Extensions', 'local.x');
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify({ name, version }));
    };
  assert.deepEqual(profilesIn([
    `"${exe}" --user-data-dir="C:\\a b\\work"`, `"${exe}" "--user-data-dir=C:\\c d"`, `"${exe}" --user-data-dir=C:\\e --x`,
    `"${exe}" --type=gpu-process --user-data-dir="C:\\no"`, `"${exe}"`, 'C:\\x\\claude-code\\claude.exe --user-data-dir=C:\\no', '',
  ]), ['C:\\a b\\work', 'C:\\c d', 'C:\\e', null]);
  const { LOCALAPPDATA, APPDATA, HOME } = process.env;
  process.env.LOCALAPPDATA = process.env.APPDATA = process.env.HOME = root; // not the real one of this computer
  assert.equal(isLinked(at), false); put(at, 'something else'); assert.equal(isLinked(at), false);
  const none = { linked: false, outdated: false }, here = { linked: true, outdated: false };
  assert.deepEqual(await findClaude(null, async () => [at]), { at, ...none });
  put(other, 'notal', '1.0.0'); // from an earlier Notal: known, but to be installed once more
  assert.deepEqual(await findClaude(null, async () => [at, other]), { at: other, linked: false, outdated: true });
  put(other, 'notal');
  assert.equal(isLinked(other), true);
  assert.deepEqual(await findClaude(other, async () => [at]), { at: other, ...here });
  assert.deepEqual(await findClaude(null, async () => [at, other]), { at: other, ...here });
  Object.assign(process.env, { LOCALAPPDATA, APPDATA, HOME }); fs.rmSync(root, { recursive: true });
});
