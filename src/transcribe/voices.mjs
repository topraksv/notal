// Where people speak and how their voices sound. One model cuts ten seconds into up to three voices, a second one takes a print of each voice.
import path from 'node:path';
import { voiceBank } from './features.mjs';
import { load, tensor } from './runtime.mjs';

export const RATE = 16000, WINDOW = 10 * RATE, HOP = 5 * RATE;
const CUTS = 589, BATCH = 8, PRINT = 398; // a print is taken from four seconds
const HEARD = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]]; // its seven answers: silence, one voice, two voices at once

export async function openVoices(models, { threads } = {}) {
  const open = (name, shape) => load(path.join(models, 'onnx-community', name, 'onnx/model.onnx'), { shape, threads });
  const cutter = (await open('pyannote-segmentation-3.0', `[${BATCH},1,${WINDOW}]`)).createInferRequest(), voice = (await open('wespeaker-voxceleb-resnet34-LM', `[1,${PRINT},80]`)).createInferRequest();

  // jobs: [{ start (sample), sound (ten seconds, mono) }], any number -> for each, which voices are heard when.
  const cut = async jobs => {
    const out = jobs.map(() => []);
    for (let k = 0; k < jobs.length; k += BATCH) {
      const input = new Float32Array(BATCH * WINDOW), own = jobs.slice(k, k + BATCH), loud = own.map(({ sound }) => sound.some(x => x > 0.002 || x < -0.002)); if (!loud.includes(true)) continue;
      own.forEach(({ sound }, i) => { if (loud[i]) input.set(sound, i * WINDOW); }); await cutter.inferAsync([tensor('f32', [BATCH, 1, WINDOW], input)]);
      const scores = cutter.getOutputTensor().data; loud.forEach((yes, i) => { if (yes) out[k + i] = localVoices(scores, i * CUTS * 7); });
    }
    return out;
  };

  // samples of one voice, pieces already joined -> 256 numbers that are alike for the same person
  const print = async samples => { samples = samples.subarray(0, 4 * RATE); await voice.inferAsync([tensor('f32', [1, PRINT, 80], voiceBank(samples, PRINT))]); return unit(voice.getOutputTensor().data); };
  return { cut, print };
}

export const unit = v => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s); };

// runs: when a voice is heard. alone: when nobody else is; only that is used to recognise it. In answers from the start of the window.
export function localVoices(scores, at) {
  const voices = [0, 1, 2].map(() => ({ runs: [], alone: [] }));
  const mark = (list, i) => { const last = list.at(-1); if (last && last[1] === i) last[1] = i + 1; else list.push([i, i + 1]); };
  for (let i = 0; i < CUTS; i++) { let best = 0; for (let k = 1; k < 7; k++) if (scores[at + i * 7 + k] > scores[at + i * 7 + best]) best = k; for (const v of HEARD[best]) { mark(voices[v].runs, i); if (HEARD[best].length === 1) mark(voices[v].alone, i); } }
  return voices.filter(v => v.runs.length);
}
