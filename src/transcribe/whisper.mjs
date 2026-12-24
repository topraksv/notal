// Whisper large-v3-turbo, the model that turns sound into text. The encoder listens (graphics chip), the decoder writes (processor).
import { Tokenizer } from '@huggingface/tokenizers';
import fs from 'node:fs';
import path from 'node:path';
import { logMel } from './features.mjs';
import { hasGraphics, load, tensor } from './runtime.mjs';

const VOCAB = 51866, END = 50257, START = 50258, PREVIOUS = 50362, SILENT = 50363, TIMES = 50365, LAST_TIME = 1500, DIM = 1280, ATTENDERS = 20, WIDTH = 64;

// The published decoder keeps its attention to itself, which shows where in the sound each word was heard. Two changed copies of its description give it away:
// the decoder also answers with what it asks for at each word, and a small model holds what the sound offers. Their product is the attention.
// (Multiplying inside the decoder looks simpler, but touches memory that belongs to an earlier window and takes the process down.)
const attention = xml => [...xml.matchAll(/<layer id="(\d+)" name="[^"]*decoder\.layers\.(\d+)\.encoder_attn[^"]*" type="ScaledDotProductAttention"/g)].map(([, id, n]) => ({ id, n: +n }));
const source = (xml, to, port) => xml.match(new RegExp(`<edge from-layer="(\\d+)" from-port="(\\d+)" to-layer="${to}" to-port="${port}" ?/>`)).slice(1);
const answer = (id, name) => `<layer id="${id}" name="${name}" type="Result" version="opset1" output_names="${name}"><input><port id="0" precision="FP32"><dim>-1</dim><dim>${ATTENDERS}</dim><dim>-1</dim><dim>${WIDTH}</dim></port></input></layer>`;
function addAnswers(xml, wanted, port, name, through = x => x) {
  let id = Math.max(...[...xml.matchAll(/<layer id="(\d+)"/g)].map(m => +m[1])), nodes = '', edges = '';
  for (const l of attention(xml).filter(l => wanted.has(l.n))) {
    const [from, out] = through(source(xml, l.id, port));
    nodes += answer(++id, name + l.n);
    edges += `<edge from-layer="${from}" from-port="${out}" to-layer="${id}" to-port="0"/>`;
  }
  return xml.replace('</layers>', nodes + '</layers>').replace('</edges>', edges + '</edges>');
}
const asks = (xml, wanted) => addAnswers(xml, wanted, 0, 'asks');
function offers(xml, wanted) {
  let out = addAnswers(xml, wanted, 1, 'offers', ([memory]) => source(xml, memory, 0)); // what goes into the decoder's memory at the first word
  const from = new Map();
  for (const [, a, b] of out.matchAll(/<edge from-layer="(\d+)" from-port="\d+" to-layer="(\d+)" to-port="\d+" ?\/>/g)) {
    if (!from.has(b)) from.set(b, []);
    from.get(b).push(a);
  }
  const keep = new Set(), walk = id => { if (keep.has(id)) return; keep.add(id); (from.get(id) ?? []).forEach(walk); };
  for (const [, id] of out.matchAll(/<layer id="(\d+)" name="offers\d+"/g)) walk(id);
  return out.replace(/<layer id="(\d+)"[\s\S]*?<\/layer>/g, (m, id) => (keep.has(id) ? m : ''))
    .replace(/<edge from-layer="(\d+)" from-port="\d+" to-layer="(\d+)" to-port="\d+" ?\/>/g, (m, a, b) => (keep.has(a) && keep.has(b) ? m : ''));
}

