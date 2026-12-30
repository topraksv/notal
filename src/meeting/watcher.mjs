// Runs detector.ps1, or detector.js on a Mac, for as long as the app lives and hands over each report.
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';

export const MAC = process.platform === 'darwin';
const script = name => path.join(import.meta.dirname, name);
export const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');

export function watchMeetings({ onReport, onError }) {
  let child = null, stopped = false, retry = null, failures = 0;
  const start = () => {
    let lastErr = '', ended = false;
    const [program, ...how] = MAC ? ['/usr/bin/osascript', '-l', 'JavaScript', script('./detector.js')]
      : [POWERSHELL, '-NoProfile', '-NonInteractive', '-File', script('./detector.ps1'), '-ParentPid', String(process.pid)];
    child = spawn(program, how, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin.on('error', () => {});
    readline.createInterface({ input: child.stdout }).on('line', line => {
      let report;
      try { report = JSON.parse(line); } catch { return; }
      failures = 0;
      onReport(report);
    });
    child.stderr.on('data', d => { lastErr = (lastErr + d).slice(-2000); });
    const again = reason => {
      if (ended || stopped) return;
      ended = true; failures++;
      if (failures >= 3) onError(lastErr.trim() || reason);
      retry = setTimeout(start, Math.min(60000, 2000 * 2 ** failures));
    };
    child.on('error', e => again(e.message));
    child.on('exit', code => again(`detector exit ${code}`));
  };
  start();
  return { // a Mac needs no exact timers, and lets nobody move another app's window without a further permission: there both are not heard
    maximize: hwnd => { if (Number.isSafeInteger(hwnd)) child?.stdin.write(`max ${hwnd}\n`); },
    keepTimer: on => { child?.stdin.write(`timer ${on ? 'on' : 'off'}\n`); }, // exact timers while recording, also behind other windows
    stop: () => { stopped = true; clearTimeout(retry); child?.kill(); },
  };
}

// None on a Mac: its Outlook gives nothing away without a permission of its own.
export const todaysCalendar = () => MAC ? Promise.resolve([]) : new Promise(resolve => {
  execFile(POWERSHELL, [
    '-NoProfile', '-NonInteractive', '-File', script('./calendar.ps1'),
  ], { windowsHide: true, timeout: 15000, encoding: 'utf8', maxBuffer: 1 << 20 }, (_, out) => {
    try { const list = JSON.parse(out); resolve(Array.isArray(list) ? list : []); } catch { resolve([]); }
  });
});
