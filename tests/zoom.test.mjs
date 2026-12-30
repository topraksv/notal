import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { collector, readItem, readSaved } from '../src/meeting/zoom.mjs';

const same = (item, who, text, clock) => assert.deepEqual(readItem(item), { who, text, clock });
test('the forms in which Zoom may show a message', () => {
  same({ texts: ['Ali Veli to Everyone', '10:32', 'Merhaba, başlayalım'] }, 'Ali Veli', 'Merhaba, başlayalım', 37920);
  same({ texts: ['Ali Veli', 'to', 'Everyone', '2:05 PM', 'Reply', 'ok'] }, 'Ali Veli', 'ok', 50700);
  same({ texts: ['• ', 'Can', ' to ', 'You', '04:21', '👍'] }, 'Can', '👍', 15660);
  same({
    name: 'Ayşe Yılmaz to Everyone 04:21ReplyHerkese merhaba, başlıyoruz', texts: ['04:21', 'Herkese merhaba, başlıyoruz'],
  }, 'Ayşe Yılmaz', 'Herkese merhaba, başlıyoruz', 15660);
  same({ name: 'Ayşe Yılmaz to Everyone 04:21 Herkese merhaba, başlıyoruz', texts: [] }, 'Ayşe Yılmaz', 'Herkese merhaba, başlıyoruz', 15660);
  same({ name: 'Ali Veli to Everyone, 10:32 AM, saat 11:00 uygun mu: evet', texts: [] }, 'Ali Veli', 'saat 11:00 uygun mu: evet', 37920);
  same({ name: 'Ali Veli, link: https://ornek.com/a, 10:32', texts: [] }, 'Ali Veli', 'link: https://ornek.com/a', 37920);
  assert.equal(readItem({ name: 'Bugün', texts: ['Bugün'] }), null); assert.equal(readItem({ name: '', texts: [] }), null);
});
test('a corrected message replaces the old one, a row used again does not', () => {
  const now = new Date(2026, 11, 24, 10, 33, 20).getTime(),
    c = collector(now - 600000),
    say = (id, who, text, at = '10:32') => c.add({ id, texts: [`${who} to Everyone`, at, text] }, now);
  say('1', 'Ali', 'Doküman linki: a');
  say('1', 'Ali', 'Doküman linki: b');
  say('2', 'Ayşe', 'Olur');
  say('1', 'Can', 'Başka bir mesaj');
  say('9', 'Ayşe', 'Olur');
  say('3', 'Eski', 'Önceden', '09:10');
  assert.deepEqual(c.all().map(m => `${m.who}: ${m.text}`).sort(), ['Ali: Doküman linki: b', 'Ayşe: Olur', 'Can: Başka bir mesaj']);
});
test('a chat saved by Zoom', () => {
  const list = readSaved('10:05:33 From Ali Veli to Everyone:\n\tMerhaba\n\tikinci satır\n10:06:01\t From  Ayşe  to  Everyone : Tamam\n', '2026-12-24');
  assert.deepEqual(list.map(m => [m.who, m.text]), [['Ali Veli', 'Merhaba ikinci satır'], ['Ayşe', 'Tamam']]);
});

test('the two PowerShell helpers still start', { skip: process.platform !== 'win32' }, () => { // a mistake in their C# would only show in a meeting
  const run = (...args) => spawnSync('powershell.exe', ['-NoProfile', '-File', ...args], { encoding: 'utf8', timeout: 60000 }),
    policy = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Get-ExecutionPolicy'], { encoding: 'utf8' }).stdout.trim();
  if (/Restricted|AllSigned/.test(policy)) return;
  const chat = run('src/meeting/zoom-chat.ps1', '-Process', 'none', '-Rounds', '1', '-Every', '0');
  assert.equal(chat.stderr, ''); assert.equal(chat.status, 0);
  const windows = run('src/meeting/detector.ps1', '-Once');
  assert.equal(windows.stderr, ''); assert.ok(Array.isArray(JSON.parse(windows.stdout).windows));
});
test('the helper for a Mac still starts', { skip: process.platform !== 'darwin' }, () => {
  const { stdout, stderr, status } = spawnSync('osascript', ['-l', 'JavaScript', 'src/meeting/detector.js', 'once'], { encoding: 'utf8', timeout: 60000 }),
    { active, windows } = JSON.parse(stdout || '{}');
  assert.equal(stderr, ''); assert.equal(status, 0); assert.ok(Array.isArray(active) && Array.isArray(windows));
});