export async function openWhisper(dir, { cache, device = hasGraphics() ? 'GPU' : 'CPU', threads } = {}) {
  const json = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
    settings = json('generation_config.json'),
    tokenizer = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json'));
  const ear = async on => (await load(path.join(dir, 'openvino_encoder_model.xml'), { device: on, cache, threads })).createInferRequest();
  let listener = await ear(device);
  const HEADS = settings.alignment_heads; // the attention that follows the sound: [layer, head]
  const LAYERS = new Set(HEADS.map(h => h[0])),
    description = fs.readFileSync(path.join(dir, 'openvino_decoder_model.xml'), 'utf8'),
    weights = fs.readFileSync(path.join(dir, 'openvino_decoder_model.bin'));
  const part = change => load({ description: Buffer.from(change(description, LAYERS)), weights }, { threads }),
    decoder = await part(asks),
    offered = (await part(offers)).createInferRequest();
  let hurried = null;
  const never = new Uint8Array(VOCAB);
  for (const t of settings.suppress_tokens) never[t] = 1;
  never[settings.no_timestamps_token_id] = 1;
  const languages = settings.lang_to_id, encode = text => tokenizer.encode(text, { add_special_tokens: false }).ids;
  // a letter such as ş may be spread over two tokens
  const bytes = byteTable(), pieces = [];
  for (const [text, id] of Object.entries(json('tokenizer.json').model.vocab)) pieces[id] = Uint8Array.from([...text], c => bytes.get(c));
  pieces.forEach((b, id) => { if (b.some(foreign)) never[id] = 1; }); // no Cyrillic, Arabic or Chinese in the middle of a mumbled Turkish word

  // audio: up to 30 s at 16 kHz -> what the encoder heard
  const listen = async audio => {
    const out = await listener.inferAsync({ input_features: tensor('f32', [1, 128, 3000], logMel(audio)) });
    return tensor('f32', [1, LAST_TIME, DIM], Float32Array.from(Object.values(out)[0].data));
  };

  // One pass of the decoder over what was heard. ids go in, the scores of the next token come out.
  const begin = heard => {
    const request = decoder.createInferRequest();
    request.setTensor('encoder_hidden_states', heard);
    request.setTensor('beam_idx', tensor('i32', [1], new Int32Array(1)));
    return { request, used: 0, step(ids) {
      request.setTensor('input_ids', tensor('i64', [1, ids.length], BigInt64Array.from(ids, BigInt)));
      request.infer();
      this.used += ids.length;
      const all = request.getTensor('logits').data;
      return all.subarray(all.length - VOCAB);
    } };
  };

  // How much more the sound is like the second language than like the first, and how likely it is that nobody speaks. Asked without the hint: a list of
  // English product names makes everything look a little English.
  const judge = (heard, first, second) => {
    const scores = begin(heard).step([START]);
    return { lean: scores[languages[`<|${second}|>`]] - scores[languages[`<|${first}|>`]], silence: chance(scores, SILENT) };
  };

  // Writes down one window. hint: what the model has read before.
  const write = async (heard, { seconds, hint, language, step: alive }) => {
    const pass = begin(heard), { request } = pass, T = Math.min(LAST_TIME, Math.ceil(seconds * 50));
    let scores = pass.step([...(hint.length ? [PREVIOUS, ...hint] : []), START, languages[`<|${language}|>`], settings.task_to_id.transcribe]);
    const tokens = [], sure = [], asked = [], maxTime = TIMES + T; let time = -1, sum = 0;
    for (;;) {
      const [token, p] = pick(scores, tokens, never, maxTime, time);
      const at = HEADS.map(([layer, head]) => {
        const a = request.getTensor(`asks${layer}`), rows = a.getShape()[2], from = (head * rows + rows - 1) * WIDTH;
        return a.data.slice(from, from + WIDTH);
      });
      if (token === END) { asked.push(at); break; }
      tokens.push(token); sure.push(p); asked.push(at);
      if (token >= TIMES) time = token; else sum += Math.log(p);
      if (pass.used >= 439 || loops(tokens)) { asked.push(at); break; }
      scores = pass.step([token]);
      if (tokens.length % 16 === 0) { // lets the process answer meanwhile
        alive(tokens.length);
        await new Promise(r => setImmediate(r));
      }
    }
    offered.infer({ encoder_hidden_states: heard });
    const sound = HEADS.map(([layer, head]) => offered.getTensor(`offers${layer}`).data.subarray(head * LAST_TIME * WIDTH, (head + 1) * LAST_TIME * WIDTH)),
      traces = asked.map(at => {
        const to = new Float32Array(HEADS.length * T);
        at.forEach((q, h) => attend(q, sound[h], to, h * T, T));
        return to;
      });
    const written = tokens.filter(t => t < TIMES).length;
    return { language, stuck: loops(tokens), certainty: written ? Math.exp(sum / written) : 0, words: words(tokens, sure, traces, T, pieces, HEADS.length) };
  };
  // A recording has the graphics chip to itself: a window there takes a second or two, and meanwhile the whole screen would stutter. Once the meeting is
  // over the rest goes there.
  const hurry = () => (hurried ??= (async () => { if (device === 'GPU' || !hasGraphics()) return; listener = await ear('GPU'); device = 'GPU'; })());
  return { listen, judge, write, encode, hurry, graphics: hasGraphics(), get device() { return device; } };
}

