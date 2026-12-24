// Main process: watches for meetings, asks, tells the window to record, writes the files, then hands them to the after-meeting jobs.
import { app, BrowserWindow, Menu, Tray, clipboard, desktopCapturer, dialog, ipcMain, nativeTheme, powerMonitor, powerSaveBlocker, screen, session, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { watchZoomChat } from '../chat/zoom.mjs';
import { APPS, MeetingTracker, bestWindow, calendarName, meetingName, meetingOpen, windowScore } from '../detect/meetings.mjs';
import { teamsMeeting } from '../chat/teams-lookup.mjs';
import { todaysCalendar, watchMeetings } from '../detect/watcher.mjs';
import { prepare, prepared, startEngine } from '../transcribe/engine.mjs';
import { silence } from '../transcribe/patience.mjs';
import { messagesMarkdown } from '../chat/messages.mjs';
import { watchDisk } from './disk.mjs';
import { createMeetingFolder, folderName, renameMeetingFolder } from './files.mjs';
import { findClaude, isLinked, launch, makeExtension, requestLink, takeAll, watchFolder } from './claude.mjs';
import { Jobs } from './jobs.mjs';
import { missing } from '../transcribe/models.mjs';
import { clearBroken, importFile } from './import.mjs';
import { ALL, FILES, expired, fileOf, has, listRecordings, readInfo, recordingDir, unfinished, writeFile, writeInfo, writeJson } from './library.mjs';
import { goLive } from './live.mjs';
import { NAME } from '../shared/brand/logo.mjs';
import { box, perHour, videoBitrate } from '../shared/quality.mjs';
import { change, draftOf, flush, forget, load as readRecord, undo, view, writeTexts } from './record.mjs';
import { cleanSettings, loadSettings, saveSettings } from './settings.mjs';
import { keptSound } from './sound.mjs';
import { strings } from '../shared/strings.mjs';
import { isUser, like, loadVoices, remember, saveVoices } from './known.mjs';

const WINDOW = path.join(import.meta.dirname, '../window'), BRAND = path.join(import.meta.dirname, '../shared/brand');
// compared as paths: Node and Chromium write some characters differently in a URL
const ourPage = url => { try { return path.dirname(fileURLToPath(url)) === WINDOW; } catch { return false; } };
const HIDDEN = '--hidden'; // started with Windows

app.setName(NAME);
// the name until December 2026: settings and known voices are there
const oldHome = path.join(app.getPath('appData'), 'Recording App');
if (fs.existsSync(oldHome) && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', oldHome);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// pictures of a window stay on the graphics chip. Copying them took 10 ms each, and Chromium captures at most half of the time: 50 a second instead of 60
app.commandLine.appendSwitch('enable-features', 'WebRtcAllowWgcUsingTexture');

const tracker = new MeetingTracker();
let settings, settingsFile, main, prompt, tray, watcher, jobs;
let windows = [], active = [], calendar = []; // last detector report, today's calendar
let asking = null;                    // { app } while the question is open
const asked = new Set();              // meetings already asked about; one question per meeting
let rec = null;                       // running recording
let grant = null;                     // what the next getDisplayMedia call returns
let last = null, notice = null, quitting = false, opening = !process.argv.includes(HIDDEN); // the logo is drawn once, when the user starts the app
let voices = [], voicesFile;            // people known by voice
let micOn = false;                      // microphone of the running recording
let battery = { level: 1, charging: true }, asleep = null; // asleep: the recording that ended because the computer went to sleep

const t = () => strings(settings.lang);
const liveApp = () => Object.keys(APPS).find(a => tracker.isLive(a)) ?? null;
const appPhase = () => (rec ? (rec.stopping ? 'saving' : 'recording') : liveApp() ? 'live' : 'waiting');

function pushState() {
  if (!main || main.isDestroyed()) return;
  const now = jobs.now;
  main.webContents.send('state', {
    phase: appPhase(), app: APPS[rec ? rec.app : liveApp()] ?? null, name: rec?.name ?? null, since: rec?.since ?? null, small: rec?.small ?? false, live: rec?.live?.state() ?? null, notice, settings, opening, shown: main.isVisible(), display: display(), last, known: voices.filter(v => !v.me)
      .map(v => v.name), startBlocked, linked,
    recordings: listRecordings(settings.folder).filter(r => path.join(settings.folder, r.id) !== rec?.dir).map(r => {
      const dir = path.join(settings.folder, r.id);
      return {
        ...r, video: r.video ? pathToFileURL(path.join(dir, FILES.video)).href : null,
        job: now?.dir === dir ? { step: now.step, ...barOf(now), short: now.short, opening: now.opening } : jobs.waiting(dir) ? { step: 'queued' } : null,
      };
    }),
  });
  drawTray(); if (menu?.isVisible()) showMenuState();
}
const showMain = () => { if (main.isMinimized()) main.restore(); main.show(); };

// The largest screen in real pixels; no window can give more detail than that.
function display() {
  return screen.getAllDisplays().map(d => ({
    width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
  })).sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

// Summaries the user's Claude has left. Returns whether there were any.
function fromClaude() {
  const done = takeAll(settings.folder, settings.lang, dir => dir === rec?.dir || jobs.touches(dir));
  if (done.length) {
    if (!settings.claude) { settings = { ...settings, claude: true }; saveSettings(settingsFile, settings); }
    last = path.basename(done[0]);
    pushState();
  }
  return done.length > 0;
}

// Whether the extension is in the user's Claude. Installing it is a click there, so it is looked at again when the window comes to the front and while the
// user is being asked for it.
let linked = false, looking = 0;
const lookLinked = () => { const now = isLinked(settings.claudeAt); if (now === linked) return false; linked = now; return true; };
async function lookClaude() {
  const { at, linked: now } = await findClaude(settings.claudeAt);
  if (now && at !== settings.claudeAt) { settings = { ...settings, claudeAt: at }; saveSettings(settingsFile, settings); }
  if (now !== linked) { linked = now; pushState(); }
  return at;
}
function awaitLink(at) {
  clearInterval(looking);
  const until = Date.now() + 600000;
  looking = setInterval(() => {
    if (isLinked(at)) { settings = { ...settings, claudeAt: at, claude: true }; saveSettings(settingsFile, settings); linked = true; pushState(); }
    if (linked || Date.now() > until) clearInterval(looking);
  }, 1000);
}
async function askClaude(dir) {
  const at = await lookClaude();
  if (!linked) return 'connect';
  if (process.env.RECORDING_APP_TEST) return 'open';
  const link = requestLink(path.basename(dir), settings.lang);
  if (await launch(at, link)) return 'open';
  if (!app.getApplicationNameForProtocol('claude://')) return 'missing';
  shell.openExternal(link).catch(() => {});
  return 'open';
}

// The transcript is ready and Claude is to write the summary: one click opens it with the request. Notal does not open it by itself, because the text
// leaves the computer with it.
let offered = null;
function offerClaude(dir) {
  if (!settings.claude || !linked || quitting || !readRecord(dir).machine?.phrases.length) return;
  offered = dir;
  tray?.displayBalloon({ title: t().claudeOffer.replace('{name}', readInfo(dir).name ?? path.basename(dir)), content: t().claudeOfferNote, iconType: 'info' });
}
let unwatch = () => {}; const watchClaude = () => { unwatch(); unwatch = watchFolder(settings.folder, fromClaude); };

const barOf = ({ progress, next, ms, told, base, since }) => ({ progress, next, ms, told, base, since }); // what along() needs to move the bar
let progressTimer = null; // progress arrives many times a second; the full state only when a step changes
const jobsChanged = progress => {
  if (!progress) return fromClaude() || pushState();
  progressTimer ??= setTimeout(() => {
    progressTimer = null;
    const n = jobs.now;
    if (n) main.webContents.send('progress', { id: path.basename(n.dir), step: n.step, ...barOf(n) });
    if (menu?.isVisible()) showMenuState();
  }, 250);
};

// For what the user must know while the window is hidden.
function tell(text) {
  notice = text;
  offered = null;
  pushState();
  if (!main.isVisible() || main.isMinimized()) tray?.displayBalloon({ title: NAME, content: text, iconType: 'warning' });
}

// Local notes for finding out why a meeting was missed. Never leaves the computer.
function note(text) {
  const file = path.join(app.getPath('userData'), 'algilama.log');
  try { if (fs.statSync(file).size > 300000) fs.renameSync(file, file + '.old'); } catch { /* no file yet */ }
  fs.appendFile(file, `${new Date().toISOString()} ${text}\n`, () => {});
}

// ---- windows ----

function page(file, options) {
  const win = new BrowserWindow({
    show: false, autoHideMenuBar: true, backgroundColor: '#00000000', backgroundMaterial: 'acrylic', ...options,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.removeMenu(); win.loadFile(path.join(WINDOW, file));
  return win;
}

const overlay = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1d1d1f', height: 46 });

function createMain() {
  main = page('index.html', {
    width: 1080, height: 720, minWidth: 720, minHeight: 440, title: NAME, icon: path.join(BRAND, 'notal.ico'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1419' : '#eef0ee', backgroundMaterial: 'none', titleBarStyle: 'hidden', titleBarOverlay: overlay(),
  });
  if (!process.argv.includes(HIDDEN)) main.once('ready-to-show', () => main.show());
  nativeTheme.on('updated', () => main.setTitleBarOverlay(overlay()));
  // nothing is drawn for a window nobody sees
  for (const event of ['show', 'restore', 'focus', 'hide', 'minimize'])
    main.on(event, () => main.webContents.send('visible', main.isVisible() && !main.isMinimized()));
  main.on('focus', () => { lookLinked(); fromClaude() || pushState(); }); // folders may have been moved or deleted meanwhile
  main.on('close', e => { // the recorder lives in this window
    if (quitting) return; e.preventDefault(); main.hide(); if (settings.toldTray) return;
    settings = { ...settings, toldTray: true };
    saveSettings(settingsFile, settings);
    tray?.displayBalloon({ title: NAME, content: t().stillHere, iconType: 'info' });
  });
  main.webContents.on('render-process-gone', () => { if (rec) finish('render-process-gone'); startAgain(); });
}

// The window begins anew; what it was doing for a job is lost.
function startAgain() { loading(); if (converting) converted('window'); main.reload(); }

const list = type => desktopCapturer.getSources({ types: [type], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);

async function openAsk(appId) {
  if (rec || asking) return prompt?.focus();
  asking = { app: appId }; if (appId) asked.add(appId);
  const entries = appId ? todaysCalendar() : null;
  const screens = await list('screen'), others = appId ? [] : await list('window');
  if (!asking) return; // the meeting ended meanwhile
  const own = [main, prompt].filter(Boolean).map(w => w.getMediaSourceId());
  const sources = [
    ...(appId ? [
      { id: 'auto', name: t().auto }, ...windows.filter(w => w.app === appId && !w.min).map(w => ({ id: `window:${w.hwnd}:0`, name: w.title })),
    ] : []),
    ...screens.map((s, i) => ({ id: s.id, name: screens.length > 1 ? `${t().screen} ${i + 1}` : t().screen })),
    ...others.filter(s => !own.includes(s.id)).map(s => ({ id: s.id, name: s.name })),
  ];
  const name = appId ? meetingName(appId, windows, generic(appId)) : t().manualName;
  const area = screen.getPrimaryDisplay().workArea, width = 400, height = 250;
  prompt = page('prompt.html', {
    width, height, x: area.x + area.width - width - 18, y: area.y + area.height - height - 18, frame: false, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, title: NAME, icon: path.join(BRAND, 'notal.ico'),
  });
  prompt.setAlwaysOnTop(true, 'screen-saver'); // above a full-screen meeting
  prompt.on('closed', () => { prompt = null; asking = null; pushState(); });
  prompt.webContents.once('did-finish-load', async () => {
    prompt.webContents.send('ask', { app: APPS[appId] ?? null, name, sources, lang: settings.lang, motion: settings.motion });
    if (appId) prompt.showInactive(); else prompt.show(); // never take the keyboard away from the meeting
    if (!entries) return;
    calendar = await entries; const known = calendarName(appId, calendar, Date.now());
    if (known && prompt && asking?.app === appId) prompt.webContents.send('ask:name', known);
  });
}

// ---- recording ----

const generic = appId => `${APPS[appId]} ${t().meeting}`;

// "Record" pressed by hand. In a meeting it starts at once; the calendar or Teams gives the name later. Otherwise it asks what to record.
function recordNow() {
  if (rec) return;
  const appId = liveApp() ?? openApps()[0]; if (!appId) return openAsk(null);
  tracker.adopt(appId, Date.now()); asked.add(appId);
  if (asking) { asking = null; prompt?.close(); }
  startRecording({ app: appId, name: meetingName(appId, windows, generic(appId)), edited: false, source: 'auto' });
}

// The meeting window to record. The app's main window (chats, calendar) is only taken while no meeting window has been seen yet.
function autoWindow() {
  const w = bestWindow(windows, rec?.app); if (!w) return null;
  if (meetingOpen([w], rec.app)) { rec.hadMeeting = true; return w; }
  return rec.hadMeeting || Date.now() - rec.begun < 8000 ? null : w;
}

function startRecording({ app: appId, name, edited, source }) {
  const begun = new Date();
  try {
    const dir = createMeetingFolder(settings.folder, name, begun), file = fs.createWriteStream(fileOf(dir, 'video'), { flags: 'wx' });
    const sound = settings.transcript ? fs.createWriteStream(fileOf(dir, 'sound'), { flags: 'wx' }) : null;
    rec = {
      app: appId, name, edited, dir, file, sound, source, begun: +begun, since: null, bytes: 0, current: null, stopping: false,
      blocker: powerSaveBlocker.start('prevent-app-suspension'),
    };
    file.on('error', e => finish(e.message)); sound?.on('error', () => { if (rec) rec.sound = null; });
    writeInfo(dir, { name, app: appId, start: begun.toISOString() });
  } catch (e) { rec = null; note(`start: ${e.message}`); notice = t().errStart; main.show(); return pushState(); }
  // read while it is on the screen: Zoom keeps no chat of its own
  if (appId === 'zoom') rec.chat = watchZoomChat({ me: t().me, note, documents: app.getPath('documents') });
  if (rec.sound) {
    const mine = rec, { sound, dir } = rec;
    rec.live = goLive({
      start: options => startEngine('transcribe', { ...jobs.hearing(dir), live: true, device: 'CPU', threads: 2 }, { ...options, onLog: note }),
      samples: () => Math.floor(sound.bytesWritten / 4), power: () => battery.charging || battery.level > 0.25,
      onChange: state => {
        if (rec === mine) main.webContents.send('live', state);
      },
    });
  }
  rec.disk = watchDisk({
    folder: settings.folder, perHour: perHour(settings), onLow: minutes => tell(t().diskLow.replace('{n}', minutes)),
    onNoPicture: first => {
      main.webContents.send('rec:blind');
      tell(first ? t().diskNone : t().diskSoundOnly);
    },
    onFull: () => { tell(t().diskFull); stopRecording(); },
  });
  if (appId && !edited) todaysCalendar().then(list => { calendar = list; });
  last = notice = null; micOn = settings.mic; note(`record ${appId} source=${source === 'auto' ? 'auto' : 'chosen'}`);
  watcher.keepTimer(true);
  const mine = rec,
    how = {
      ...box(settings.quality, display()), fps: settings.fps, videoBitrate: videoBitrate(settings),
      settle: source === 'auto' && grows(autoWindow()) ? 2500 : 300, systemAudio: settings.systemAudio, mic: settings.mic,
    };
  // the window may be on its way back after a fault
  ready.then(() => { if (rec === mine && !mine.stopping) main.webContents.send('rec:start', how); }); pushState();
}

// A meeting window too small for the chosen quality is maximized once.
const grows = w => Boolean(settings.enlarge && w && !w.min && w.h < box(settings.quality, display()).height * 0.92 && meetingOpen([w], rec.app));

function stopRecording() {
  if (!rec || rec.stopping) return;
  rec.stopping = true; main.webContents.send('rec:stop'); pushState();
  // what was written so far is a whole recording; time asleep does not count
  const mine = rec, quiet = silence(), watch = setInterval(() => {
    if (rec !== mine) return clearInterval(watch);
    if (quiet.ms < 60000) return;
    clearInterval(watch);
    note('no answer from the recorder');
    finish(null);
    startAgain();
  }, 5000);
}

// Best name first: typed by the user, Teams' own record, the calendar, the window title.
const finalName = (r, teams) => (r.edited || !r.app ? r.name : teams?.title ?? calendarName(r.app, calendar, r.begun) ?? r.seenName ?? r.name);

function keepMessages(dir, list) {
  if (!list?.length) return;
  writeJson(dir, 'talk', list);
  writeFile(dir, 'chat', messagesMarkdown(readInfo(dir).name ?? '', list));
}

// Teams keeps the chat on this computer; what was written during the recording goes next to the video.
function keepChat(dir, teams) {
  keepMessages(dir, teams?.messages);
  writeInfo(dir, { chatRead: true, people: (teams?.people ?? []).filter(n => !isUser(n, os.userInfo().username)) });
}

// "Konuşmacı 2" gets a name, or turns out to be someone else. The voice is remembered with it, unless it sounds like someone different.
function nameSpeaker(dir, who, name) {
  const { machine } = readRecord(dir), print = machine?.prints?.[who]; if (!print || !name || /^(me|room\d+)$/.test(who)) return;
  const known = voices.find(v => v.name === name); if (known && like(known.print, print) < 0.35) return;
  const before = voices; voices = remember(voices, name, print); saveVoices(voicesFile, voices); learned = { dir, before, after: voices };
}
const taught = []; // spellings made a rule in this session, for when they are taken back
let learned = null; // the last voice, for when the name is taken back

async function finish(error) {
  if (!rec) return;
  const r = rec, live = r.live?.finish(Boolean(liveApp())) ?? null; rec = null; powerSaveBlocker.stop(r.blocker); watcher.keepTimer(false); r.disk?.stop();
  if (error) main.webContents.send('rec:stop');
  const close = s => new Promise(done => (!s || s.destroyed ? done() : s.end(done)));
  await Promise.all([close(r.file), close(r.sound)]);
  if (live) live.post({ written: Math.floor((r.sound?.bytesWritten ?? 0) / 4), ended: true });
  try {
    // nothing was recorded: leave no empty folder
    if (!r.bytes) { live?.stop(); r.chat?.stop(); await fs.promises.rm(r.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
    else {
      writeInfo(r.dir, { seconds: Math.round((Date.now() - (r.since ?? r.begun)) / 1000), todo: ALL }); last = path.basename(r.dir);
      const facts = (async () => { // name, people and chat; the transcript waits for them, the folder gets its final name after it
        const teams = r.app === 'teams' && !quitting ? await teamsMeeting(r.begun, Date.now(), r.seenName) : null, zoom = await r.chat?.stop();
        writeInfo(r.dir, { name: finalName(r, teams) }); if (teams) keepChat(r.dir, teams); keepMessages(r.dir, zoom);
      })();
      if (!quitting) jobs.add(r.dir, ALL, live, facts.catch(() => {})); await facts;
    }
  } catch (e) { error ??= e.message; } // a full disk must still end in a message, not in a window that says "recording"
  // warnings about a recording end with it
  if (error) {
    note(`recording: ${error}`);
    notice = t().errRecord;
    if (!quitting) main.show();
  } else if (![t().diskFull, t().errDetector, t().errModels].includes(notice)) notice = null;
  pushState();
  if (quitting) return app.quit();
  const next = active.find(a => tracker.isLive(a) && !asked.has(a)); // a second meeting began during this one
  if (next && !r.slept) openAsk(next);
}

// A folder whose name was learned during the meeting. Windows refuses while a file in it is open, then the old name stays.
async function named(dir) {
  const { name, start } = readInfo(dir), date = new Date(start ?? Date.now());
  if (!name || path.basename(dir).replace(/ \(\d+\)$/, '') === folderName(name, date)) return dir;
  main.webContents.send('release', path.basename(dir)); flush(); let to = dir;
  // a virus scanner may hold a new file for a moment
  for (let i = 0; i < 12 && to === dir; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (!fs.existsSync(dir)) return dir;
    to = renameMeetingFolder(dir, name, date);
  }
  forget(dir); if (last === path.basename(dir)) last = path.basename(to); return to;
}

// ---- sleep ----

// Asleep nothing can be recorded. The file is closed before that, and a second one begins when the computer wakes up in the same meeting.
function sleep() {
  if (!rec || rec.stopping) return;
  const { app: a, name, edited, source } = rec;
  asleep = { app: a, name, edited, source: a && source.startsWith('window:') ? 'auto' : source, since: Date.now() };
  rec.slept = true;
  note('sleep');
  stopRecording();
}
function wake() {
  const before = asleep; asleep = null; if (!before) return; note('awake'); const until = Date.now() + 180000; // the meeting needs a moment to connect again
  const look = setInterval(() => {
    if (quitting || Date.now() > until || rec && !rec.stopping) return clearInterval(look);
    if (rec) return;
    if (before.app && !openApps().includes(before.app)) return;
    clearInterval(look);
    asked.add(before.app);
    if (before.app) tracker.adopt(before.app, Date.now());
    if (asking) { asking = null; prompt?.close(); }
    startRecording(before);
    tell(t().sleptPart);
  }, 3000);
}

async function lineUp(kind, screens) {
  if (kind === 'sound') return { video: screens[0], audio: 'loopback' };
  if (rec.app && rec.source.startsWith('window:') && !windows.some(w => rec.source === `window:${w.hwnd}:0`)) rec.source = 'auto'; // the chosen window is gone
  // closed: go on with the screen
  if (rec.source.startsWith('window:') && !rec.app && !(await list('window')).some(s => s.id === rec.source)) {
    rec.source = (await list('screen'))[0].id;
    tell(t().errWindow);
  }
  if (rec.source !== 'auto') return { video: { id: rec.source, name: '' } };
  const w = autoWindow(); rec.current = w;
  if (!w || w.min) return null;
  if (!rec.enlarged && grows(w)) { rec.enlarged = true; watcher.maximize(w.hwnd); }
  return { video: { id: `window:${w.hwnd}:0`, name: w.title } };
}

// Models are built for this computer once, while nothing else is going on; anything that begins meanwhile comes first.
let building = null, built = false; const started = Date.now();
function buildModels() {
  const idle = !rec && !liveApp() && !asking && !jobs.now, room = os.freemem() / 2 ** 30;
  // the building itself takes memory: only a real shortage ends it, and then for good
  if (building) { if (idle && room > 1) return; if (idle) { built = true; note('models: short of memory'); } building.stop(); building = null; return; }
  if (built || !idle || room < 8 || Date.now() - started < 45000 || !settings.transcript) return; if (prepared()) { built = true; return; }
  // a failure is not repeated before the next start
  const mine = building = prepare({ onLog: note });
  note('models: building');
  mine.done.then(() => {
    built = true;
    note('models: ready');
  }, e => { if (building === mine) { built = true; note(`models: ${e.message}`); } }).finally(() => {
    if (building === mine) building = null;
  });
}

// ---- detector ----

function onEvents(events) {
  for (const { type, app: a } of events) {
    note(`${type} ${a}`);
    if (type === 'start') {
      if (rec && !rec.app) { rec.app = a; asked.add(a); } // recording began before joining: it ends with this meeting
      else if (!rec && !asking) openAsk(a);
    }
    else {
      asked.delete(a);
      if (asking?.app === a) { asking = null; prompt?.close(); }
      if (rec?.app === a) stopRecording();
    }
  }
  if (events.length) pushState();
}

const openApps = () => Object.keys(APPS).filter(a => meetingOpen(windows, a));
const tick = () => { onEvents(tracker.update(active, openApps(), Date.now())); buildModels(); };

function onReport(report) {
  windows = report.windows; active = report.active;
  note(`mic=${active.join('+') || '-'} ${windows.map(w => `${w.app}[${w.cls} ${w.w}x${w.h}${w.min ? ' min' : ''} "${w.title}" ${windowScore(w)}]`).join(' ')}`);
  if (notice === t().errDetector) { notice = null; pushState(); }
  tick();
  if (!rec || rec.stopping || !rec.app) return;
  rec.seenName = meetingName(rec.app, windows, rec.seenName);
  if (rec.source !== 'auto') return;
  const w = autoWindow(), now = rec.current && windows.find(x => x.hwnd === rec.current.hwnd);
  if (w && now && w.hwnd !== now.hwnd && windowScore(w) > windowScore(now)) main.webContents.send('rec:switch');
  const small = Boolean(now && !now.min && now.h < box(settings.quality, display()).height * 0.74);
  if (small !== Boolean(rec.small)) { rec.small = small; pushState(); }
}

// ---- tray, start with Windows ----

let trayKey = null, menu = null, menuHidden = 0, menuEnd = null, menuFallback = null;
function drawTray() {
  const live = liveApp(), key = [appPhase(), live, settings.lang].join(); if (key === trayKey) return; trayKey = key;
  const image = name => path.join(BRAND, `${name}.png`);
  tray ??= new Tray(image('tray')).on('click', showMain).on('right-click', openMenu).on('balloon-click', async () => {
    const dir = offered;
    offered = null;
    if (!dir || !fs.existsSync(dir)) return showMain();
    if (await askClaude(dir) !== 'open') { showMain(); main.webContents.send('go', { id: path.basename(dir) }); }
  });
  tray.setImage(image(rec ? 'tray-rec' : live ? 'tray-live' : 'tray'));
  tray.setToolTip(`${NAME}: ${rec ? t().recording : live ? `${APPS[live]} ${t().live}` : t().waiting}`);
}

// Windows' own menu, for the case that ours does not open.
const plainMenu = () => Menu.buildFromTemplate([
  { label: t().openApp, click: showMain }, rec ? { label: t().stop, click: stopRecording }
  : { label: t().recordNow, click: recordNow }, { type: 'separator' }, { label: t().quit, click: () => app.quit() },
]);

function showMenuState(open = true) {
  const now = jobs.now, id = now && path.basename(now.dir), newest = listRecordings(settings.folder).find(r => path.join(settings.folder, r.id) !== rec?.dir);
  menu?.webContents.send('menu', {
    open, phase: appPhase(), app: APPS[rec ? rec.app : liveApp()] ?? null, name: rec?.name ?? null, since: rec?.since ?? null, mic: micOn, lang: settings.lang,
    motion: settings.motion, last: newest ? { id: newest.id, name: newest.name } : null,
    job: now ? { id, name: readInfo(now.dir).name ?? id, step: now.step, ...barOf(now), short: now.short, opening: now.opening } : null,
  });
}

// The window is made for the first right-click and thrown away a minute after the last one, so that it costs nothing in between.
function openMenu() {
  if (menu?.isVisible() || Date.now() - menuHidden < 250) return hideMenu(); // the click that closed it, or a second click on the icon
  clearTimeout(menuEnd); clearTimeout(menuFallback);
  menuFallback = setTimeout(() => { if (!menu?.isVisible()) { menu?.destroy(); tray.popUpContextMenu(plainMenu()); } }, 1500);
  if (menu) return showMenuState();
  menu = page('tray.html', { width: 300, height: 320, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, title: NAME });
  menu.setAlwaysOnTop(true, 'pop-up-menu'); menu.setContentProtection(true); // never part of a recording of the whole screen
  menu.on('blur', () => { if (!menu.webContents.isDevToolsOpened()) hideMenu(); }); menu.on('closed', () => { menu = null; });
  menu.webContents.once('did-finish-load', () => showMenuState());
}
function hideMenu() {
  if (!menu?.isVisible()) return; menuHidden = Date.now(); showMenuState(false); main.webContents.send('listen', false);
  setTimeout(() => menu?.hide(), settings.motion ? 100 : 0); clearTimeout(menuEnd); menuEnd = setTimeout(() => menu?.destroy(), 60000);
}

// The page has measured itself: stand above the icon, at the edge where the taskbar is.
function placeMenu(tall) {
  const icon = tray.getBounds(),
    at = icon.width ? { x: icon.x + icon.width / 2, y: icon.y + icon.height / 2 } : screen.getCursorScreenPoint(),
    { bounds, workArea: a } = screen.getDisplayNearestPoint({ x: Math.round(at.x), y: Math.round(at.y) });
  // taskbar at the top
  const width = 300,
    height = Math.min(a.height - 24, Math.ceil(tall)),
    clamp = (v, low, high) => Math.round(Math.max(low, Math.min(high, v))),
    below = a.y > bounds.y;
  menu.setBounds({ x: clamp(at.x - width / 2, a.x + 12, a.x + a.width - width - 12), y: below ? a.y + 12 : a.y + a.height - height - 12, width, height });
  if (menu.isVisible()) return; clearTimeout(menuFallback); menu.show(); main.webContents.send('listen', Boolean(rec));
}

const MENU = {
  record: recordNow, stop: stopRecording, open: showMain, quit: () => app.quit(), close: () => {},
  folder: () => { fs.mkdirSync(settings.folder, { recursive: true }); shell.openPath(settings.folder); },
  settings: () => { showMain(); main.webContents.send('go', { settings: true }); }, show: ({ id }) => { showMain(); main.webContents.send('go', { id }); },
};

// What an earlier run left: transcripts and summaries, and the chat of Teams meetings that ended with the app.
async function resume() {
  clearBroken(settings.folder);
  // the app ended during that recording
  for (const dir of unfinished(settings.folder)) {
    if (!readInfo(dir).seconds && has(dir, 'sound')) writeInfo(dir, { seconds: Math.round(fs.statSync(fileOf(dir, 'sound')).size / 64000) });
    jobs.add(dir);
  }
  for (const r of listRecordings(settings.folder)) {
    const dir = path.join(settings.folder, r.id), i = readInfo(dir);
    if (r.app !== 'teams' || i.chatRead || !i.start || !i.seconds || dir === rec?.dir) continue;
    const from = Date.parse(i.start), teams = await teamsMeeting(from, from + i.seconds * 1000);
    if (teams && fs.existsSync(dir)) { keepChat(dir, teams); pushState(); }
  }
}

let startBlocked = false; // Windows itself can forbid it, in the task manager
function applyAutoStart(asked) {
  if (process.env.RECORDING_APP_TEST) return; const entry = { path: process.execPath, args: [app.getAppPath(), HIDDEN] };
  const blocked = () => settings.autoStart && app.getLoginItemSettings(entry).launchItems?.some(i => i.name === NAME && !i.enabled) === true;
  startBlocked = blocked(); if (startBlocked && !asked) return; // writing the entry would lift the block, and that is for the user to decide
  app.setLoginItemSettings({ openAtLogin: settings.autoStart, name: NAME, ...entry }); startBlocked = blocked(); // Electron adds the quotes
}

const applyTheme = () => { nativeTheme.themeSource = settings.theme === 'auto' ? 'system' : settings.theme; };

// Old videos go to the Recycle Bin, never deleted for good. Transcript and summary stay.
async function tidyVideos() { for (const file of expired(settings.folder, settings.keepVideo, Date.now())) await shell.trashItem(file).catch(() => {}); }

// ---- the window's part of keeping the sound: it can turn samples into a small file and back ----

// whoever waited for the window before waits for the next one
let converting = null, ready, isReady;
const loading = () => { const before = isReady; ready = new Promise(r => { isReady = () => { before?.(); r(); }; }); };
loading();
// a worker that was given up must not write into the next recording
let conversion = 0; const inTime = id => { if (converting?.id !== id) throw new Error('over'); };
const sound = keptSound(async kind => {
  await ready; // a job left over from last time begins before the window is there
  await new Promise((done, bad) => {
    const quiet = silence();
    converting = { id: ++conversion, done, bad, quiet, watch: setInterval(() => { if (quiet.ms > 60000) converted('no answer'); }, 5000) };
    main.webContents.send('sound', { id: conversion, kind, size: sound.size() });
  });
});
const converted = error => { const c = converting; converting = null; clearInterval(c?.watch); if (error) c?.bad(new Error(String(error))); else c?.done(); };

// ---- wiring ----

// What comes from the window is only believed as far as it has the expected form.
const clean = s => String(s ?? '').replace(/[*[\]:\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60),
  line = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
function cleanEdit(e) {
  const at = { c: e.c ? 1 : 0, start: Number(e.start), end: Number(e.end), was: e.was === undefined ? undefined : String(e.was) };
  if (e.op === 'name') return { op: 'name', who: String(e.who), name: clean(e.name) };
  if (e.op === 'same') return { op: 'same', who: String(e.who), as: String(e.as) };
  if (!Number.isFinite(at.start) || !Number.isFinite(at.end)) throw new Error('edit');
  if (e.op === 'who') return { op: 'who', ...at, who: String(e.who), ...(e.name ? { name: clean(e.name) } : {}) };
  if (e.op === 'text' && e.old) return { op: 'text', ...at, old: line(e.old), text: line(e.text) };
  throw new Error('edit');
}
function cleanNote(n) {
  if ('overview' in n) return { overview: line(n.overview) };
  if (n.add) return { add: ['task', 'decision', 'open'].includes(n.add) ? n.add : 'task', text: line(n.text) };
  return {
    id: Number(n.id), ...('text' in n ? { text: line(n.text) } : {}),
    ...('who' in n ? { who: n.who === null ? null : String(n.who), name: n.name ? clean(n.name) : null } : {}),
    ...('due' in n ? { due: /^\d{4}-\d\d-\d\d$/.test(n.due) ? n.due : null } : {}), ...('deleted' in n ? { deleted: Boolean(n.deleted) } : {}),
  };
}

const from = (win, fn) => (e, data) => { if (e.sender === win()?.webContents && ourPage(e.senderFrame?.url)) return fn(data); };
const onMain = (channel, fn) => ipcMain.on(channel, from(() => main, fn));
const withRecording = fn => id => { const dir = recordingDir(settings.folder, id); return dir ? fn(dir) : null; };
const onRecording = (channel, fn) => ipcMain.handle(channel, from(() => main, ({ id, ...rest }) => {
  const dir = recordingDir(settings.folder, id);
  return dir ? fn(dir, rest) : null;
}));
const seen = dir => ({ ...view(dir), known: voices.filter(v => !v.me).map(v => v.name) });

function wire() {
  onMain('ready', () => { isReady(); pushState(); opening = false; });
  onMain('settings', patch => {
    const before = settings.autoStart; settings = cleanSettings({ ...settings, ...patch }, settings); saveSettings(settingsFile, settings);
    if (settings.autoStart !== before) applyAutoStart(true);
    applyTheme(); pushState();
  });
  onMain('folder:pick', async () => {
    const r = await dialog.showOpenDialog(main, { defaultPath: settings.folder, properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled) { settings = { ...settings, folder: r.filePaths[0] }; saveSettings(settingsFile, settings); watchClaude(); pushState(); }
  });
  onMain('folder:open', () => { fs.mkdirSync(settings.folder, { recursive: true }); shell.openPath(settings.folder); });
  onMain('show', withRecording(dir => shell.showItemInFolder(path.join(dir, fs.existsSync(path.join(dir, FILES.video)) ? FILES.video : FILES.transcript))));
  onMain('copy', ({ text, html }) => clipboard.write({ text: String(text), ...(html ? { html: String(html) } : {}) }));
  onMain('retry', withRecording(dir => { writeInfo(dir, { error: null, tries: 0 }); jobs.add(dir); pushState(); }));
  ipcMain.handle('texts', from(() => main, withRecording(seen)));
  // The user's hand: corrections of the transcript and of the summary, each of which can be taken back.
  onRecording('change', (dir, { edit, notes, spell }) => {
    if (!jobs.settled(dir)) return null;
    const places = change(dir, {
      edit: edit && cleanEdit(edit), notes: notes && cleanNote(notes),
      spell: spell && { from: String(spell.from).slice(0, 60), to: String(spell.to).slice(0, 60) },
    }, settings.lang);
    if (edit?.op === 'name') nameSpeaker(dir, String(edit.who), clean(edit.name));
    if (spell) {
      taught.push({ dir, to: spell.to, from: spell.from, before: settings.spellings.find(x => x.from === spell.from) });
      settings = cleanSettings({ ...settings, spellings: [...settings.spellings.filter(x => x.from !== spell.from), spell] }, settings);
      saveSettings(settingsFile, settings);
    }
    if (edit?.op === 'name' || spell) pushState(); return { ...seen(dir), places };
  });
  onRecording('undo', dir => {
    if (!jobs.settled(dir)) return null;
    const what = undo(dir, settings.lang);
    if (what?.name && learned?.dir === dir && learned.after === voices) { voices = learned.before; saveVoices(voicesFile, voices); }
    const rule = what?.spell && taught.findLast(x => x.dir === dir);
    if (rule) {
      taught.splice(taught.indexOf(rule), 1);
      settings = cleanSettings({
        ...settings, spellings: [...settings.spellings.filter(x => x.from !== rule.from), ...(rule.before ? [rule.before] : [])],
      }, settings);
      saveSettings(settingsFile, settings);
    }
    if (what?.name || what?.spell) pushState(); return seen(dir);
  });
  onRecording('again', (dir, { steps, speech, terms }) => {
    if (jobs.touches(dir)) return false; if (steps === 'summary') writeInfo(dir, { wanted: true });
    if (typeof terms === 'string') { settings = cleanSettings({ ...settings, terms }, settings); saveSettings(settingsFile, settings); }
    if (['tr', 'en'].includes(speech)) writeInfo(dir, { speech });
    writeInfo(dir, { error: null, tries: 0 });
    jobs.add(dir, steps === 'summary' ? ['summary'] : ['restore', ...ALL]);
    pushState();
    return true;
  });
  // A message to send by hand: the text is on the clipboard, the program it goes to opens. Nothing is sent from here.
  onRecording('draft', (dir, { owner, to }) => {
    const d = draftOf(dir, settings.lang, owner ? String(owner) : null, to === 'copy'); if (!d) return false; clipboard.write({ text: d.text, html: d.html });
    if (['mail', 'teams'].includes(to) && !process.env.RECORDING_APP_TEST)
      shell.openExternal(to === 'teams' ? 'msteams:' : `mailto:?subject=${encodeURIComponent(d.subject)}`).catch(() => {});
    return true;
  });
  // The user's own Claude: the extension once, then a conversation per meeting. Installing and sending are clicks in the Claude app.
  ipcMain.handle('claude:look', from(() => main, async () => { await lookClaude(); }));
  ipcMain.handle('claude:connect', from(() => main, async () => {
    try {
      const file = await makeExtension(app.getPath('downloads'), { NOTAL_SETTINGS: settingsFile, NOTAL_FOLDER: settings.folder }), at = await lookClaude();
      awaitLink(at);
      if (process.env.RECORDING_APP_TEST) return 'open';
      if (await launch(at, file)) return 'open'; shell.showItemInFolder(file); return 'missing';
    } catch (e) { note(`claude: ${e.message}`); return 'failed'; }
  }));
  onRecording('claude', askClaude);
  ipcMain.handle('sound:read', from(() => main, ({ id, range }) => { inTime(id); return sound.read(range); }));
  ipcMain.handle('sound:write', from(() => main, ({ id, piece }) => { inTime(id); return sound.write(piece); }));
  onMain('sound:done', ({ id, error }) => { if (converting?.id === id) converted(error); });
  onMain('sound:progress', ({ id, at }) => { if (converting?.id !== id) return; converting.quiet.reset(); jobs.progress(Number(at) || 0); });
  onMain('rec:strain', () => rec?.live?.strain());
  onMain('rec:ended', seconds => { if (rec) writeInfo(rec.dir, { videoEnd: Math.round(Number(seconds) || 0) }); });
  onMain('battery', b => { battery = { level: Number(b.level), charging: Boolean(b.charging) }; });
  onMain('ask:open', recordNow);
  onMain('rename', ({ id, name }) => {
    const dir = recordingDir(settings.folder, id), wanted = String(name).trim().slice(0, 80); if (!dir || !wanted || jobs.touches(dir)) return pushState();
    flush();
    const to = renameMeetingFolder(dir, wanted, new Date(readInfo(dir).start ?? fs.statSync(dir).birthtime));
    writeInfo(to, { name: wanted });
    forget(dir);
    writeTexts(to, settings.lang);
    last = path.basename(to);
    pushState();
  });
  onMain('mic', on => { micOn = Boolean(on); if (menu?.isVisible()) showMenuState(); });
  onMain('level', v => { if (menu?.isVisible()) menu.webContents.send('level', Number(v) || 0); });
  ipcMain.on('menu:height', from(() => menu, placeMenu));
  ipcMain.on('menu:do', from(() => menu, ({ act, id }) => {
    if (act === 'mic') return main.webContents.send('go', { mic: !micOn });
    if (!Object.hasOwn(MENU, act)) return;
    hideMenu();
    MENU[act]({ id });
  }));
  for (const [step, run] of Object.entries(importFile({ folder: () => settings.folder, onDone: dir => {
    last = path.basename(dir);
    jobs.add(dir);
    pushState();
  } }))) ipcMain.handle(`import:${step}`, from(() => main, run));
  onMain('voices:forget', () => { voices = []; fs.rmSync(voicesFile, { force: true }); pushState(); });
  onMain('stop', stopRecording);
  onMain('rec:started', headset => { if (rec) { rec.since = Date.now(); writeInfo(rec.dir, { room: settings.mic && !headset }); pushState(); } });
  onMain('rec:chunk', bytes => { if (rec && !rec.file.destroyed) { rec.bytes += bytes.byteLength; rec.file.write(Buffer.from(bytes)); } });
  onMain('rec:sound', s => { if (rec?.sound && !rec.sound.destroyed) rec.sound.write(Buffer.from(s.buffer, s.byteOffset, s.byteLength)); });

  onMain('rec:finished', finish);
  // the window shows the silence itself, for as long as it lasts
  onMain('rec:warn', kind => {
    if (!rec) return;
    if (kind !== 'silent') return tell({ mic: t().errMic, system: t().errSystem }[kind] ?? t().errRecord);
    if (!main.isVisible() || main.isMinimized()) tray?.displayBalloon({ title: NAME, content: t().silent, iconType: 'warning' });
  });
  ipcMain.handle('rec:source', from(() => main, async kind => {
    if (!rec) return false;
    const screens = kind === 'sound' ? await list('screen') : [];
    grant = rec && await lineUp(kind, screens); return Boolean(grant);
  }));
  ipcMain.on('ask:height', from(() => prompt, h => {
    const b = prompt.getBounds(), height = Math.min(500, Math.ceil(h));
    prompt.setBounds({ ...b, y: b.y + b.height - height, height });
  }));
  ipcMain.on('ask:answer', from(() => prompt, a => {
    const appId = asking?.app ?? null; asking = null; prompt.close();
    if (a.record && !rec) startRecording({ app: appId, name: String(a.name).trim() || t().manualName, edited: Boolean(a.edited), source: String(a.source) });
  }));

  session.defaultSession.setDisplayMediaRequestHandler((_, cb) => { const g = grant; grant = null; cb(g ?? {}); });
  // Recordings stay on this computer: the app has no reason to reach the network, so nothing in it can.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, cb) => cb({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(wc === main?.webContents
    && ['media', 'display-capture', 'fullscreen'].includes(permission)));
  app.on('web-contents-created', (_, wc) => { wc.on('will-navigate', e => e.preventDefault()); wc.setWindowOpenHandler(() => ({ action: 'deny' })); });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (main) showMain(); });
  app.on('window-all-closed', () => {});
  app.on('before-quit', e => { if (rec) { e.preventDefault(); quitting = true; stopRecording(); } else { quitting = true; jobs?.quit(); } });
  app.on('will-quit', () => { flush(); watcher?.stop(); rec?.live?.cancel(); });
  app.whenReady().then(() => { // top-level await would deadlock Electron's ES module loader
    settingsFile = path.join(app.getPath('userData'), 'settings.json');
    voicesFile = path.join(app.getPath('userData'), 'sesler.json');
    voices = loadVoices(voicesFile);
    settings = loadSettings(settingsFile, { folder: path.join(app.getPath('videos'), 'Toplantı Kayıtları') });
    jobs = new Jobs({
      settings: () => settings, busy: () => Boolean(rec), calm: () => Boolean(liveApp()), names: () => ({
        me: t().me, others: t().others, speaker: t().speaker, room: t().inRoom,
      }), voices: () => voices, engine: startEngine, first: () => !prepared(), sound, log: note,
      onChange: jobsChanged, onDone: offerClaude, onNamed: named, onLost: () => setTimeout(resume, 2000), learn: print => {
        voices = remember(voices, '', print);
        saveVoices(voicesFile, voices);
      },
    });
    applyTheme(); wire(); createMain(); drawTray(); applyAutoStart();
    if (missing().length) { notice = t().errModels; pushState(); }
    watcher = watchMeetings({ onReport, onError: () => { notice = t().errDetector; pushState(); } });
    setInterval(tick, 1000);
    powerMonitor.on('suspend', sleep);
    powerMonitor.on('resume', wake);
    main.on('session-end', () => { quitting = true; jobs.quit(); });
    lookLinked(); fromClaude(); watchClaude(); resume(); tidyVideos(); setInterval(tidyVideos, 6 * 3600000);
  });
}
