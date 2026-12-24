// Recordings on disk. Each folder holds the video and the texts; what the app needs besides them is in "veri".
import fs from 'node:fs';
import path from 'node:path';

export const FILES = {
  video: 'kayıt.mp4', transcript: 'transcript.md', summary: 'özet.md', chat: 'chat.md', info: 'bilgi.json',
  sound: 'ses.pcm', // samples as they were recorded; only until the texts exist
  kept: 'veri/ses.webm', steps: 'veri/adımlar.jsonl', machine: 'veri/transcript.json', edits: 'veri/düzeltmeler.json', notes: 'veri/özet.json', talk: 'veri/chat.json', claude: 'veri/claude.json',
};
export const fileOf = (dir, f) => path.join(dir, FILES[f]);
export const has = (dir, f) => fs.existsSync(fileOf(dir, f));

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

export function listRecordings(root) {
  let names; try { names = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { return []; }
  return names.map(id => ({ id, dir: path.join(root, id) })).filter(({ dir }) => has(dir, 'video') || has(dir, 'transcript')).map(({ id, dir }) => {
    const info = readInfo(dir), date = f => fs.statSync(fileOf(dir, f)).birthtime.toISOString();
    return {
      id, name: info.name ?? id, start: info.start ?? date(has(dir, 'video') ? 'video' : 'transcript'), seconds: info.seconds ?? null, app: info.app ?? null,
      speech: info.speech ?? null, claude: info.claude ?? null, transcript: has(dir, 'transcript'), summary: has(dir, 'summary'), chat: has(dir, 'chat'),
      video: has(dir, 'video'), videoEnd: info.videoEnd ?? null, todo: Boolean(left(dir)), error: info.error ?? null,
    };
  }).sort((a, b) => b.start.localeCompare(a.start));
}

// The id comes from the window, so it may only name a folder directly under the root.
export function recordingDir(root, id) {
  const dir = path.join(root, path.basename(String(id)));
  return path.basename(String(id)) === id && (has(dir, 'video') || has(dir, 'transcript')) ? dir : null;
}

export const ALL = ['transcript', 'summary', 'keep'];
// What is still to be done with a recording; null when nothing is.
export function left(dir) {
  const { todo } = readInfo(dir); if (todo) return todo.length ? todo : null;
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