// First bytes of letters outside the Latin alphabet, in UTF-8. What is left: Latin with all its accents, and signs such as … ’ €.
const foreign = b => b >= 0xc9 && b !== 0xe2;

const chance = (scores, id) => {
  let top = -Infinity;
  for (const x of scores) if (x > top) top = x;
  let sum = 0;
  for (const x of scores) if (x > top - 20) sum += Math.exp(x - top);
  return Math.exp(scores[id] - top) / sum;
};

// The next token under Whisper's own rules: times come in pairs, never run backwards, and win when together they are likelier than any word.
function pick(scores, tokens, never, maxTime, time) {
  // two times in a row: a sentence must follow
  const n = tokens.length, last = n > 0 && tokens[n - 1] >= TIMES, before = n < 2 || tokens[n - 2] >= TIMES, closed = last && before;
  let word = -1, best = -Infinity, clock = -1, high = -Infinity;
  if (n) for (let i = 0; i <= END; i++) { if (never[i] || (last && !before && i < END)) continue; if (scores[i] > best) { best = scores[i]; word = i; } }
  if (!closed || !n) for (let i = Math.max(TIMES, time < 0 ? 0 : last && !before ? time : time + 1),
    to = n ? maxTime : TIMES + 50; i <= to; i++) if (scores[i] > high) {
    high = scores[i];
    clock = i;
  }
  const top = Math.max(best, high);
  let words = 0, times = 0;
  for (let i = 0; i <= END; i++) if (!never[i] && scores[i] > top - 16) words += Math.exp(scores[i] - top);
  for (let i = TIMES; i <= maxTime; i++) if (scores[i] > top - 16) times += Math.exp(scores[i] - top);
  const all = words + times || 1, asTime = clock >= 0 && (word < 0 || times > Math.exp(best - top));
  return asTime ? [clock, Math.exp(high - top) / all] : [word, Math.exp(best - top) / all];
}

// The same words over and over, whatever times stand between them.
const loops = all => {
  const tokens = all.filter(t => t < TIMES), n = tokens.length;
  for (let size = 1; size <= 24; size++) {
    const times = size < 3 ? 8 : size < 8 ? 6 : 4;
    if (n < size * times) break;
    let same = true;
    for (let i = n - 1; same && i >= n - size * (times - 1); i--) same = tokens[i] === tokens[i - size];
    if (same) return true;
  }
  return false;
};

const row = new Float32Array(LAST_TIME);
function attend(asked, sound, to, start, T) {
  let top = -Infinity, sum = 0;
  for (let i = 0; i < LAST_TIME; i++) {
    let s = 0;
    for (let k = 0, at = i * WIDTH; k < WIDTH; k++) s += asked[k] * sound[at + k];
    row[i] = s /= 8;
    if (s > top) top = s;
  }
  for (let i = 0; i < LAST_TIME; i++) { const v = Math.exp(row[i] - top); sum += v; if (i < T) to[start + i] = v; }
  for (let i = 0; i < T; i++) to[start + i] /= sum;
}

