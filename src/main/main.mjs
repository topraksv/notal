// Main process: watches for meetings, asks, tells the window to record, writes the files, then hands them to the after-meeting jobs.
import {
  app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, ipcMain, Menu, nativeTheme, powerMonitor, powerSaveBlocker, screen, session, shell, systemPreferences,
} from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { teamsMeeting } from '../meeting/teams.mjs';
import { APPS, MeetingTracker, bestWindow, calendarName, meetingName, meetingOpen, windowScore } from '../meeting/tracker.mjs';
import { MAC, todaysCalendar, watchMeetings } from '../meeting/watcher.mjs';
import { watchZoomChat } from '../meeting/zoom.mjs';
import { NAME } from '../shared/brand/logo.mjs';
import { box, perHour, videoBitrate } from '../shared/quality.mjs';
import { strings } from '../shared/strings.mjs';
import { prepare, prepared, startEngine } from '../transcribe/engine.mjs';
import { CAPTIONS, SUMMARY, missing } from '../transcribe/models.mjs';
import { silence } from '../transcribe/patience.mjs';
import { findClaude, isLinked, isOutdated, launch, makeExtension, requestLink, takeAll, watchFolder } from './claude.mjs';
import { watchDisk } from './disk.mjs';
import { clearBroken, importFile } from './import.mjs';
import { cleanEdit, cleanNote } from './input.mjs';
import { Jobs } from './jobs.mjs';
import { isUser, like, loadVoices, remember, saveVoices } from './known.mjs';
import {
  ALL, FILES, bytesOf, createMeetingFolder, expired, fileOf, folderName, has, listRecordings, readInfo, recordingDir, renameMeetingFolder, unfinished,
  writeInfo,
} from './library.mjs';
import { goLive, headset, spoken } from './live.mjs';
import { handOver } from './mac.mjs';
import { change, draftOf, flush, forget, keepMessages, load as readRecord, undo, view, writeTexts } from './record.mjs';
import { cleanSettings, loadSettings, saveSettings } from './settings.mjs';
import { keptSound } from './sound.mjs';
import { makeTray } from './tray.mjs';

const WINDOW = path.join(import.meta.dirname, '../window'), BRAND = path.join(import.meta.dirname, '../shared/brand');
// compared as paths: Node and Chromium write some characters differently in a URL
const ourPage = url => { try { return path.dirname(fileURLToPath(url)) === WINDOW; } catch { return false; } };
const HIDDEN = '--hidden'; // started with Windows; a Mac tells it another way
const TEST = Boolean(process.env.RECORDING_APP_TEST); // nothing outside the app is opened or changed

