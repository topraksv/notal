// Room on the disk while a meeting is recorded: first a word, then no more picture, and only at the very end no more recording.
import fs from 'node:fs';

const MB = 2 ** 20, WARN = 2048 * MB, BLIND = 600 * MB, FULL = 150 * MB, START = 1024 * MB;

// perHour: GB of a recording in an hour. onLow(minutes), onNoPicture(atStart), onFull(): each at most once.
export function watchDisk({ folder, perHour, onLow, onNoPicture, onFull, space = async f => {
  const s = await fs.promises.statfs(f);
  return s.bavail * s.bsize;
} }) {
  let low = false, blind = false, over = false, first = true;
  async function look() {
    const free = await space(folder).catch(() => null);
    if (free === null || over) return;
    const start = first;
    first = false;
    if (free < FULL) { over = true; return onFull(); }
    if (!blind && free < (start ? START : BLIND)) { blind = true; return onNoPicture(start); }
    if (!low && !blind && free < WARN) { low = true; onLow(Math.max(1, Math.round((free - BLIND) / (perHour * 1024 * MB) * 60))); }
  }
  const ready = look(), timer = setInterval(look, 15000);
  return { look, ready, stop() { over = true; clearInterval(timer); } };
}
