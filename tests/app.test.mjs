import test from 'node:test'; import assert from 'node:assert/strict';
import { once } from 'node:events'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { Worker } from 'node:worker_threads';
import { MeetingTracker, bestWindow, calendarName, meetingName, meetingOpen, windowScore } from '../src/meeting/tracker.mjs';
import { clearBroken, importFile } from '../src/main/import.mjs';
import { toSpeechRate } from '../src/window/resample.mjs';
import {
  FILES, createMeetingFolder, expired, folderName, listRecordings, recordingDir, renameMeetingFolder, replaceFile, unfinished,
  writeInfo,
} from '../src/main/library.mjs';
import { box, codec, shape, videoBitrate } from '../src/shared/quality.mjs';
import { TERMS, cleanSettings, loadSettings, saveSettings } from '../src/main/settings.mjs';

const win = (app, title, extra = {}) => ({ app, title, cls: '', hwnd: title.length, w: 1200, h: 800, min: false, ...extra });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'recording-app-'));
const types = events => events.map(e => `${e.type} ${e.app}`);

test('ends seconds after the meeting window and the microphone are gone', () => {
  const t = new MeetingTracker();
  assert.deepEqual(types(t.update(['zoom'], ['zoom'], 0)), ['start zoom']);
  assert.deepEqual(t.update([], [], 1000), []);
  assert.deepEqual(types(t.update([], [], 3000)), ['end zoom']); assert.equal(t.isLive('zoom'), false);
});
test('a headset change does not end the meeting while its window is open', () => {
  const t = new MeetingTracker();
  t.update(['zoom'], ['zoom'], 0);
  assert.deepEqual(t.update([], ['zoom'], 9000), []); assert.deepEqual(t.update(['zoom'], ['zoom'], 9500), []);
  assert.deepEqual(t.update([], ['zoom'], 69000), []); assert.deepEqual(types(t.update([], ['zoom'], 69500)), ['end zoom']);
});
test('ends when the window closes even if the app keeps the microphone, and does not ask again', () => {
  const t = new MeetingTracker();
  t.update(['teams'], ['teams'], 0);
  assert.deepEqual(types(t.update(['teams'], [], 3000)), ['end teams']); assert.equal(t.isLive('teams'), false);
  assert.deepEqual(t.update(['teams'], [], 60000), []);
  assert.deepEqual(types(t.update(['teams'], ['teams'], 61000)), ['start teams']);
});
test('a meeting joined without sound, recorded by hand, ends with its window', () => {
  const t = new MeetingTracker();
  t.adopt('zoom', 0); assert.equal(t.isLive('zoom'), true);
  assert.deepEqual(t.update([], ['zoom'], 600000), []); assert.deepEqual(types(t.update([], [], 603000)), ['end zoom']);
  t.adopt('zoom', 700000); assert.deepEqual(t.update(['zoom'], ['zoom'], 701000), []); // the microphone comes on later: still the same meeting
});
test('without a known meeting window only the microphone decides', () => {
  const t = new MeetingTracker();
  t.update(['teams'], [], 0);
  assert.deepEqual(t.update(['teams'], [], 50000), []); assert.deepEqual(types(t.update([], [], 60000)), ['end teams']);
});
test('tells the meeting window from the main window (titles seen on this computer)', () => {
  const main = win('teams', 'Takvim | ÖRNEK YAZILIM | a@b.c | Microsoft Teams'), home = win('zoom', 'Zoom Workplace', { cls: 'ZPPTMainFrmWndClassEx' });
  assert.equal(meetingOpen([main, home], 'teams'), false); assert.equal(meetingOpen([main, home], 'zoom'), false);
  assert.equal(meetingOpen([main, win('teams', 'Toplantıya katılma | Microsoft Teams')], 'teams'), true);
  assert.equal(meetingOpen([win('zoom', 'Zoom Toplantısı', { min: true, w: 160, h: 28 })], 'zoom'), true);
  assert.ok(windowScore(main) < 0 && windowScore(win('zoom', 'Zoom Toplantısı')) > 0);
  assert.equal(bestWindow([home, win('zoom', 'Zoom Toplantısı', { hwnd: 7 })], 'zoom').hwnd, 7);
  // a popped-out chat in front
  assert.equal(bestWindow([
    win('teams', 'Ali Veli | Microsoft Teams', { hwnd: 1, w: 500, h: 400 }), win('teams', 'Sprint | Microsoft Teams', { hwnd: 2 }),
  ], 'teams').hwnd, 2);
});
test('meeting name: Teams title, but not what the window does', () => {
  assert.equal(meetingName('teams', [win('teams', 'Sprint Planlama | Microsoft Teams')], 'x'), 'Sprint Planlama');
  assert.equal(meetingName('teams', [win('teams', 'Toplantıya katılma | Microsoft Teams')], 'Teams toplantısı'), 'Teams toplantısı');
  assert.equal(meetingName('teams', [win('teams', 'Takvim | X | Microsoft Teams')], 'Teams toplantısı'), 'Teams toplantısı');
});
test('meeting name from the calendar: right app and right time', () => {
  const now = Date.parse('2026-12-23T14:03:00'),
    e = (subject, start, end, location) => ({ subject, start: `2026-12-23T${start}:00`, end: `2026-12-23T${end}:00`, location });
  const list = [
    e('CRM Platformu', '13:00', '14:00', 'https://x.zoom.us/j/1'), e('FW: POC Çalışması', '14:00', '15:00', 'https://x.zoom.us/j/2'),
    e('Portföy', '14:00', '15:00', 'Microsoft Teams Toplantısı'),
  ];
  assert.equal(calendarName('zoom', list, now), 'POC Çalışması'); assert.equal(calendarName('teams', list, now), 'Portföy');
  assert.equal(calendarName('zoom', list, Date.parse('2026-12-23T18:00:00')), null);
});
test('folder is the name and day.month.year, valid on Windows', () => {
  assert.equal(folderName('Sprint Planlama', new Date(2026, 11, 3, 9, 5)), 'Sprint Planlama 03.12.2026');
  assert.equal(folderName('Müşteri: A/B "görüşme"?  .', new Date(2026, 11, 3)), 'Müşteri A B görüşme 03.12.2026');
  assert.equal(folderName('CON', new Date(2026, 11, 3)), 'CON_ 03.12.2026');
});
test('same name on the same day gets a number; a better name renames the folder', () => {
  const root = tmp(), d = new Date(2026, 11, 3), a = createMeetingFolder(root, 'Sprint', d), b = createMeetingFolder(root, 'Sprint', d);
  assert.ok(b.endsWith('Sprint 03.12.2026 (2)'));
  const c = renameMeetingFolder(a, 'Demo', d);
  assert.ok(c.endsWith('Demo 03.12.2026') && fs.existsSync(c) && !fs.existsSync(a));
  fs.rmSync(root, { recursive: true });
});
test('library lists recordings newest first and finds unfinished ones', () => {
  const root = tmp();
  for (const [n, day] of [['A', 1], ['B', 2]]) {
    const dir = createMeetingFolder(root, n, new Date(2026, 11, day));
    fs.writeFileSync(path.join(dir, FILES.video), 'x');
    writeInfo(dir, { name: n, start: new Date(2026, 11, day).toISOString() });
  }
  fs.mkdirSync(path.join(root, 'boş')); assert.deepEqual(listRecordings(root).map(r => r.name), ['B', 'A']);
  const dir = path.join(root, 'A 01.12.2026');
  fs.writeFileSync(path.join(dir, FILES.sound), 'x'); assert.deepEqual(unfinished(root), [dir]);
  // interrupted twice is not failed twice
  writeInfo(dir, { tries: 2 }); assert.deepEqual(unfinished(root), [dir]); writeInfo(dir, { error: 'x' }); assert.deepEqual(unfinished(root), []);
  const b = path.join(root, 'B 02.12.2026');
  writeInfo(b, { todo: ['summary'], tries: 1 });
  assert.deepEqual(unfinished(root), [b]);
  writeInfo(b, { todo: [] });
  assert.deepEqual(unfinished(root), []);
  fs.writeFileSync(path.join(b, FILES.transcript), 'x');
  const late = Date.parse('2027-03-20');
  assert.deepEqual(expired(root, 0, late), []); assert.deepEqual(expired(root, 30, late), [path.join(b, FILES.video)]); // A still has work to do
  fs.rmSync(path.join(b, FILES.video)); assert.equal(listRecordings(root).find(r => r.name === 'B').video, false);
  assert.equal(recordingDir(root, 'A 01.12.2026'), dir);
  for (const bad of ['..', '../x', 'yok', null]) assert.equal(recordingDir(root, bad), null);
  fs.rmSync(root, { recursive: true });
});
test('a file somebody else holds for a moment is still replaced', async () => {
  const dir = tmp(), file = path.join(dir, 'x.json');
  replaceFile(file, 'old');
  const other = new Worker(`
    const fs = require('node:fs'), { parentPort, workerData } = require('node:worker_threads'), fd = fs.openSync(workerData, 'r+');
    parentPort.postMessage('held');
    setTimeout(() => fs.closeSync(fd), 120);
  `, { eval: true, workerData: file });
  await once(other, 'message');
  replaceFile(file, 'new');
  assert.equal(fs.readFileSync(file, 'utf8'), 'new'); assert.deepEqual(fs.readdirSync(dir), ['x.json']);
  await once(other, 'exit'); fs.rmSync(dir, { recursive: true });
});
test('settings survive a round trip and a damaged file', () => {
  const dir = tmp(), file = path.join(dir, 'settings.json'), defaults = { folder: path.join(dir, 'k') };
  const s = cleanSettings({
    quality: '480', fps: '15', systemAudio: false, lang: 'en', folder: 'relative', speech: 'auto', summary: false, theme: 'dark', keepVideo: '30', palette: 'forest', flat: 'yes',
  }, defaults);
  assert.deepEqual(s, {
    folder: defaults.folder, quality: 480, fps: 60, systemAudio: false, mic: true, enlarge: true, autoStart: false, transcript: true, summary: false,
    speech: 'tr', terms: TERMS, spellings: [], keepVideo: 30, theme: 'dark', palette: 'sage', flat: false, motion: true, lang: 'en', claude: false, claudeAt: null, toldTray: false,
  });
  assert.deepEqual([{ palette: 'ocean', flat: true }, { palette: 'clay' }].map(c => cleanSettings(c, defaults)).map(c => [c.palette, c.flat]), [['ocean', true], ['clay', false]]);
  saveSettings(file, s); assert.deepEqual(loadSettings(file, defaults), s);
  fs.writeFileSync(file, '{oops'); assert.equal(loadSettings(file, defaults).quality, 1080); fs.rmSync(dir, { recursive: true });
});
test('a recording is as large as chosen, never larger than the screen, and has the shape of the window', () => {
  const hd = { width: 1920, height: 1080 }, big = { width: 2560, height: 1440 };
  assert.deepEqual([1440, 1080, 720, 480].map(q => box(q, big).height), [1440, 1080, 720, 480]);
  assert.deepEqual(box(1440, hd), hd);
  assert.deepEqual(box(1440, { width: 1920, height: 1200 }).height, 1200);
  assert.deepEqual(shape(hd, 1920, 1032), { width: 1920, height: 1032 });
  assert.deepEqual(shape(hd, 1920, 1200), { width: 1728, height: 1080 });
  assert.deepEqual(shape(hd, 400, 700), hd);
  assert.deepEqual(shape(hd, 0, 0), hd);
  assert.equal(codec(1920, 1080, 60), 'avc1.64002a'); assert.equal(codec(2560, 1440, 30), 'avc1.640033');
  const rates = [480, 720, 1080, 1440].map(quality => videoBitrate({ quality, fps: 60 }));
  assert.deepEqual(rates, rates.toSorted((a, b) => a - b));
  assert.ok(videoBitrate({ quality: 1080, fps: 30 }) < rates[2]);
});
test('an added file becomes a recording only once all of it is there', async () => {
  const root = tmp(), video = path.join(tmp(), 'Portal toplantısı.mp4');
  fs.writeFileSync(video, 'video');
  const done = [], add = importFile({ folder: () => root, onDone: dir => done.push(dir) });
  const ended = Date.parse('2026-05-23T11:00:00Z'), sound = Uint8Array.from([1, 2, 3, 4]);
  add.begin({ file: video, seconds: 3600, ended });
  assert.throws(() => add.begin({ file: video, seconds: 1, ended }), /busy/);
  await add.sound(sound);
  assert.deepEqual(listRecordings(root), []);
  await add.end(false);
  const [r] = listRecordings(root);
  assert.deepEqual([r.name, r.start, r.seconds, r.video, r.todo], ['Portal toplantısı', '2026-05-23T10:00:00.000Z', 3600, true, true]);
  assert.deepEqual(done, [path.join(root, r.id)]);
  // the original stays
  assert.deepEqual([...fs.readFileSync(path.join(done[0], FILES.sound))], [1, 2, 3, 4]); assert.equal(fs.readFileSync(video, 'utf8'), 'video');
  // an old file is not thrown away at once
  fs.writeFileSync(path.join(done[0], FILES.transcript), 'x');
  fs.rmSync(path.join(done[0], FILES.sound));
  writeInfo(done[0], { todo: [] });
  const day = 864e5;
  assert.deepEqual(expired(root, 30, Date.now() + 29 * day), []);
  assert.equal(expired(root, 30, Date.now() + 31 * day).length, 1);
  // a broken one leaves nothing
  add.begin({ file: video, seconds: 60, ended }); await add.sound(sound); await add.end(true); assert.equal(fs.readdirSync(root).length, 1);
  for (const [d, files] of [['yarım', ['kayıt.mp4.part', 'ses.pcm.part']], ['başkası', ['kayıt.mp4.part', 'not.txt']], ['boş', []]]) {
    fs.mkdirSync(path.join(root, d));
    for (const f of files) fs.writeFileSync(path.join(root, d, f), '');
  }
  clearBroken(root);
  assert.deepEqual(['yarım', 'başkası', 'boş'].map(d => fs.existsSync(path.join(root, d))), [false, true, true]);
  for (const d of ['başkası', 'boş']) fs.rmSync(path.join(root, d), { recursive: true });
  add.begin({ file: path.join(root, 'yok.mp4'), seconds: 60, ended }); await assert.rejects(add.end(false)); assert.equal(fs.readdirSync(root).length, 1);
});
test('sound of any sample rate becomes 16 kHz: same tone, same length, nothing folded back', () => {
  for (const rate of [44100, 48000]) for (const [hz, loud] of [[440, Math.SQRT1_2], [12000, 0]]) {
    const convert = toSpeechRate(rate), out = [];
    for (let i = 0; i < rate; i += 1000)
      out.push(...convert(Float32Array.from({ length: Math.min(1000, rate - i) }, (_, k) => Math.sin(2 * Math.PI * hz * (i + k) / rate))));
    const middle = out.slice(4000, 12000);
    assert.ok(Math.abs(out.length - 16000) < 20);
    assert.ok(Math.abs(Math.hypot(...middle) / Math.sqrt(middle.length) - loud) < 0.002);
  }
});

