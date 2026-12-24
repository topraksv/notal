// Main-process side of the kept sound. Raw samples (230 MB an hour) are needed only while a transcript is made. Afterwards a small file keeps the sound,
// the two sides on tracks of their own (about 22 MB an hour), so that a transcript can be made again. The window does the converting, sound-worker.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { FILES } from './library.mjs';

export function keptSound(run) { // run(kind, dir): asks the window, answers when done
  let now = null;
  const file = (dir, f) => path.join(dir, FILES[f]), begin = o => {
      if (now) throw new Error('busy');
      now = o;
    }, end = () => { const o = now; now = null; if (o?.in !== undefined) fs.closeSync(o.in); if (o?.out !== undefined) fs.closeSync(o.out); return o; };
  const open = (from, to) => ({ in: fs.openSync(from, 'r'), size: fs.statSync(from).size, out: fs.openSync(to, 'w'), to });
  const convert = async (kind, from, to) => {
    const part = `${to}.part`; fs.mkdirSync(path.dirname(to), { recursive: true }); begin(open(from, part)); let done = false;
    try { await run(kind); done = true; } finally { end(); if (!done) fs.rmSync(part, { force: true }); }
    if (!fs.statSync(part).size) { fs.rmSync(part, { force: true }); throw new Error('sound'); } fs.renameSync(part, to);
  };
  return {
    // Samples to the small file; the samples go once it is there.
    async keep(dir) {
      if (!fs.existsSync(file(dir, 'sound'))) return;
      if (!fs.existsSync(file(dir, 'kept'))) await convert('pack', file(dir, 'sound'), file(dir, 'kept'));
      fs.rmSync(file(dir, 'sound'), { force: true });
    },
    // Back to samples: from the small file, or from the video when the recording is older than this feature. Then everyone is on the computer side.
    async restore(dir) {
      if (fs.existsSync(file(dir, 'sound'))) return;
      const ours = fs.existsSync(file(dir, 'kept'));
      await convert(ours ? 'unpack' : 'mix', file(dir, ours ? 'kept' : 'video'), file(dir, 'sound'));
    },
    size: () => now?.size ?? 0,
    read: ([from, count]) => { const b = Buffer.alloc(Math.max(0, Math.min(count, now.size - from))); fs.readSync(now.in, b, 0, b.length, from); return b; },
    write: ({ data, position }) => { fs.writeSync(now.out, Buffer.from(data.buffer, data.byteOffset, data.byteLength), 0, data.byteLength, position); },
  };
}
export const canRestore = dir => ['sound', 'kept', 'video'].some(f => fs.existsSync(path.join(dir, FILES[f])));
