// Reads the sound of a video or sound file and hands it over like a recording: 16 kHz, microphone side silent, everything on the computer side.
// Who is who is then up to the voices, because a finished file does not tell which one was at this computer.
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from '../../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs';
import { toSpeech } from './resample.mjs';

const RATE = 16000, BLOCK = RATE * 10, block = new Int16Array(BLOCK * 2);
let n = 0, total = 0, go;

async function send(seconds) {
  const part = block.slice(0, n * 2);
  total += n;
  n = 0;
  const taken = new Promise(done => { go = done; });
  postMessage({ sound: part, progress: Math.min(1, total / RATE / seconds) }, [part.buffer]);
  await taken;
}
async function write(samples, seconds) {
  for (const x of samples) { block[n * 2 + 1] = Math.max(-1, Math.min(1, x)) * 32767; if (++n === BLOCK) await send(seconds); }
}

async function read(file) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }), track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track || !(await track.canDecode())) throw new Error('sound');
  const seconds = await input.computeDuration(), convert = toSpeech();
  postMessage({ seconds });
  for await (const sample of new AudioSampleSink(track).samples()) for (const piece of convert(sample)) await write(piece, seconds);
  if (n) await send(seconds);
  if (!total) throw new Error('sound');
}
onmessage = ({ data }) => { if (data.file) read(data.file).then(() => postMessage({ done: true }), e => postMessage({ error: e.message })); else go?.(); };
