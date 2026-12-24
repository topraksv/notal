// Name, chat and participants of the Teams meeting that was on between two moments, or null when Teams' cache cannot be read.
import { fork } from 'node:child_process';
import path from 'node:path';

export const teamsMeeting = (from, to, name = '') => new Promise(resolve => {
  const child = fork(path.join(import.meta.dirname, 'teams-worker.mjs'), [String(+from), String(+to), name], { silent: true });
  const timer = setTimeout(() => child.kill(), 20000); let answer = null;
  child.on('message', m => { answer = m; }); child.on('error', () => {}); child.on('exit', () => { clearTimeout(timer); resolve(answer); });
});
