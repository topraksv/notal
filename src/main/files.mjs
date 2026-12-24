// One folder per meeting: "Sprint Planlama 23.12.2026".
import fs from 'node:fs';
import path from 'node:path';

export function safeName(name) {
  const s = String(name ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `${s}_` : s;
}

const two = n => String(n).padStart(2, '0');
export const dayMonthYear = d => `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
export const folderName = (name, d) => `${safeName(name)} ${dayMonthYear(d)}`.trim();

export function createMeetingFolder(root, name, date = new Date()) {
  const base = path.join(root, folderName(name, date));
  fs.mkdirSync(root, { recursive: true });
  for (let i = 1; ; i++) {
    const dir = i === 1 ? base : `${base} (${i})`;
    try { fs.mkdirSync(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

// Gives a finished recording the name learned during the meeting. Keeps the old folder when Windows refuses.
export function renameMeetingFolder(dir, name, date) {
  const base = path.join(path.dirname(dir), folderName(name, date));
  for (let i = 1; i < 100; i++) {
    const to = i === 1 ? base : `${base} (${i})`;
    if (to === dir) return dir;
    if (fs.existsSync(to)) continue;
    try { fs.renameSync(dir, to); return to; } catch { return dir; }
  }
  return dir;
}
