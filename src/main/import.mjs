// Main-process side of adding a file: a folder like that of a recording, a copy of the file as its video, and the sound for the transcript.
// Both get their real names only at the end, so a broken import never looks like a recording.
import fs from 'node:fs';
import path from 'node:path';
import { createMeetingFolder } from './files.mjs';
import { ALL, FILES, writeInfo } from './library.mjs';

// The app was closed in the middle of an import: what is left is a folder with nothing but the two unfinished files.
export function clearBroken(folder) {
  const parts = [`${FILES.video}.part`, `${FILES.sound}.part`];
  let dirs;
  try { dirs = fs.readdirSync(folder, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { return; }
  for (const d of dirs) {
    const dir = path.join(folder, d.name);
    try { const files = fs.readdirSync(dir); if (files.length && files.every(f => parts.includes(f))) fs.rmSync(dir, { recursive: true }); } catch {}
  }
}

export function importFile({ folder, onDone }) {
  let now = null; const part = (dir, f) => path.join(dir, `${FILES[f]}.part`), drop = async () => {
    const { dir, sound, copy } = now;
    now = null;
    // Windows does not remove a folder with open files
    await Promise.all([copy.catch(() => {}), sound.closed || new Promise(done => sound.once('close', done).destroy())]);
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return {
    // seconds: length of the file. ended: when it was last written, which is when most programs finish a recording.
    begin({ file, seconds, ended }) {
      if (now) throw new Error('busy');
      const name = path.parse(file).name.trim(),
        start = new Date(ended - seconds * 1000),
        dir = createMeetingFolder(folder(), name, start),
        sound = fs.createWriteStream(part(dir, 'sound'));
      const copy = fs.promises.copyFile(file, part(dir, 'video'));
      copy.catch(() => {});
      now = { dir, sound, copy, info: { name, app: null, start: start.toISOString(), seconds: Math.round(seconds), added: new Date().toISOString() } };
      sound.on('error', e => { if (now) now.failed = e; });
    },
    sound(data) {
      if (now.failed) throw now.failed;
      return new Promise(done => { now.sound.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength), () => done()); });
    },
    async end(failed) {
      if (!now) return;
      if (failed) return drop();
      const { dir, sound, copy, info } = now;
      try {
        await copy;
        await new Promise((done, bad) => { sound.on('error', bad); sound.end(done); });
        writeInfo(dir, { ...info, todo: ALL });
        for (const f of ['video', 'sound']) fs.renameSync(part(dir, f), path.join(dir, FILES[f]));
        now = null;
      }
      catch (e) { await drop(); throw e; }
      onDone(dir);
    },
  };
}
