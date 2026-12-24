// Name, chat and participants of the Teams meeting that was on between two moments, or null when Teams' cache cannot be read.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const teamsMeeting = (from, to, name = '') => new Promise(resolve => {
  const child = fork(fileURLToPath(new URL('./teams-worker.mjs', import.meta.url)), [String(+from), String(+to), name], { silent: true });
  const timer = setTimeout(() => child.kill(), 20000); let answer = null;
  child.on('message', m => { answer = m; }); child.on('error', () => {}); child.on('exit', () => { clearTimeout(timer); resolve(answer); });
});
