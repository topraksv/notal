// The small Turkish model behind the live captions: Zipformer, a transducer. Sound goes through the encoder once; then, for every 40 ms, the joiner says which
// piece of a word comes next, and the decoder remembers the last two pieces.
import fs from 'node:fs';
import path from 'node:path';
import { captionBank } from './features.mjs';
import { load, tensor } from './runtime.mjs';

const STEP = 0.04, WIDTH = 320; // seconds and numbers per step of the encoder
const SILENT = Math.log(1e-10); // the filter bank of silence
// On an ARM processor, Apple's too, the runtime (2026.5.1) gives wrong numbers for these models when a size is left open: the encoder no words at all, the
// decoder words with holes. So there every size is said. The encoder is built for one length only, the longest a piece can have; such a chip has the time.
const ARM = process.arch === 'arm64', ONLY = 1000;
const SIZES = {
  encoder: { shape: new Map([['x', `[1,${ONLY},80]`], ['x_lens', '[1]']]) },
  decoder: { shape: new Map([['y', '[1,2]']]), INFERENCE_PRECISION_HINT: 'f32' },
  joiner: { shape: new Map([['encoder_out', `[1,${WIDTH}]`], ['decoder_out', `[1,${WIDTH}]`]]), INFERENCE_PRECISION_HINT: 'f32' },
};

export async function openEar(dir, { cache } = {}) {
  const [encoder, decoder, joiner] = (await Promise.all(Object.entries(SIZES).map(([n, size]) => load(path.join(dir, `${n}.onnx`), { threads: 1, cache, ...(ARM && size) }))))
    .map(m => m.createInferRequest());
  const pieces = fs.readFileSync(path.join(dir, 'tokens.txt'), 'utf8').trimEnd().split('\n').map(l => l.slice(0, l.lastIndexOf(' ')));
  const said = tensor('i64', [1, 2], BigInt64Array.of(0n, 0n)), moment = tensor('f32', [1, WIDTH], new Float32Array(WIDTH));
  const inputs = {};
  const after = last => { said.data = BigInt64Array.from(last, BigInt); return decoder.infer({ y: said }).decoder_out; };

  // sound of up to about ten seconds -> [{ text, start, end }], in seconds from its beginning
  return async sound => {
    const { frames, data } = captionBank(sound), words = [];
    if (frames < 16) return words;
    // The runtime keeps memory for every length it has seen, so there are only a few: whole seconds, the rest is silence.
    const long = ARM ? ONLY : Math.ceil(frames / 100) * 100, x = inputs[long] ??= tensor('f32', [1, long, 80], new Float32Array(long * 80));
    const filled = new Float32Array(long * 80).fill(SILENT);
    filled.set(data);
    x.data = filled;
    const heard = await encoder.inferAsync({ x, x_lens: tensor('i64', [1], BigInt64Array.of(BigInt(frames))) }),
      steps = Math.min(Number(heard.encoder_out_lens.data[0]), heard.encoder_out.getShape()[1]), all = heard.encoder_out.data, last = [-1, 0];
    let past = after(last);
    for (let t = 0; t < steps; t++) {
      moment.data = all.slice(t * WIDTH, (t + 1) * WIDTH);
      const chance = joiner.infer({ encoder_out: moment, decoder_out: past }).logit.data;
      let best = 0;
      for (let i = 1; i < chance.length; i++) if (chance[i] > chance[best]) best = i;
      if (best === 0 || best === 2) continue; // nothing new, or a sound without letters
      last.shift();
      last.push(best);
      past = after(last);
      const piece = pieces[best], end = (t + 2) * STEP;
      if (piece.startsWith('▁') || !words.length) words.push({ text: piece.replace('▁', ''), start: t * STEP, end });
      else Object.assign(words.at(-1), { text: words.at(-1).text + piece, end });
    }
    return words.filter(w => w.text);
  };
}
