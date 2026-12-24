// The models run in a process of their own: when one of them fails, a recording goes on, and ending the process gives all memory back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { silence } from './patience.mjs';

const port = process.parentPort, send = m => port.postMessage(m);
const work = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; }; // ms of processor time
const quiet = silence(); let done = work(), opening = true, paused = false, written = 0, ended = false, stay = false, wake = () => {}, rush = () => {};
const alive = () => { quiet.reset(); done = work(); }; // called after every step of a model; the app ends this process when a step never returns
os.setPriority(process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); // the meeting itself and everything the user does come first
setInterval(() => send({ beat: quiet.ms, worked: work() - done, opening }), 2000);

const news = () => new Promise(r => { wake = r; });
async function whilePaused() { while (paused) { await news(); alive(); } }

// pcm: 16-bit samples of both sides. journal: finished steps, so that a crash or a closed app costs nothing. live: the file is still growing. stay: another
// meeting needs the graphics chip, or it failed: the processor does it all.
async function transcribe({ pcm, journal, live, room, me, stay: here = false, ...options }) {
  const { openTranscriber } = await import('./transcribe.mjs'), fd = fs.openSync(pcm, 'r'), size = () => Math.floor(fs.fstatSync(fd).size / 4); let notes = [];
  try {
    notes = fs.readFileSync(journal, 'utf8').split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  } catch { /* nothing done yet */ }
  fs.mkdirSync(path.dirname(journal), { recursive: true }); // an added file has no such folder yet
  const file = fs.openSync(journal, 'a'), read = (from, count) => {
    const b = Buffer.alloc(count * 4), n = fs.readSync(fd, b, 0, b.length, from * 4);
    alive();
    return new Int16Array(b.buffer, b.byteOffset, n >> 2 << 1);
  };
  const job = await openTranscriber({ ...options, read, notes, step: alive, pause: whilePaused, note: line => {
    fs.writeSync(file, '\n' + JSON.stringify(line));
    alive();
  }, log: text => send({ log: text }) });
  opening = false; send({ device: job.device }); if (live) rush = () => job.hurry(size());
  while (live && !ended) {
    if (paused || !written) { await news(); alive(); continue; }
    const upTo = written, state = await job.advance(upTo, { stop: () => paused || ended });
    alive();
    send({ state: { ...state, recorded: upTo / 16000, ...job.time } });
    if (written === upTo && !ended) await news();
  }
  const result = await job.finish(size(), { room, me, stay: here || stay, onProgress: p => send({ progress: p }) });
  fs.closeSync(fd);
  fs.closeSync(file);
  return result;
}

async function summarize(options) {
  const { openSummary } = await import('./summarize.mjs');
  return openSummary({ ...options, step: alive, pause: whilePaused, opened: () => {
    opening = false;
  }, onProgress: p => send({ progress: p }), log: text => send({ log: text }) });
}

// One model after the other, so that memory never holds both.
async function prepare({ models, caches }) {
  const [{ hasGraphics }, { openWhisper }, { openModel }] = await Promise.all([import('./runtime.mjs'), import('./whisper.mjs'), import('./summarize.mjs')]);
  if (!hasGraphics()) return true;
  await openWhisper(path.join(models, 'OpenVINO/whisper-large-v3-turbo-int8-ov'), { cache: caches.transcribe });
  await openModel(models, 'GPU', caches.summarize);
  return true;
}

port.on('message', ({ data }) => {
  if (data.written) written = data.written;
  if ('stay' in data) stay = Boolean(data.stay);
  if (data.ended) { ended = true; if (!stay) rush(); }
  if ('pause' in data) paused = data.pause;
  wake();
  if (data.task)
    ({ transcribe, summarize, prepare })[data.task](data.job).then(result => send({ done: result }), e => send({ fail: String(e?.message ?? e).split('\n')
      .slice(0, 3)
      .join(' ') }));
});
send({ ready: true });