// Tokens -> words with times. The attention of six heads says where in the sound each token was heard; the cheapest path through it that never goes back
// gives the times.
function words(tokens, sure, follow, T, pieces, heads) {
  const N = tokens.length;
  if (!N) return [];
  const rows = N + 1, cost = new Float32Array(rows * T), part = new Float32Array(rows * T);
  for (let h = 0; h < heads; h++) {
    for (let r = 0; r < rows; r++) { const f = follow[r]; middle(f, h * T, T, part, r * T); }
    for (let t = 0; t < T; t++) {
      let m = 0, v = 0;
      for (let r = 0; r < rows; r++) m += part[r * T + t];
      m /= rows;
      for (let r = 0; r < rows; r++) v += (part[r * T + t] - m) ** 2;
      v = Math.sqrt(v / rows) || 1;
      for (let r = 0; r < rows; r++) cost[r * T + t] -= (part[r * T + t] - m) / v / heads;
    }
  }
  const sum = new Float64Array((rows + 1) * (T + 1)).fill(Infinity), way = new Uint8Array((rows + 1) * (T + 1)), W = T + 1;
  sum[0] = 0;
  for (let r = 1; r <= rows; r++) for (let t = 1; t <= T; t++) {
    const a = sum[(r - 1) * W + t - 1], b = sum[(r - 1) * W + t], c = sum[r * W + t - 1];
    let v = a, w = 0;
    if (b < v) { v = b; w = 1; }
    if (c < v) { v = c; w = 2; }
    sum[r * W + t] = v + cost[(r - 1) * T + t - 1];
    way[r * W + t] = w;
  }
  const start = new Float32Array(rows + 1);
  start[rows] = T / 50;
  for (let r = rows, t = T; r > 0 && t > 0;) { start[r - 1] = (t - 1) / 50; const w = way[r * W + t]; if (w !== 2) r--; if (w !== 1) t--; }
  const out = [], text = new TextDecoder();
  let cur = null, mark = null;
  const flush = () => { if (cur) { cur.text = text.decode(Uint8Array.from(cur.bytes)); delete cur.bytes; } };
  for (let i = 0; i < N; i++) {
    if (tokens[i] >= TIMES) { mark = (tokens[i] - TIMES) / 50; if (cur && !cur.closed) cur.closed = mark; continue; }
    const b = pieces[tokens[i]] ?? [], fresh = b[0] === 32 || !cur || mark !== null;
    if (fresh) {
      flush();
      out.push(cur = { bytes: [...b], start: start[i], end: start[i + 1], p: sure[i], opened: mark });
      mark = null;
    } else { cur.bytes.push(...b); cur.end = start[i + 1]; cur.p = Math.min(cur.p, sure[i]); }
  }
  flush();
  return out.filter(w => w.text.trim());
}

// The middle one of seven neighbours: takes away single spikes.
const seven = new Float64Array(7);
function middle(from, at, n, to, start) {
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 7; k++) {
      const v = from[at + Math.min(n - 1, Math.max(0, t + k - 3))];
      let j = k;
      while (j > 0 && seven[j - 1] > v) { seven[j] = seven[j - 1]; j--; }
      seven[j] = v;
    }
    to[start + t] = seven[3];
  }
}

function byteTable() {
  const keep = [...range(33, 126), ...range(161, 172), ...range(174, 255)], map = new Map(keep.map(b => [String.fromCharCode(b), b]));
  let n = 0;
  for (let b = 0; b < 256; b++) if (!keep.includes(b)) map.set(String.fromCharCode(256 + n++), b);
  return map;
}
function range(a, b) { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }
