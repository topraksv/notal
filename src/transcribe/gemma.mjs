// Gemma 4 E2B, the model that writes the notes. It answers many questions at once: the rules they share are read a single time,
// and a word for sixteen answers takes about as long as four words for one.
import { Tokenizer } from '@huggingface/tokenizers';
import fs from 'node:fs';
import path from 'node:path';
import { load, tensor } from './runtime.mjs';

// answers written together; tokens read in one go, so that the screen keeps its share of the graphics chip; reading a slice takes as long as writing about
// six words
const VOCAB = 262144, ROWS = 16, SLICE = 1600, READ = 6;
const STOP = new Set([1, 50, 106]), plain = text => text.replace(/<(\|?\w+\|?)>/g, '($1)'); // nobody in the chat gets to end a turn and speak as somebody else

// The published model gives a chance for every word after every place it reads. Only the last place matters, and all of them would be gigabytes:
// one more step before its last multiplication keeps the last place. The two numbers the step needs are taken from elsewhere in the model.
function lastPlace(dir) {
  const file = path.join(dir, 'openvino_language_model.xml'), out = path.join(dir, 'notal_language_model.xml');
  if (fs.existsSync(out)) return out;
  const xml = fs.readFileSync(file, 'utf8'), fd = fs.openSync(path.join(dir, 'openvino_language_model.bin'), 'r'), number = Buffer.alloc(8);
  const find = (shape, value) => {
    for (const [, at] of xml.matchAll(new RegExp(`<data element_type="i64" shape="${shape}" offset="(\\d+)" size="8" ?/>`, 'g'))) {
      fs.readSync(fd, number, 0, 8, +at);
      if (number.readBigInt64LE() === value) return at;
    }
    throw new Error('unknown model');
  };
  const head = xml.match(/<layer id="(\d+)" name="[^"]*lm_head[^"]*" type="MatMul"/)[1],
    edge = new RegExp(`<edge from-layer="(\\d+)" from-port="(\\d+)" to-layer="${head}" to-port="0" ?/>`),
    [, from, port] = xml.match(edge),
    id = Math.max(...[...xml.matchAll(/<layer id="(\d+)"/g)].map(m => +m[1])) + 1;
  const constant = (id, shape, value) => `<layer id="${id}" name="last_${id}" type="Const" version="opset1"><data element_type="i64" shape="${shape}" offset="${find(shape, value)}" size="8"/><output><port id="0" precision="I64">${shape && `<dim>${shape}</dim>`}</port></output></layer>`;
  const size = xml.match(new RegExp(`<layer id="${head}"[\\s\\S]*?<port id="0"[^>]*>([\\s\\S]*?)</port>`))[1].match(/<dim>[^<]*<\/dim>/g).at(-1),
    all = '<dim>-1</dim>';
  const layers = `${constant(id, '1', -1n)}${constant(id + 1, '', 1n)}<layer id="${id + 2}" name="last" type="Gather" version="opset8"><data batch_dims="0"/><input><port id="0" precision="FP32">${all}${all}${size}</port><port id="1" precision="I64"><dim>1</dim></port><port id="2" precision="I64"/></input><output><port id="3" precision="FP32">${all}<dim>1</dim>${size}</port></output></layer>`;
  const edges = [[from, port, 0], [id, 0, 1], [id + 1, 0, 2]].map(([a, p, to]) => `<edge from-layer="${a}" from-port="${p}" to-layer="${id + 2}" to-port="${to}"/>`)
    .join('') + `<edge from-layer="${id + 2}" from-port="3" to-layer="${head}" to-port="0"/>`;
  fs.closeSync(fd);
  fs.writeFileSync(`${out}.tmp`, xml.replace('</layers>', () => layers + '</layers>').replace(edge, () => edges));
  fs.renameSync(`${out}.tmp`, out);
  return out;
}

