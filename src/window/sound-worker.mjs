// Turns the raw samples of a recording into a small file and back. The two sides stay apart on tracks of their own, because they tell who was at this computer.
// Reads and writes through the app, a piece at a time: an hour of samples never has to fit in memory.
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, CustomSource, Input, Output, Quality, StreamTarget, WebMOutputFormat,
} from '../../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs';
import { toSpeech } from './resample.mjs';

// several questions may be open at once: the library writes while the next piece is read
const RATE = 16000, PIECE = RATE * 4 * 10, waiting = new Map();
let asked = 0;
const ask = (what, data, move = []) => new Promise((ok, bad) => {
  const id = ++asked;
  waiting.set(id, m => (m.error ? bad(new Error(m.error)) : ok(m.value)));
  postMessage({ id, [what]: data }, move);
});

async function pack(size) {
  const write = ({ data, position }) => { const piece = data.slice(); return ask('write', { data: piece, position }, [piece.buffer]); };
  const out = new Output({
    format: new WebMOutputFormat(), target: new StreamTarget(new WritableStream({ write }), { chunked: true, chunkSize: 2 ** 20 }),
  });
  const sides = [0, 1].map(() => new AudioSampleSource({ codec: 'opus', quality: new Quality({ bitrate: 24000 }) }));
  sides.forEach(s => out.addAudioTrack(s));
  await out.start();
  for (let at = 0; at < size; at += PIECE) {
    const bytes = await ask('read', [at, PIECE]), all = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2 << 1), n = all.length / 2;
    if (!n) break;
    for (const [c, side] of sides.entries()) {
      const one = new Int16Array(n);
      for (let i = 0; i < n; i++) one[i] = all[i * 2 + c];
      const sample = new AudioSample({ data: one, format: 's16', numberOfChannels: 1, sampleRate: RATE, timestamp: at / 4 / RATE });
      await side.add(sample);
      sample.close();
    }
    postMessage({ progress: at / size });
  }
  await out.finalize();
}

// One track per side in our own small file. Any other file is one mix: all of it goes to the computer side.
const mix = size => unpack(size, false);
async function unpack(size, ours = true) {
  const source = new CustomSource({ getSize: () => size, read: (a, b) => ask('read', [a, b - a]), prefetchProfile: 'fileSystem' });
  const input = new Input({ formats: ALL_FORMATS, source }), own = ours ? await input.getAudioTracks() : [null, await input.getPrimaryAudioTrack()];
  if (!own[1]) throw new Error('sound');
  const end = Math.ceil(await input.computeDuration() * RATE), readers = own.map(track => track && reader(track));
  let written = 0;
  while (written < end) {
    const n = Math.min(RATE * 10, end - written), block = new Int16Array(n * 2);
    for (const [c, r] of readers.entries()) if (r) {
      const part = await r(n);
      for (let i = 0; i < part.length; i++) block[i * 2 + c] = Math.max(-1, Math.min(1, part[i])) * 32767;
    }
    await ask('write', { data: block, position: written * 4 }, [block.buffer]);
    written += n;
    postMessage({ progress: written / end });
  }
}

// Gives the next n samples of a track at 16 kHz.
function reader(track) {
  const samples = new AudioSampleSink(track).samples(), convert = toSpeech();
  let rest = new Float32Array(0);
  return async n => {
    const parts = [rest];
    let have = rest.length;
    while (have < n) {
      const { value, done } = await samples.next();
      if (done) break;
      for (const p of convert(value)) { parts.push(p); have += p.length; }
    }
    const all = new Float32Array(have);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    rest = all.slice(n);
    return all.subarray(0, n);
  };
}

onmessage = ({ data }) => {
  if (data.kind) ({ pack, unpack, mix })[data.kind](data.size).then(() => postMessage({ done: true }), e => postMessage({ fail: e.message }));
  else { waiting.get(data.id)?.(data); waiting.delete(data.id); }
};
