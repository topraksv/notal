// npm run test:models: the real app with the real models. Two voices are added the way a user adds a file, and what is written about it is read.
// It needs the models (`npm run models`) and minutes, so `npm test` leaves it out and .github/workflows/models.yml runs it on Windows and on a Mac.
// --no-summary: without the largest model, for a computer that has no room for it.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileOf, inside, readInfo, readJson } from '../../src/main/library.mjs';
import { SUMMARY, missing } from '../../src/transcribe/models.mjs';
import { core } from '../../src/transcribe/runtime.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..'), SOUND = path.join(import.meta.dirname, 'iki ses.m4a'), summary = !process.argv.includes('--no-summary');
// Four sentences read by two people, from Google's FLEURS (validation, tr_tr; CC BY 4.0), trimmed, levelled and set one after another. Numbers as Whisper writes them.
const SAID = [
  ['one', 'BM ayriyeten, küresel ısınmadan etkilenen ülkelerin, küresel ısınmanın etkileriyle baş etmelerine yardımcı olacak bir fonu tamamlamayı ümit ediyor.'],
  ['two', 'Bilim, bu devasa karbon ekonomisinin, son 2 milyon yıldır insan evrimini destekleyen istikrarlı biyosfer durumunu bozduğunu gösteriyor.'],
  ['one', 'Kenan diyarında büyük ormanlar yoktu, bu sebeple odun aşırı derecede pahalıydı.'],
  ['two', "Auckland'ın 2 limanın ortasında olması nedeniyle birçok plaj var. En popüler olanları 3 bölgededir."],
];
const words = text => text.toLocaleLowerCase('tr').match(/[\p{L}\d]+/gu) ?? [];
// how much of what was said is there, in the same order
function kept(said, heard) {
  let row = Array(heard.length + 1).fill(0);
  for (const w of said) row = heard.reduce((next, h, i) => [...next, h === w ? row[i] + 1 : Math.max(row[i + 1], next[i])], [0]);
  return row.at(-1) / said.length;
}

const gone = missing().filter(f => summary || !f.name.startsWith(SUMMARY));
assert.deepEqual(gone.map(f => f.name), [], 'npm run models');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'notal-models-')), folder = path.join(home, 'kayıtlar'), profile = path.join(home, 'profil');
fs.mkdirSync(profile);
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ folder, summary, motion: false, toldTray: true }));

const began = Date.now(), say = text => console.log(`${Math.round((Date.now() - began) / 1000)} s  ${text}`);
const app = spawn(createRequire(import.meta.url)('electron'), [ROOT, `--user-data-dir=${profile}`, '--remote-debugging-port=0'], {
  env: { ...process.env, RECORDING_APP_TEST: '1' }, stdio: ['ignore', 'ignore', 'pipe'],
});
let over = null;
app.on('exit', code => { over = `the app ended with ${code}`; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill());
const log = () => { try { return fs.readFileSync(path.join(profile, 'algilama.log'), 'utf8').split('\n').filter(l => !/ mic=/.test(l)).join('\n'); } catch { return ''; } };

// The window, over the door Chromium keeps for its developer tools.
async function openWindow() {
  const port = await new Promise((done, bad) => {
    let text = '';
    app.stderr.on('data', d => { text += d; const at = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (at) done(at[1]); });
    app.on('exit', () => bad(new Error(`${over}\n${text}`)));
  });
  for (;;) {
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.url.endsWith('/index.html'));
    if (page) {
      const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let id = 0, gone = false;
      socket.onmessage = ({ data }) => { const { id: n, result, error } = JSON.parse(data); waiting.get(n)?.(error ?? result); waiting.delete(n); };
      socket.onclose = () => { gone = true; waiting.forEach(done => done({})); }; // the app has ended; the loop below says so
      await new Promise(done => { socket.onopen = done; });
      return (method, params = {}) => new Promise(done => { if (gone) return done({}); waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params })); });
    }
    await wait(200);
  }
}

