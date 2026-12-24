import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cleanFound, fromLines } from '../src/claude/found.mjs';
import { findClaude, isLinked, makeExtension, profilesIn, requestLink, take, takeAll, watchFolder } from '../src/main/claude.mjs';
import { change, load, view, writeTexts } from '../src/main/record.mjs';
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
  assert.equal(fromLines({ overview: 'o', items: [{ kind: 'task', text: 't', line: 9, due: 'cuma' }] }, [{ at: 1 }]).problems.length, 2);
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
  assert.equal(by(3).result.tools.length, 3);
  assert.match(text(4), /Haftalık 24\.12\.2026 \| Haftalık/);
  assert.match(text(5), /\[1\] 00:00:02 Ayşe: Raporu cuma günü gönderirim\./);
  assert.match(text(5), /2026-12-24, Thursday/);
  assert.equal(by(6).result.isError, true);
  assert.match(text(7), /no line 7/);
  assert.equal(by(8).result.isError, undefined);
  assert.deepEqual(fs.readdirSync(root), [id]);
  assert.deepEqual(takeAll(root, 'tr', () => true), []); assert.deepEqual(takeAll(root, 'tr', () => false), [dir]); // not while something else writes there
  const { notes } = view(dir);
  assert.equal(notes.by, 'claude');
  assert.equal(notes.stale, false);
  assert.equal(notes.items[0].who, '0');
  assert.equal(notes.items[0].due, '2026-12-25');
  assert.ok(readInfo(dir).claude);
  assert.equal(fs.existsSync(path.join(dir, 'veri', 'claude.json')), false);
  assert.match(fs.readFileSync(path.join(dir, 'özet.md'), 'utf8'), /hata yapabilir/);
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

test('the extension file holds what Claude needs, and the link only names the meeting', async () => {
  const dir = tmp(), file = await makeExtension(dir, { NOTAL_FOLDER: 'C:\\Kayıtlar', NOTAL_SETTINGS: 'x' }), out = tmp();
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', file, '-C', out]);
  assert.deepEqual(fs.readdirSync(out).sort(), ['found.mjs', 'manifest.json', 'notal.png', 'server.mjs']);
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
    put = (dir, name) => {
      const d = path.join(dir, 'Claude Extensions', 'local.x');
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify({ name }));
    };
  assert.deepEqual(profilesIn([
    `"${exe}" --user-data-dir="C:\\a b\\work"`, `"${exe}" "--user-data-dir=C:\\c d"`, `"${exe}" --user-data-dir=C:\\e --x`,
    `"${exe}" --type=gpu-process --user-data-dir="C:\\no"`, `"${exe}"`, 'C:\\x\\claude-code\\claude.exe --user-data-dir=C:\\no', '',
  ]), ['C:\\a b\\work', 'C:\\c d', 'C:\\e', null]);
  const { LOCALAPPDATA, APPDATA } = process.env;
  process.env.LOCALAPPDATA = process.env.APPDATA = root; // not the real one of this computer
  assert.equal(isLinked(at), false); put(at, 'something else'); assert.equal(isLinked(at), false);
  assert.deepEqual(await findClaude(null, async () => [at]), { at, linked: false }); put(other, 'notal'); assert.equal(isLinked(other), true);
  assert.deepEqual(await findClaude(other, async () => [at]), { at: other, linked: true });
  assert.deepEqual(await findClaude(null, async () => [at, other]), { at: other, linked: true });
  Object.assign(process.env, { LOCALAPPDATA, APPDATA }); fs.rmSync(root, { recursive: true });
});
