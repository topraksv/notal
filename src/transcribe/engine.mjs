// Main-process side of the models: starts the process they run in, listens to it, ends it when it hangs.
import { app, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME } from '../app/brand/logo.mjs';
import { silence, stuck } from './patience.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
export const MODELS = path.join(ROOT, 'models');
const cache = (task = '') => path.join(process.env.LOCALAPPDATA ?? app.getPath('userData'), NAME, 'models', task); // models made ready for this computer's graphics chip; can be deleted at any time
const SILENT = 30000; // ms without any sign of life

// The first time on a computer a model is built for its graphics chip, which takes about two minutes. Done ahead, nobody waits for it after the first meeting.
const READY = 'hazır-2.txt'; // the number changes with the models
export const prepared = () => fs.existsSync(path.join(cache(), READY));
export function prepare(options) { const e = startEngine('prepare', { caches: { transcribe: cache('transcribe'), summarize: cache('summarize') } }, options); e.done.then(() => { fs.mkdirSync(cache(), { recursive: true }); fs.writeFileSync(path.join(cache(), READY), new Date().toISOString()); }).catch(() => {}); return e; }

// Returns { done, post, listen, stop }. done: the result, or an error when the process ends, hangs or reports one. listen: somebody else wants to hear about it from now on.
export function startEngine(task, job, options = {}) {
  const on = { onProgress() {}, onOpening() {}, onState() {}, onLog() {}, ...options };
  const child = utilityProcess.fork(path.join(HERE, 'worker.mjs'), [], { serviceName: 'Notal modelleri', stdio: 'pipe' }); const quiet = silence(); let end, said = '';
  child.stderr?.on('data', d => { said = (said + d).slice(-2000); });
  const done = new Promise((resolve, reject) => {
    const watch = setInterval(() => { if (quiet.ms > SILENT) end(new Error('no answer')); }, 5000);
    end = (error, result) => { clearInterval(watch); child.kill(); if (error) reject(error); else resolve(result); };
    child.on('message', m => {
      quiet.reset(); if (m.ready) return child.postMessage({ task, job: { models: MODELS, cache: cache(task), ...job } });
      if (stuck(m)) return end(new Error('no progress')); if ('opening' in m) on.onOpening(m.opening); if ('progress' in m) on.onProgress(m.progress); if (m.state || m.device) on.onState(m); if (m.log) on.onLog(m.log);
      if (m.fail) end(new Error(m.fail)); else if (m.done) end(null, m.done);
    });
    child.on('exit', code => { if (said) on.onLog(said); end(new Error(`engine ${code}`)); });
  });
  done.catch(() => {}); // the caller may only look at it later
  return { done, listen: more => Object.assign(on, more), post: m => { try { child.postMessage(m); } catch { /* already gone */ } }, stop: () => end(new Error('stopped')) };
}