app.setName(NAME);
// the name until December 2026: settings and known voices are there
const oldHome = path.join(app.getPath('appData'), 'Recording App');
if (fs.existsSync(oldHome) && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', oldHome);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// The person has notal's own switch, "Animasyonlar". Windows' setting would stop the kit's motion behind its back.
app.commandLine.appendSwitch('force-prefers-no-reduced-motion');
// pictures of a window stay on the graphics chip. Copying them took 10 ms each, and Chromium captures at most half of the time: 50 a second instead of 60
app.commandLine.appendSwitch('enable-features', 'WebRtcAllowWgcUsingTexture');

const tracker = new MeetingTracker();
let settings, settingsFile, main, prompt, tray, watcher, jobs;
let windows = [], active = [], calendar = []; // last detector report, today's calendar
let asking = null;                    // { app } while the question is open
const asked = new Set();              // meetings already asked about; one question per meeting
let rec = null;                       // running recording
let grant = null;                     // what the next getDisplayMedia call returns
let last = null, notice = null, quitting = false, opening = false; // the logo is drawn once, when the user starts the app
let voices = [], voicesFile;            // people known by voice
let micOn = false;                      // microphone of the running recording
let battery = { level: 1, charging: true }, asleep = null; // asleep: the recording that ended because the computer went to sleep

const t = () => strings(settings.lang);
const liveApp = () => Object.keys(APPS).find(a => tracker.isLive(a)) ?? null;
const look = () => ({
  phase: rec ? (rec.stopping ? 'saving' : 'recording') : liveApp() ? 'live' : 'waiting', app: APPS[rec ? rec.app : liveApp()] ?? null,
  name: rec?.name ?? null, since: rec?.since ?? null,
});
const set = patch => { settings = cleanSettings({ ...settings, ...patch }, settings); saveSettings(settingsFile, settings); };
const names = () => voices.filter(v => !v.me).map(v => v.name);
const recordings = () => listRecordings(settings.folder).map(r => ({ ...r, dir: path.join(settings.folder, r.id) })).filter(r => r.dir !== rec?.dir);

function pushState() {
  if (!main || main.isDestroyed()) return;
  const now = jobs.now;
  main.webContents.send('state', {
    ...look(), small: rec?.small ?? false, later: Boolean(rec?.sound), echo: Boolean(rec?.echo),
    notice, settings, opening, shown: main.isVisible(), display: display(), last, known: names(), startBlocked, linked, outdated,
    recordings: recordings().map(({ dir, ...r }) => ({
      ...r, video: r.video ? pathToFileURL(path.join(dir, FILES.video)).href : null,
      job: now?.dir === dir ? jobOf(now) : jobs.waiting(dir) ? { step: 'queued' } : null,
    })),
  });
  tray.draw();
  tray.update();
}
const showMain = () => { if (main.isMinimized()) main.restore(); main.show(); };

// The largest screen in real pixels; no window can give more detail than that.
function display() {
  return screen.getAllDisplays().map(d => ({
    width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
  })).sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

// Corrections and summaries the user's Claude has left. Returns whether there were any.
function fromClaude() {
  const done = takeAll(settings.folder, settings, dir => dir === rec?.dir || jobs.touches(dir));
  if (done.length) {
    if (!settings.claude) set({ claude: true });
    last = path.basename(done[0]);
    pushState();
  }
  return done.length > 0;
}

// Whether the extension is in the user's Claude. Installing it is a click there, so it is looked at again when the window comes to the front and while the
// user is being asked for it.
// outdated: it comes from an earlier Notal and has to be installed once more.
let linked = false, outdated = false, looking = 0;
const lookLinked = () => { linked = isLinked(settings.claudeAt); outdated = isOutdated(settings.claudeAt); };
async function lookClaude() {
  const { at, ...now } = await findClaude(settings.claudeAt);
  if ((now.linked || now.outdated) && at !== settings.claudeAt) set({ claudeAt: at });
  if (now.linked !== linked || now.outdated !== outdated) { ({ linked, outdated } = now); pushState(); }
  return at;
}
function awaitLink(at) {
  clearInterval(looking);
  const until = Date.now() + 600000;
  looking = setInterval(() => {
    if (isLinked(at)) { set({ claudeAt: at, claude: true }); lookLinked(); pushState(); }
    if (linked || Date.now() > until) clearInterval(looking);
  }, 1000);
}
async function askClaude(dir) {
  const at = await lookClaude();
  if (!linked) return 'connect';
  flush();
  writeTexts(dir, settings.lang); // a recording of an earlier Notal has no text for Claude yet
  if (TEST) return 'open';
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
  if (!settings.claude || !(linked || outdated) || quitting || !readRecord(dir).machine?.phrases.length) return;
  offered = dir;
  tray.tell(t().claudeOfferNote, { title: t().claudeOffer.replace('{name}', readInfo(dir).name ?? path.basename(dir)) });
}
let unwatch = () => {};
const watchClaude = () => { unwatch(); unwatch = watchFolder(settings.folder, fromClaude); };

// what the window shows of a job and along() needs to move its bar
const jobOf = ({ step, progress, next, ms, told, base, since, short, opening }) => ({ step, progress, next, ms, told, base, since, short, opening });
let progressTimer = null; // progress arrives many times a second; the full state only when a step changes
const jobsChanged = progress => {
  if (!progress) return fromClaude() || pushState();
  progressTimer ??= setTimeout(() => {
    progressTimer = null;
    const n = jobs.now;
    if (n) main.webContents.send('progress', { id: path.basename(n.dir), ...jobOf(n) });
    tray.update();
  }, 250);
};

// For what the user must know while the window is hidden.
function tell(text) {
  notice = text;
  offered = null;
  pushState();
  aside(text);
}
const aside = text => { if (!main.isVisible() || main.isMinimized()) tray.tell(text, { icon: 'warning' }); };

// Local notes for finding out why something went wrong. Never leaves the computer.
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
  win.removeMenu();
  win.loadFile(path.join(WINDOW, file));
  return win;
}

// `--background` of ../kit/ui/tokens.css, light and dark: the window has its colour before its page has a stylesheet.
const BACKGROUND = { light: '#EEF0EE', dark: '#0F1419' };
const overlay = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1d1d1f', height: 46 });

function createMain() {
  const room = screen.getPrimaryDisplay().workAreaSize;
  main = page('index.html', {
    width: Math.min(1080, room.width), height: Math.min(720, room.height), minWidth: 720, minHeight: 440, title: NAME, icon: path.join(BRAND, 'notal.ico'),
    backgroundColor: BACKGROUND[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'], backgroundMaterial: 'none', titleBarStyle: 'hidden', titleBarOverlay: overlay(),
  });
  if (opening) main.once('ready-to-show', () => main.show());
  if (!MAC) nativeTheme.on('updated', () => main.setTitleBarOverlay(overlay())); // a Mac draws its buttons itself
  // nothing is drawn for a window nobody sees
  for (const event of ['show', 'restore', 'focus', 'hide', 'minimize'])
    main.on(event, () => main.webContents.send('visible', main.isVisible() && !main.isMinimized()));
  main.on('focus', () => { lookLinked(); fromClaude() || pushState(); }); // folders may have been moved or deleted meanwhile
  main.on('close', e => { // the recorder lives in this window
    if (quitting) return;
    e.preventDefault();
    main.hide();
    if (settings.toldTray) return;
    set({ toldTray: true });
    tray.tell(t().stillHere);
  });
  main.webContents.on('render-process-gone', () => { if (rec) finish('render-process-gone'); startAgain(); });
}

// The window begins anew; what it was doing for a job is lost.
function startAgain() { loading(); if (converting) converted('window'); main.reload(); }

const list = type => desktopCapturer.getSources({ types: [type], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);

async function openAsk(appId) {
  if (rec || asking) return prompt?.focus();
  asking = { app: appId };
  if (appId) asked.add(appId);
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
  if (MAC) prompt.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  prompt.on('closed', () => { prompt = null; asking = null; pushState(); });
  prompt.webContents.once('did-finish-load', async () => {
    prompt.webContents.send('ask', { app: APPS[appId] ?? null, name, sources, ...worn() });
    if (appId) prompt.showInactive(); else prompt.show(); // never take the keyboard away from the meeting
    if (!entries) return;
    calendar = await entries;
    const known = calendarName(appId, calendar, Date.now());
    if (known && prompt && asking?.app === appId) prompt.webContents.send('ask:name', known);
  });
}

// ---- recording ----

const generic = appId => `${APPS[appId]} ${t().meeting}`;

// "Record" pressed by hand. In a meeting it starts at once; the calendar or Teams gives the name later. Otherwise it asks what to record.
function recordNow() {
  if (rec) return;
  const appId = liveApp() ?? openApps()[0];
  if (!appId) return openAsk(null);
  tracker.adopt(appId, Date.now());
  asked.add(appId);
  dropQuestion();
  startRecording({ app: appId, name: meetingName(appId, windows, generic(appId)), edited: false, source: 'auto' });
}

const dropQuestion = () => { if (asking) { asking = null; prompt?.close(); } };

// The meeting window to record. The app's main window (chats, calendar) is only taken while no meeting window has been seen yet.
function autoWindow() {
  const w = bestWindow(windows, rec?.app);
  if (!w) return null;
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
    file.on('error', e => finish(e.message));
    sound?.on('error', () => { if (rec) rec.sound = null; });
    writeInfo(dir, { name, app: appId, start: begun.toISOString() });
  } catch (e) {
    rec = null;
    note(`start: ${e.message}`);
    notice = t().errStart;
    main.show();
    return pushState();
  }
  // read while it is on the screen: Zoom keeps no chat of its own
  if (appId === 'zoom' && !MAC) rec.chat = watchZoomChat({ me: t().me, note, documents: app.getPath('documents') });
  if (rec.sound) {
    const mine = rec, { sound, dir } = rec, hint = headset(), { pcm, language } = jobs.hearing(dir), screen = spoken(),
      show = () => { if (rec === mine) main.webContents.send('spoken', screen.lines()); };
    // The captions know Turkish only, and nobody needs them while the window is away.
    if (language === 'tr' && !missing(CAPTIONS).length) rec.captions = goLive({
      samples: () => Math.floor(sound.bytesWritten / 4), log: note,
      wanted: () => (battery.charging || battery.level > 0.25) && main.isVisible() && !main.isMinimized(),
      start: options => startEngine('captions', { pcm }, { ...options, onLog: note }),
      onState: s => {
        screen.hear(s);
        show();
        const echo = hint(s.echo);
        if (rec === mine && echo !== Boolean(mine.echo)) { mine.echo = echo; note(`echo ${echo}`); pushState(); }
      },
      onEnd: () => { screen.clear(); show(); },
    });
  }
  rec.disk = watchDisk({
    folder: settings.folder, perHour: perHour(settings),
    onLow: minutes => tell(t().diskLow.replace('{n}', minutes)),
    onNoPicture: first => { main.webContents.send('rec:blind'); tell(first ? t().diskNone : t().diskSoundOnly); },
    onFull: () => { tell(t().diskFull); stopRecording(); },
  });
  if (appId && !edited) todaysCalendar().then(list => { calendar = list; });
  last = notice = null;
  if (!maySee()) tell(t().errScreen);
  micOn = settings.mic;
  note(`record ${appId} source=${source === 'auto' ? 'auto' : 'chosen'}`);
  watcher.keepTimer(true);
  const mine = rec,
    how = {
      ...box(settings.quality, display()), fps: settings.fps, videoBitrate: videoBitrate(settings),
      settle: source === 'auto' && grows(autoWindow()) ? 2500 : 300, systemAudio: settings.systemAudio, mic: settings.mic,
    };
  // the window may be on its way back after a fault
  ready.then(() => { if (rec === mine && !mine.stopping) main.webContents.send('rec:start', how); });
  pushState();
}

// A meeting window too small for the chosen quality is maximized once. A Mac lets no app do that to another.
const grows = w => Boolean(!MAC && settings.enlarge && w && !w.min && w.h < box(settings.quality, display()).height * 0.92 && meetingOpen([w], rec.app));

function stopRecording() {
  if (!rec || rec.stopping) return;
  rec.stopping = true;
  main.webContents.send('rec:stop');
  pushState();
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

// Teams keeps the chat on this computer; what was written during the recording goes next to the video.
function keepChat(dir, teams) {
  keepMessages(dir, teams?.messages);
  writeInfo(dir, { chatRead: true, people: (teams?.people ?? []).filter(n => !isUser(n, os.userInfo().username)) });
}

// "Konuşmacı 2" gets a name, or turns out to be someone else. The voice is remembered with it, unless it sounds like someone different.
function nameSpeaker(dir, who, name) {
  const print = readRecord(dir).machine?.prints?.[who];
  if (!print || !name || /^(me|room\d+)$/.test(who)) return;
  const known = voices.find(v => v.name === name);
  if (known && like(known.print, print) < 0.35) return;
  learned = { dir, before: voices };
  keepVoices(remember(voices, name, print));
  learned.after = voices;
}
const keepVoices = list => { voices = list; saveVoices(voicesFile, voices); };
const taught = []; // spellings made a rule in this session, for when they are taken back
let learned = null; // the last voice, for when the name is taken back

async function finish(error) {
  if (!rec) return;
  const r = rec;
  r.captions?.cancel();
  rec = null;
  powerSaveBlocker.stop(r.blocker);
  watcher.keepTimer(false);
  r.disk?.stop();
  if (error) main.webContents.send('rec:stop');
  const close = s => new Promise(done => (!s || s.destroyed ? done() : s.end(done)));
  await Promise.all([close(r.file), close(r.sound)]);
  try {
    if (!r.bytes) { // nothing was recorded: leave no empty folder
      r.chat?.stop();
      await fs.promises.rm(r.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } else {
      writeInfo(r.dir, { seconds: Math.round((Date.now() - (r.since ?? r.begun)) / 1000), todo: ALL });
      last = path.basename(r.dir);
      const facts = (async () => { // name, people and chat; the transcript waits for them, the folder gets its final name after it
        const teams = r.app === 'teams' && !quitting ? await teamsMeeting(r.begun, Date.now(), r.seenName) : null, zoom = await r.chat?.stop();
        writeInfo(r.dir, { name: finalName(r, teams) });
        if (teams) keepChat(r.dir, teams);
        keepMessages(r.dir, zoom);
      })();
      if (!quitting) jobs.add(r.dir, ALL, facts.catch(() => {}));
      await facts;
    }
  } catch (e) { error ??= e.message; } // a full disk must still end in a message, not in a window that says "recording"
  // warnings about a recording end with it
  if (error) {
    note(`recording: ${error}`);
    notice = t().errRecord;
    if (!quitting) main.show();
  } else if (![t().diskFull, t().errDetector, t().errModels, t().errSummary].includes(notice)) notice = null;
  pushState();
  if (quitting) return app.quit();
  const next = active.find(a => tracker.isLive(a) && !asked.has(a)); // a second meeting began during this one
  if (next && !r.slept) openAsk(next);
}

// A folder whose name was learned during the meeting. Windows refuses while a file in it is open, then the old name stays.
async function named(dir) {
  const { name, start } = readInfo(dir), date = new Date(start ?? Date.now());
  if (!name || path.basename(dir).replace(/ \(\d+\)$/, '') === folderName(name, date)) return dir;
  main.webContents.send('release', path.basename(dir));
  flush();
  let to = dir;
  for (let i = 0; i < 12 && to === dir; i++) { // a virus scanner may hold a new file for a moment
    await wait(250);
    if (!fs.existsSync(dir)) return dir;
    to = renameMeetingFolder(dir, name, date);
  }
  forget(dir);
  if (last === path.basename(dir)) last = path.basename(to);
  return to;
}

// ---- sleep ----

// Asleep nothing can be recorded. The file is closed before that, and a second one begins when the computer wakes up in the same meeting.
function sleep() {
  if (!rec || rec.stopping) return;
  const { app: a, name, edited, source } = rec;
  asleep = { app: a, name, edited, source: a && source.startsWith('window:') ? 'auto' : source };
  rec.slept = true;
  note('sleep');
  stopRecording();
}
function wake() {
  const before = asleep, until = Date.now() + 180000; // the meeting needs a moment to connect again
  asleep = null;
  if (!before) return;
  note('awake');
  const look = setInterval(() => {
    if (quitting || Date.now() > until || rec && !rec.stopping) return clearInterval(look);
    if (rec) return;
    if (before.app && !openApps().includes(before.app)) return;
    clearInterval(look);
    if (before.app) { asked.add(before.app); tracker.adopt(before.app, Date.now()); }
    dropQuestion();
    startRecording(before);
    tell(t().sleptPart);
  }, 3000);
}

// A Mac asks the user whether notal may record the screen; until then there is no screen and no window to record.
const maySee = () => !MAC || systemPreferences.getMediaAccessStatus('screen') === 'granted';

async function lineUp(kind, screens) {
  if (!maySee()) return null;
  if (kind === 'sound') return screens[0] ? { video: screens[0], audio: 'loopback' } : null;
  if (rec.app && rec.source.startsWith('window:') && !windows.some(w => rec.source === `window:${w.hwnd}:0`)) rec.source = 'auto'; // the chosen window is gone
  // closed: go on with the screen
  if (rec.source.startsWith('window:') && !rec.app && !(await list('window')).some(s => s.id === rec.source)) {
    rec.source = (await list('screen'))[0].id;
    tell(t().errWindow);
  }
  if (rec.source !== 'auto') return { video: { id: rec.source, name: '' } };
  const w = rec.current = autoWindow();
  if (!w || w.min) return null;
  if (!rec.enlarged && grows(w)) { rec.enlarged = true; watcher.maximize(w.hwnd); }
  return { video: { id: `window:${w.hwnd}:0`, name: w.title } };
}

// Models are built for this computer once, while nothing else is going on; anything that begins meanwhile comes first.
const started = Date.now();
let building = null, built = false;
function buildModels() {
  const idle = !rec && !liveApp() && !asking && !jobs.now, room = process.availableMemory() / 2 ** 30;
  if (building) { // the building itself takes memory: only a real shortage ends it, and then for good
    if (idle && room > 1) return;
    if (idle) { built = true; note('models: short of memory'); }
    building.stop();
    building = null;
    return;
  }
  if (built || !idle || room < 8 || Date.now() - started < 45000 || !settings.transcript) return;
  if (prepared()) { built = true; return; }
  // a failure is not repeated before the next start
  const mine = building = prepare({ onLog: note });
  note('models: building');
  mine.done.then(() => { built = true; note('models: ready'); }, e => { if (building === mine) { built = true; note(`models: ${e.message}`); } })
    .finally(() => { if (building === mine) building = null; });
}

// ---- detector ----

function onEvents(events) {
  for (const { type, app: a } of events) {
    note(`${type} ${a}`);
    if (type === 'start') {
      if (rec && !rec.app) { rec.app = a; asked.add(a); } // recording began before joining: it ends with this meeting
      else if (!rec && !asking) openAsk(a);
    } else {
      asked.delete(a);
      if (asking?.app === a) dropQuestion();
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

// ---- icon next to the clock ----

const worn = () => { const { lang, motion, palette, flat } = settings; return { lang, motion, palette, flat }; }; // what the small windows wear
function menuState() {
  const now = jobs.now, id = now && path.basename(now.dir), newest = recordings()[0];
  return {
    ...look(), mic: micOn, ...worn(),
    last: newest ? { id: newest.id, name: newest.name } : null,
    job: now ? { id, name: readInfo(now.dir).name ?? id, ...jobOf(now) } : null,
  };
}

const openFolder = () => { fs.mkdirSync(settings.folder, { recursive: true }); shell.openPath(settings.folder); };
const goTo = what => { showMain(); main.webContents.send('go', what); };
const MENU = {
  record: recordNow, stop: stopRecording, open: showMain, quit: () => app.quit(), close: () => {}, folder: openFolder,
  settings: () => goTo({ settings: true }), show: ({ id }) => goTo({ id }),
};

async function onBalloon() {
  const dir = offered;
  offered = null;
  if (!dir || !fs.existsSync(dir)) return showMain();
  if (await askClaude(dir) !== 'open') goTo({ id: path.basename(dir) });
}

// What an earlier run left: transcripts and summaries, and the chat of Teams meetings that ended with the app.
async function resume() {
  clearBroken(settings.folder);
  // the app ended during that recording
  for (const dir of unfinished(settings.folder)) {
    if (dir === rec?.dir) continue;
    if (!readInfo(dir).seconds && has(dir, 'sound')) writeInfo(dir, { seconds: Math.round(fs.statSync(fileOf(dir, 'sound')).size / 64000) });
    jobs.add(dir);
  }
  for (const { dir, app: a } of recordings()) {
    const i = readInfo(dir);
    if (a !== 'teams' || i.chatRead || !i.start || !i.seconds) continue;
    const from = Date.parse(i.start), teams = await teamsMeeting(from, from + i.seconds * 1000);
    if (teams && fs.existsSync(dir)) { keepChat(dir, teams); pushState(); }
    else if (Date.now() - from > 3 * 864e5) writeInfo(dir, { chatRead: true }); // Teams no longer has it
  }
}

let startBlocked = false; // Windows itself can forbid it, in the task manager
function applyAutoStart(asked) {
  if (TEST) return;
  if (MAC) return asked && app.setLoginItemSettings({ openAtLogin: settings.autoStart });
  const entry = { path: process.execPath, args: [app.getAppPath(), HIDDEN] };
  const blocked = () => settings.autoStart && app.getLoginItemSettings(entry).launchItems?.some(i => i.name === NAME && !i.enabled) === true;
  startBlocked = blocked();
  if (startBlocked && !asked) return; // writing the entry would lift the block, and that is for the user to decide
  app.setLoginItemSettings({ openAtLogin: settings.autoStart, name: NAME, ...entry }); // Electron adds the quotes
  startBlocked = blocked();
}

const applyTheme = () => { nativeTheme.themeSource = settings.theme === 'auto' ? 'system' : settings.theme; };

// Old videos go to the Recycle Bin, never deleted for good. Transcript and summary stay.
async function tidyVideos() {
  for (const file of expired(settings.folder, settings.keepVideo, Date.now())) await shell.trashItem(file).catch(() => {});
}

// ---- the window's part of keeping the sound: it can turn samples into a small file and back ----

// whoever waited for the window before waits for the next one
let converting = null, ready, isReady;
const loading = () => { const before = isReady; ready = new Promise(r => { isReady = () => { before?.(); r(); }; }); };
loading();
// a worker that was given up must not write into the next recording
let conversion = 0;
const inTime = id => { if (converting?.id !== id) throw new Error('over'); };
const sound = keptSound(async kind => {
  await ready; // a job left over from last time begins before the window is there
  await new Promise((done, bad) => {
    const quiet = silence();
    converting = { id: ++conversion, done, bad, quiet, watch: setInterval(() => { if (quiet.ms > 60000) converted('no answer'); }, 5000) };
    main.webContents.send('sound', { id: conversion, kind, size: sound.size() });
  });
});
const converted = error => {
  const c = converting;
  converting = null;
  clearInterval(c?.watch);
  if (error) c?.bad(new Error(String(error))); else c?.done();
};

// ---- wiring ----

const from = (win, fn) => (e, data) => { if (e.sender === win()?.webContents && ourPage(e.senderFrame?.url)) return fn(data); };
const onMain = (channel, fn) => ipcMain.on(channel, from(() => main, fn));
const withRecording = fn => id => { const dir = recordingDir(settings.folder, id); return dir ? fn(dir) : null; };
const onRecording = (channel, fn) => ipcMain.handle(channel, from(() => main, ({ id, ...rest }) => {
  const dir = recordingDir(settings.folder, id);
  return dir ? fn(dir, rest) : null;
}));
const seen = dir => ({ ...view(dir), known: names() });
const copy = ({ text, html }) => clipboard.write([new ClipboardItem({ 'text/plain': String(text), ...(html ? { 'text/html': String(html) } : {}) })]);

function wire() {
  onMain('ready', () => { isReady(); pushState(); opening = false; });
  onMain('settings', patch => {
    const before = settings.autoStart;
    set({ ...patch, folder: settings.folder }); // the folder is only chosen in the dialog
    if (settings.autoStart !== before) applyAutoStart(true);
    applyTheme();
    pushState();
  });
  onMain('folder:pick', async () => {
    const r = await dialog.showOpenDialog(main, { defaultPath: settings.folder, properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled) { set({ folder: r.filePaths[0] }); watchClaude(); pushState(); }
  });
  onMain('folder:open', openFolder);
  onMain('show', withRecording(dir => shell.showItemInFolder(fileOf(dir, has(dir, 'video') ? 'video' : 'transcript'))));
  onMain('copy', copy);
  onMain('retry', withRecording(dir => { writeInfo(dir, { error: null, tries: 0 }); jobs.add(dir); pushState(); }));
  ipcMain.handle('texts', from(() => main, withRecording(seen)));
  // The user's hand: corrections of the transcript and of the summary, each of which can be taken back.
  onRecording('change', (dir, { edit, notes, spell, unfix }) => {
    if (!jobs.settled(dir)) return null;
    const mine = edit && cleanEdit(edit), places = change(dir, {
      edit: mine, notes: notes && cleanNote(notes), unfix: unfix === true,
      spell: spell && { from: String(spell.from).slice(0, 60), to: String(spell.to).slice(0, 60) },
    }, settings.lang);
    if (mine?.op === 'name') nameSpeaker(dir, mine.who, mine.name);
    if (spell) {
      taught.push({ dir, to: spell.to, from: spell.from, before: settings.spellings.find(x => x.from === spell.from) });
      set({ spellings: [...settings.spellings.filter(x => x.from !== spell.from), spell] });
    }
    if (mine?.op === 'name' || spell) pushState();
    return { ...seen(dir), places };
  });
  onRecording('undo', dir => {
    if (!jobs.settled(dir)) return null;
    const what = undo(dir, settings.lang);
    if (what?.name && learned?.dir === dir && learned.after === voices) keepVoices(learned.before);
    const rule = what?.spell && taught.findLast(x => x.dir === dir);
    if (rule) {
      taught.splice(taught.indexOf(rule), 1);
      set({ spellings: [...settings.spellings.filter(x => x.from !== rule.from), ...(rule.before ? [rule.before] : [])] });
    }
    if (what?.name || what?.spell) pushState();
    return seen(dir);
  });
  onRecording('again', (dir, { steps, speech, terms }) => {
    if (jobs.touches(dir)) return false;
    if (steps === 'summary') writeInfo(dir, { wanted: true });
    if (typeof terms === 'string') set({ terms });
    if (['tr', 'en'].includes(speech)) writeInfo(dir, { speech });
    writeInfo(dir, { error: null, tries: 0 });
    jobs.add(dir, { summary: ['summary'], second: ['restore', 'second', 'keep'] }[steps] ?? ['restore', ...ALL]);
    pushState();
    return true;
  });
  // The whole folder goes to the Recycle Bin, from where it can be brought back.
  onRecording('delete', async dir => {
    if (rec?.dir === dir) return false;
    dir = await jobs.drop(dir);
    forget(dir);
    let gone = false;
    for (let i = 0; i < 12 && !gone; i++) { // the video may still be open for a moment
      await wait(i ? 250 : 0);
      gone = await shell.trashItem(dir).then(() => true, () => !fs.existsSync(dir));
    }
    if (gone && last === path.basename(dir)) last = null;
    if (!gone) aside(t().binFailed);
    pushState();
    return gone;
  });
  // A message to send by hand: the text is on the clipboard, the program it goes to opens. Nothing is sent from here.
  onRecording('draft', async (dir, { owner, to }) => {
    const d = draftOf(dir, settings.lang, owner ? String(owner) : null, to === 'copy');
    if (!d) return false;
    await copy(d);
    if (['mail', 'teams'].includes(to) && !TEST)
      shell.openExternal(to === 'teams' ? 'msteams:' : `mailto:?subject=${encodeURIComponent(d.subject)}`).catch(() => {});
    return true;
  });
  // The user's own Claude: the extension once, then a conversation per meeting. Installing and sending are clicks in the Claude app.
  ipcMain.handle('claude:look', from(() => main, async () => { await lookClaude(); }));
  ipcMain.handle('claude:connect', from(() => main, async () => {
    try {
      const file = await makeExtension(app.getPath('downloads'), { NOTAL_SETTINGS: settingsFile, NOTAL_FOLDER: settings.folder }), at = await lookClaude();
      awaitLink(at);
      if (TEST || await launch(at, file)) return 'open';
      shell.showItemInFolder(file);
      return 'missing';
    } catch (e) { note(`claude: ${e.message}`); return 'failed'; }
  }));
  onRecording('claude', askClaude);
  ipcMain.handle('sound:read', from(() => main, ({ id, range }) => { inTime(id); return sound.read(range); }));
  ipcMain.handle('sound:write', from(() => main, ({ id, piece }) => { inTime(id); return sound.write(piece); }));
  onMain('sound:done', ({ id, error }) => { if (converting?.id === id) converted(error); });
  onMain('sound:progress', ({ id, at }) => { if (converting?.id === id) { converting.quiet.reset(); jobs.progress(Number(at) || 0); } });
  onMain('rec:strain', () => rec?.captions?.strain());
  onMain('rec:ended', seconds => { if (rec) writeInfo(rec.dir, { videoEnd: Math.round(Number(seconds) || 0) }); });
  onMain('battery', b => { battery = { level: Number(b.level), charging: Boolean(b.charging) }; });
  onMain('ask:open', recordNow);
  onMain('rename', ({ id, name }) => {
    const dir = recordingDir(settings.folder, id), wanted = String(name).trim().slice(0, 80);
    if (!dir || !wanted || jobs.touches(dir)) return pushState();
    flush();
    const to = renameMeetingFolder(dir, wanted, new Date(readInfo(dir).start ?? fs.statSync(dir).birthtime));
    writeInfo(to, { name: wanted });
    forget(dir);
    writeTexts(to, settings.lang);
    last = path.basename(to);
    pushState();
  });
  onMain('mic', on => { micOn = Boolean(on); tray.update(); });
  onMain('level', v => tray.level(Number(v) || 0));
  ipcMain.on('menu:height', from(tray.window, tray.place));
  ipcMain.on('menu:do', from(tray.window, ({ act, id }) => {
    if (act === 'mic') return main.webContents.send('go', { mic: !micOn });
    if (!Object.hasOwn(MENU, act)) return;
    tray.hide();
    MENU[act]({ id });
  }));
  const adding = importFile({ folder: () => settings.folder, onDone: dir => { last = path.basename(dir); jobs.add(dir); pushState(); } });
  for (const [step, run] of Object.entries(adding)) ipcMain.handle(`import:${step}`, from(() => main, run));
  onMain('voices:forget', () => { voices = []; fs.rmSync(voicesFile, { force: true }); pushState(); });
  onMain('stop', stopRecording);
  onMain('rec:started', headset => { if (rec) { rec.since = Date.now(); writeInfo(rec.dir, { room: settings.mic && !headset }); pushState(); } });
  onMain('rec:chunk', b => { if (rec && !rec.file.destroyed) { rec.bytes += b.byteLength; rec.file.write(bytesOf(b)); } });
  onMain('rec:sound', s => { if (rec?.sound && !rec.sound.destroyed) rec.sound.write(bytesOf(s)); });
  onMain('rec:finished', ({ error, frames, dropped }) => { if (frames) note(`pictures ${frames}, lost ${dropped}`); finish(error); });
  // the window shows the silence itself, for as long as it lasts
  onMain('rec:warn', kind => {
    if (!rec) return;
    if (kind !== 'silent') return tell({ mic: t().errMic, system: maySee() ? t().errSystem : t().errScreen }[kind] ?? t().errRecord);
    aside(t().silent);
  });
  ipcMain.handle('rec:source', from(() => main, async kind => {
    if (!rec) return false;
    const screens = kind === 'sound' ? await list('screen') : [];
    grant = rec && await lineUp(kind, screens);
    return Boolean(grant);
  }));
  ipcMain.on('ask:height', from(() => prompt, h => {
    const b = prompt.getBounds(), height = Math.min(500, Math.ceil(h));
    prompt.setBounds({ ...b, y: b.y + b.height - height, height });
  }));
  ipcMain.on('ask:answer', from(() => prompt, a => {
    const appId = asking?.app ?? null;
    dropQuestion();
    if (a.record && !rec) startRecording({ app: appId, name: String(a.name).trim() || t().manualName, edited: Boolean(a.edited), source: String(a.source) });
  }));

  session.defaultSession.setDisplayMediaRequestHandler((_, cb) => { const g = grant; grant = null; cb(g ?? {}); });
  // Recordings stay on this computer: the app has no reason to reach the network, so nothing in it can.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, cb) => cb({ cancel: true }));
  const allowed = (wc, permission) => wc === main?.webContents && ['media', 'display-capture', 'fullscreen'].includes(permission);
  session.defaultSession.setPermissionRequestHandler(async (wc, permission, cb) => {
    cb(allowed(wc, permission) && (!MAC || permission !== 'media' || await systemPreferences.askForMediaAccess('microphone')));
  });
  session.defaultSession.setPermissionCheckHandler(allowed);
  app.on('web-contents-created', (_, wc) => { wc.on('will-navigate', e => e.preventDefault()); wc.setWindowOpenHandler(() => ({ action: 'deny' })); });
}

if (!TEST && handOver() || !app.requestSingleInstanceLock()) app.quit();
else {
  for (const event of ['second-instance', 'activate']) app.on(event, () => { if (main) showMain(); }); // activate: its icon in the Dock of a Mac
  app.on('window-all-closed', () => {});
  app.on('before-quit', e => { if (rec) { e.preventDefault(); quitting = true; stopRecording(); } else { quitting = true; jobs?.quit(); } });
  app.on('will-quit', () => { flush(); watcher?.stop(); rec?.captions?.cancel(); });
  for (const event of ['uncaughtException', 'unhandledRejection']) process.on(event, e => note(`${event}: ${e?.stack ?? e}`)); // a recording goes on
  app.whenReady().then(() => { // top-level await would deadlock Electron's ES module loader
    settingsFile = path.join(app.getPath('userData'), 'settings.json');
    voicesFile = path.join(app.getPath('userData'), 'sesler.json');
    voices = loadVoices(voicesFile);
    settings = loadSettings(settingsFile, { folder: path.join(app.getPath('videos'), 'Toplantı Kayıtları') });
    // without its model, the largest one, everything else still works
    const summarizes = !missing(SUMMARY).length;
    jobs = new Jobs({
      settings: () => ({ ...settings, summary: settings.summary && summarizes }), busy: () => Boolean(rec), calm: () => Boolean(liveApp()), voices: () => voices, first: () => !prepared(),
      names: () => ({ me: t().me, others: t().others, speaker: t().speaker, room: t().inRoom }),
      engine: startEngine, sound, log: note,
      ...(TEST ? { free: () => Infinity } : {}), // GitHub's Mac has 7 GB in all: there the summary may be slow, but it is not refused
      onChange: jobsChanged, onDone: offerClaude, onNamed: named, onLost: () => setTimeout(resume, 2000),
      learn: print => keepVoices(remember(voices, '', print)),
    });
    tray = makeTray({
      page, brand: BRAND, t, look, state: menuState, act: MENU, onBalloon, onShown: on => main.webContents.send('listen', on && Boolean(rec)),
    });
    applyTheme();
    wire();
    opening = !process.argv.includes(HIDDEN) && !(MAC && app.getLoginItemSettings().wasOpenedAtLogin);
    // the usual menu of a Mac can load the window anew, in the middle of a recording
    if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate(['appMenu', 'editMenu', 'windowMenu'].map(role => ({ role }))));
    createMain();
    tray.draw();
    applyAutoStart();
    const transcribes = !missing().some(f => ![CAPTIONS, SUMMARY].some(m => f.name.startsWith(m)));
    if (!transcribes || !summarizes && settings.summary) { notice = transcribes ? t().errSummary : t().errModels; pushState(); }
    watcher = watchMeetings({ onReport, onError: () => { notice = t().errDetector; pushState(); } });
    setInterval(tick, 1000);
    powerMonitor.on('suspend', sleep);
    powerMonitor.on('resume', wake);
    main.on('session-end', () => { quitting = true; jobs.quit(); });
    lookLinked();
    fromClaude();
    watchClaude();
    resume();
    tidyVideos();
    setInterval(tidyVideos, 6 * 3600000);
  });
}
