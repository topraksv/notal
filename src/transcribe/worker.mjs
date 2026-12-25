// The models run in a process of their own: when one of them fails, a recording goes on, and ending the process gives all memory back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CAPTIONS, SPEECH, SUMMARY } from './models.mjs';
import { silence } from './patience.mjs';

const port = process.parentPort, send = m => port.postMessage(m);
const work = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; }; // ms of processor time
const quiet = silence();
let done = work(), opening = true, paused = false, written = 0, wake = () => {};
const alive = () => { quiet.reset(); done = work(); }; // called after every step of a model; the app ends this process when a step never returns
os.setPriority(process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); // the meeting itself and everything the user does come first
setInterval(() => send({ beat: quiet.ms, worked: work() - done, opening }), 2000);

const log = text => send({ log: text });
const news = () => new Promise(r => { wake = r; });

// Sound on disk, 16-bit samples of both sides. The file may still be growing.
function openSound(file) {
  const fd = fs.openSync(file, 'r');
  return {
    size: () => Math.floor(fs.fstatSync(fd).size / 4),
    read(from, count) {
      const b = Buffer.alloc(count * 4), n = fs.readSync(fd, b, 0, b.length, from * 4);
      alive();
      return new Int16Array(b.buffer, b.byteOffset, n >> 2 << 1);
    },
    close: () => fs.closeSync(fd),
  };
}

// The light model with the sound it listens to.
async function lightModel({ pcm, models, cache }) {
  const [{ captions: follow }, { openEar }] = await Promise.all([import('./captions.mjs'), import('./zipformer.mjs')]), sound = openSound(pcm);
  const next = follow({ hear: await openEar(path.join(models, CAPTIONS, 'offline-full-context'), { cache }), read: sound.read });
  opening = false;
  return { next, ...sound };
}

// What is being said right now, until this process is ended. After a rest it goes on with the last seconds only.
async function captions(job) {
  const { next } = await lightModel(job);
  for (let upTo = 0; ;) {
    if (paused) send({ state: { words: [], open: [] } });
    while (paused) { await news(); alive(); }
    if (written === upTo) { await news(); alive(); continue; }
    upTo = written;
    const state = await next(upTo, { behind: 20 });
    alive();
    send({ state });
  }
}

// The whole recording once more with the light model: a second opinion for whoever corrects the transcript.
async function second(job) {
  const { next, size, close } = await lightModel(job), total = size(), part = 30 * 16000, all = [];
  for (let upTo = 0; upTo < total;) {
    upTo = Math.min(total, upTo + part);
    const { words, open } = await next(upTo, { all: upTo === total });
    alive();
    all.push(...words, ...open);
    send({ progress: upTo / total });
  }
  close();
  return all.map(({ c, start, end, text }) => ({ c, start: +start.toFixed(2), end: +end.toFixed(2), text }));
}

// pcm: the sound. journal: finished steps, so that a crash or a closed app costs nothing.
async function transcribe({ pcm, journal, room, me, ...options }) {
  const { openTranscriber } = await import('./transcribe.mjs'), { size, read, close } = openSound(pcm);
  let notes = [];
  try {
    notes = fs.readFileSync(journal, 'utf8').split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  } catch { /* nothing done yet */ }
  fs.mkdirSync(path.dirname(journal), { recursive: true }); // an added file has no such folder yet
  const file = fs.openSync(journal, 'a');
  const note = line => { fs.writeSync(file, '\n' + JSON.stringify(line)); alive(); };
  const job = await openTranscriber({ ...options, read, notes, note, step: alive, log });
  opening = false;
  const result = await job.finish(size(), { room, me, onProgress: p => send({ progress: p }) });
  close();
  fs.closeSync(file);
  return result;
}

// The notes. notes.mjs decides what to ask the language model.
async function summarize({ models, cache, device, ...meeting }) {
  const [{ hasGraphics }, { openGemma }, { takeNotes }] = await Promise.all([import('./runtime.mjs'), import('./gemma.mjs'), import('./notes.mjs')]);
  const where = device ?? (hasGraphics() ? 'GPU' : 'CPU'), began = performance.now();
  const { ask, count } = await openGemma(path.join(models, SUMMARY), { device: where, cache }), start = performance.now();
  opening = false;
  alive();
  log(`notes: model on ${where} after ${Math.round(start - began)} ms`);
  const notes = await takeNotes((rules, questions, options) => ask(rules, questions, { step: alive, ...options }), meeting, {
    onProgress: p => send({ progress: p }), log,
  });
  log(`notes: ${count.questions} questions, read ${count.read}, wrote ${count.wrote} in ${Math.round(performance.now() - start)} ms`);
  return notes;
}

// One model after the other, so that memory never holds both.
async function prepare({ models, caches }) {
  const [{ hasGraphics }, { openWhisper }, { openGemma }] = await Promise.all([import('./runtime.mjs'), import('./whisper.mjs'), import('./gemma.mjs')]);
  if (!hasGraphics()) return true;
  await openWhisper(path.join(models, SPEECH), { cache: caches.transcribe });
  await openGemma(path.join(models, SUMMARY), { device: 'GPU', cache: caches.summarize });
  return true;
}

port.on('message', ({ data }) => {
  if (data.written) written = data.written;
  if ('pause' in data) paused = data.pause;
  wake();
  if (data.task) {
    const failed = e => send({ fail: String(e?.message ?? e).split('\n').slice(0, 3).join(' ') });
    ({ captions, transcribe, second, summarize, prepare })[data.task](data.job).then(result => send({ done: result }), failed);
  }
});
send({ ready: true });
