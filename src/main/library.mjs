// Recordings on disk. Each folder holds the video and the texts; what the app needs besides them is in "veri".
import fs from 'node:fs';
import path from 'node:path';

export const FILES = {
  video: 'kayıt.mp4', transcript: 'transcript.md', summary: 'özet.md', chat: 'chat.md', info: 'bilgi.json',
  sound: 'ses.pcm', // samples as they were recorded; only until the texts exist
  kept: 'veri/ses.webm', steps: 'veri/adımlar.jsonl', machine: 'veri/transcript.json', edits: 'veri/düzeltmeler.json', notes: 'veri/özet.json', talk: 'veri/chat.json',
  second: 'veri/ikinci.json',   // what the light model heard
  lines: 'veri/satırlar.json',  // both next to each other, for Claude to read; what it hands back:
  fixes: 'veri/claude-düzeltme.json', claude: 'veri/claude.json',
};
export const fileOf = (dir, f) => path.join(dir, FILES[f]);
export const has = (dir, f) => fs.existsSync(fileOf(dir, f));
export const bytesOf = b => Buffer.from(b.buffer, b.byteOffset, b.byteLength); // without copying

// Written next to the old one and then put in its place, so that a crash never leaves half a file.
export function replaceFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}
export function writeFile(dir, f, text) { if (!fs.existsSync(dir)) throw new Error('folder gone'); replaceFile(fileOf(dir, f), text); }
export const writeJson = (dir, f, value) => writeFile(dir, f, JSON.stringify(value));
export function readJson(dir, f, otherwise = null) {
  try { return JSON.parse(fs.readFileSync(fileOf(dir, f), 'utf8')) ?? otherwise; } catch { return otherwise; }
}

export const readInfo = dir => readJson(dir, 'info', {});
export function writeInfo(dir, patch) {
  if (!fs.existsSync(dir)) return patch;
  const info = { ...readInfo(dir), ...patch };
  writeFile(dir, 'info', JSON.stringify(info, null, 2));
  return info;
}

export const inside = (dir, options) => { try { return fs.readdirSync(dir, options); } catch { return []; } };
export function listRecordings(root) {
  return inside(root, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(({ name: id }) => {
    const dir = path.join(root, id), there = new Set(inside(dir)), is = f => there.has(FILES[f]);
    if (!is('video') && !is('transcript')) return [];
    const info = readInfo(dir), { name = id, seconds = null, app = null, speech = null, claude = null, fixed = null, videoEnd = null, error = null } = info;
    return {
      id, name, start: info.start ?? fs.statSync(fileOf(dir, is('video') ? 'video' : 'transcript')).birthtime.toISOString(), seconds, app, speech, claude, fixed,
      videoEnd, error, transcript: is('transcript'), summary: is('summary'), chat: is('chat'), video: is('video'), todo: Boolean(left(dir, info)),
    };
  }).sort((a, b) => b.start.localeCompare(a.start));
}

// The id comes from the window, so it may only name a folder directly under the root.
export function recordingDir(root, id) {
  const dir = path.join(root, path.basename(String(id)));
  return path.basename(String(id)) === id && (has(dir, 'video') || has(dir, 'transcript')) ? dir : null;
}

export const ALL = ['transcript', 'second', 'summary', 'keep'];
// What is still to be done with a recording; null when nothing is.
export function left(dir, { todo } = readInfo(dir)) {
  if (todo) return todo.length ? todo : null;
  return has(dir, 'sound') ? ALL : null; // the app ended during that recording
}
// After a restart. An error is tried once more; interruptions (the app closed in the middle of a long meeting) get a few more chances.
export const unfinished = root => listRecordings(root).map(r => path.join(root, r.id)).filter(dir => {
  const i = readInfo(dir);
  return left(dir) && (i.tries ?? 0) < (i.error ? 2 : 5);
});

// Videos past their time, with the sound kept for a new transcript: only once nothing is left to do.
// A file added from elsewhere may be old already: its days count from when it was added.
export const expired = (root, days, now) => (days ? listRecordings(root).filter(r => r.transcript && !r.todo)
  .map(r => ({ r, dir: path.join(root, r.id) }))
  .filter(({ r, dir }) => now - Date.parse(readInfo(dir).added ?? r.start) > days * 864e5)
  .flatMap(({ dir }) => ['video', 'kept'].filter(f => has(dir, f)).map(f => fileOf(dir, f)))
  : []);