export async function openGemma(dir, { device, cache } = {}) {
  const json = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
    tokenizer = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json')),
    ids = text => [...tokenizer.encode(text, { add_special_tokens: false }).ids];
  const small = async f => (await load(path.join(dir, f))).createInferRequest(),
    words = await small('openvino_text_embeddings_model.xml'),
    deep = await small('openvino_text_embeddings_per_layer_model.xml');
  const model = await load(lastPlace(dir), { weights: 'openvino_language_model.bin', device, cache }),
    turn = m => `<|turn>${m.role === 'assistant' ? 'model' : m.role}\n${m.content}<turn|>\n`;
  const count = { questions: 0, read: 0, wrote: 0 };

  // rules: the messages all questions share. questions: the last message of each. At most ROWS of them -> their answers.
  async function together(rules, questions, max, step, part = () => {}) {
    let did = 0, steps = 1; const run = async (request, tokens, n, mask, places, beam) => {
      const w = tokens.length / n, input = tensor('i64', [n, w], BigInt64Array.from(tokens, BigInt));
      words.infer([input]);
      deep.infer([input]);
      count.read += tokens.length;
      await request.inferAsync({
        inputs_embeds: words.getOutputTensor(), per_layer_inputs: deep.getOutputTensor(), attention_mask: tensor('i64', [n, mask.length / n], mask),
        position_ids: tensor('i64', [n, w], BigInt64Array.from(places, BigInt)), beam_idx: tensor('i32', [n], Int32Array.from(beam)),
      });
      step();
      part(Math.min(0.98, (did += w > 1 ? READ : 1) / steps));
    };
    const request = model.createInferRequest(),
      shared = ids('<bos>' + rules.map(turn).join('')),
      P = shared.length,
      own = questions.map(q => ids(turn({ role: 'user', content: plain(q) }) + '<|turn>model\n')),
      wide = Math.max(...own.map(r => r.length)),
      pad = own.map(r => wide - r.length),
      cols = Math.max(1, Math.floor(SLICE / own.length));
    steps = (Math.ceil(P / SLICE) + Math.ceil(wide / cols)) * READ + max * 0.7; // most answers end before the limit
    for (let at = 0; at < P; at += SLICE) {
      const part = shared.slice(at, at + SLICE);
      await run(request, part, 1, new BigInt64Array(at + part.length).fill(1n), part.map((_, i) => at + i), [0]);
    }
    // Shorter questions begin later, so that all end at the same place; what is empty before them is masked. The first step makes one memory of the rules
    // into one for each question.
    const rows = own.map((_, i) => i), mask = seen => {
      const m = new BigInt64Array(rows.length * (P + seen)).fill(1n);
      rows.forEach((r, i) => m.fill(0n, i * (P + seen) + P, i * (P + seen) + P + Math.min(seen, pad[r])));
      return m;
    };
    for (let at = 0; at < wide; at += cols) {
      const to = Math.min(wide, at + cols), tokens = [], places = [];
      for (const r of rows) for (let k = at; k < to; k++) { tokens.push(k < pad[r] ? 0 : own[r][k - pad[r]]); places.push(k < pad[r] ? 0 : P + k - pad[r]); }
      await run(request, tokens, rows.length, mask(to), places, at ? rows : rows.map(() => 0));
    }
    // An answer that is complete stays in its row and is fed nothing: taking rows out while the others go on spoils their memory on Intel graphics
    // (OpenVINO 2026.5), and the words turn to nonsense.
    const out = own.map(() => []), open = new Set(rows);
    for (let n = 1; ; n++) {
      const scores = request.getTensor('logits').data, next = rows.map(() => 0);
      for (const r of open) {
        let best = 0, top = -Infinity;
        for (let k = 0, at = r * VOCAB; k < VOCAB; k++, at++) if (scores[at] > top) { top = scores[at]; best = k; }
        if (STOP.has(best)) open.delete(r); else { out[r].push(best); next[r] = best; count.wrote++; }
      }
      if (!open.size || n >= max) break;
      await run(request, next, rows.length, mask(wide + n), rows.map(r => P + own[r].length + n - 1), rows);
    }
    return out.map(o => tokenizer.decode(o, { skip_special_tokens: true }).trim());
  }

  // Any number of questions: those of like length together, answers in the order asked.
  async function ask(rules, questions, { max = 60, step = () => {}, pause = async () => {}, onProgress = () => {} } = {}) {
    const order = questions.map((q, i) => i).sort((a, b) => questions[a].length - questions[b].length), out = [];
    for (let at = 0; at < order.length; at += ROWS) {
      await pause();
      const part = order.slice(at, at + ROWS),
        answers = await together(rules, part.map(i => questions[i]), max, step, x => onProgress((at + part.length * x) / order.length));
      part.forEach((i, k) => { out[i] = answers[k]; });
      count.questions += part.length;
      onProgress(Math.min(1, (at + ROWS) / order.length));
    }
    return out;
  }
  return { ask, count };
}