try {
  const ask = await openWindow(), look = async expression => (await ask('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
  while (!over && !await look(`document.querySelector('#list')?.children.length`)) await wait(200);
  say('the window is open');
  say(['FULL_DEVICE_NAME', 'OPTIMIZATION_CAPABILITIES', 'INFERENCE_PRECISION_HINT'].map(k => core.getProperty('CPU', k)).join(' · ')); // a processor may count less exactly than another
  const { root } = await ask('DOM.getDocument'), { nodeId } = await ask('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
  await ask('DOM.setFileInputFiles', { nodeId, files: [SOUND] });

  let dir, told, shown;
  for (;;) {
    if (over) throw new Error(over);
    dir ??= inside(folder).map(d => path.join(folder, d))[0];
    const { error, todo } = dir ? readInfo(dir) : {};
    if (error) throw new Error(error);
    if (todo && !todo.length) break;
    told = await look(`document.querySelector('#list .item span')?.textContent || document.querySelector('#adding').textContent`) ?? '';
    if (told.replace(/\d+/g, '') !== shown) { shown = told.replace(/\d+/g, ''); say(told); }
    if (Date.now() - began > 60 * 60000) throw new Error('an hour is over');
    await wait(1000);
  }
  say('done');

  const read = f => fs.readFileSync(fileOf(dir, f), 'utf8'), transcript = read('transcript'), { phrases } = readJson(dir, 'machine');
  console.log(`\n${transcript}`);
  const said = SAID.flatMap(([, text]) => words(text)), share = kept(said, words(phrases.map(p => p.text).join(' ')));
  // of the words only one of the two said, how many stand under one name
  const only = name => { const other = new Set(SAID.filter(([n]) => n !== name).flatMap(([, text]) => words(text))); return new Set(SAID.filter(([n]) => n === name).flatMap(([, text]) => words(text)).filter(w => !other.has(w))); };
  const under = {};
  for (const [name, own] of [['one', only('one')], ['two', only('two')]])
    for (const p of phrases) (under[p.who] ??= { one: 0, two: 0 })[name] += words(p.text).filter(w => own.has(w)).length;
  const right = Object.values(under).reduce((n, u) => n + Math.max(u.one, u.two), 0) / Object.values(under).reduce((n, u) => n + u.one + u.two, 0);
  const second = readJson(dir, 'second', []), again = kept(said, words(second.map(w => w.text).join(' ')));
  console.log(`words ${Math.round(share * 100)}%, second hearing ${Math.round(again * 100)}%, right speaker ${Math.round(right * 100)}%`, under);
  assert.ok(share >= 0.85, 'the words of the conversation');
  assert.equal(new Set(Object.values(under).map(u => (u.one > u.two ? 'one' : 'two'))).size, 2, 'two speakers');
  assert.ok(right >= 0.9, 'each sentence under who said it');
  assert.ok(again >= 0.7, 'the second hearing');

  if (summary) {
    const notes = read('summary');
    console.log(`\n${notes}`);
    const part = title => notes.split(/^## /m).find(p => p.startsWith(title))?.slice(title.length).trim() ?? '';
    assert.ok(words(part('Özet')).length >= 6, 'the overview');
    assert.match(part('Konuşulanlar'), /^- .+ \[[\d:]+\]$/m, 'the topic'); // one: a piece of the talk is about three minutes long
    assert.match(notes, /ısınma|iklim|karbon|orman|plaj/i, 'what it was about');
  }
  // and the window shows it
  for (const [tab, text] of [['transcript', 'ormanlar'], ...(summary ? [['summary', '']] : [])]) {
    await look(`document.querySelector('#tab-${tab}').click()`);
    await wait(500);
    const page = await look(`document.querySelector('#sheet').innerText`);
    assert.ok(page?.trim() && page.includes(text), `the page of the ${tab}`);
  }
  if (process.env.CI) { // nobody's own clipboard is written over
    await look(`document.querySelector('#tab-transcript').click(); document.querySelector('#d-copy').click()`);
    await wait(1000);
    const copied = process.platform === 'win32'
      ? execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Raw'], { encoding: 'utf8' })
      : execFileSync('pbpaste', { encoding: 'utf8', env: { ...process.env, LANG: 'en_US.UTF-8' } });
    assert.match(copied, /^\[[\d:]+\] .*küresel/, 'the copied transcript');
  }
  console.log('\nIt works.');
} catch (e) { console.error(`\n${log()}`); process.exitCode = 1; console.error(e); }
finally {
  app.kill();
  while (!over) await wait(100);
  await fs.promises.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }).catch(() => {});
}
process.exit();
