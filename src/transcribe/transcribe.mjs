// Sound of a meeting -> who said what. Left channel: microphone, right: computer. The same steps run while a meeting is recorded, on what is there so far,
// and over a finished file; so the result is the same, only that during a meeting nearly all of it is ready when the meeting ends.
import path from 'node:path';
import { hintOf, tellApart } from './jargon.mjs';
import { echoLevel, level } from './loudness.mjs';
import { SPEECH } from './models.mjs';
import { STEP } from './people.mjs';
import { MIC, OTHERS, settle } from './phrases.mjs';
import { unloop } from './speech.mjs';
import { HOP, RATE, WINDOW, openVoices } from './voices.mjs';
import { openWhisper } from './whisper.mjs';
import { halves, missed, nextHoles, nextWindow, placeWord, shape, speech, thin } from './windows.mjs';

// How sure the model is about the language, from the sound alone. The usual language of the meeting has the benefit of the doubt, the more so the less
// there is to judge by: a mumbled "ha, öyle" looks like English and would come back as an English sentence nobody said. A window with both languages is
// halved, because the model would leave out one of them.
const SLOW = 11, OTHER = seconds => (seconds < 6 ? 6 : seconds < 15 ? 3 : 1); // the lean from which it is the other language
const DOUBT = 2.5, MIXED = 5, HALF = 8; // near zero a window is halved at once, up to MIXED or below HALF seconds of speech only when words are missing
const SURE = 0.5, RETRY = 0.6; // average chance of the words: below it a short window is taken for noise; another language needs more
const FRAME = 256;           // loudness is noted every 16 ms

// read(from, count): Int16Array, both channels interleaved. note(line): keeps finished steps, so that nothing is done twice after a crash; notes: lines of
// an earlier run.
export async function openTranscriber({
  read, models, cache, language = 'tr', terms = '', threads, device, note = () => {}, notes = [], step = () => {}, pause = async () => {}, log = () => {},
}) {
  const [voices, whisper] = await Promise.all([
    openVoices(models, { threads }), openWhisper(path.join(models, SPEECH), { cache, threads, device }),
  ]);
  const other = language === 'tr' ? 'en' : 'tr', names = terms.split(',').map(x => x.trim()).filter(x => x.length > 1);
  const reads = Object.fromEntries([language, other].map(l => {
    const h = hintOf(names, l), list = [...names];
    let full;
    do full = whisper.encode(` ${h.full(list.join(', '))}`); while (full.length > 220 && list.pop()); // the model reads 223 pieces of words at most
    return [l, { full: [...full], short: [...whisper.encode(` ${h.short}`)], none: [], sentences: h.sentences }];
  }));
  const cost = { voices: 0.45, window: 9, runs: 0 }; // seconds a step takes, learned while running: a ten-second window of voices, a window of words
  const sides = [MIC, OTHERS].map(c => ({ c, windows: [], loud: [], until: 0, words: [] })), again = { parts: [], holes: [] };
  let wrote = 0; // windows
  for (const n of notes) {
    n.cut?.forEach(([w, loud], c) => { sides[c].windows.push(w); sides[c].loud.push(...loud); });
    if (n.words && Array.isArray(n.until)) learn(n);
  }
  const channel = (data, c) => {
    const out = new Float32Array(data.length >> 1);
    for (let i = 0; i < out.length; i++) out[i] = data[i * 2 + c] / 32768;
    return out;
  };

  // What one window gave. parts: the halves of a window with two languages, still to be written. The journal holds the same lines, so an earlier run is
  // taken up by reading them again.
  function learn({ words, holes, until, split = [], part, tries = [] }) {
    const gone = new Set([part, ...tries].map(x => JSON.stringify(x))), rest = l => l.filter(x => !gone.has(JSON.stringify(x)));
    for (const s of sides) { s.words.push(...words.filter(w => w.c === s.c)); s.until = Math.max(s.until, until[s.c]); }
    again.parts = [...rest(again.parts), ...split];
    again.holes = [...rest(again.holes), ...holes];
  }

  // ---- where people speak, and their voices ----
  async function cutVoices(total, ended, most = Infinity) {
    const jobs = []; let n = sides[MIC].windows.length, made = 0;
    for (;; n++) {
      const start = n * HOP;
      if (ended ? n > 0 && start - HOP + WINDOW >= total : start + WINDOW > total) break;
      jobs.push(n);
      if (jobs.length === 4) { await cutSome(jobs.splice(0), total); if (!ended || (made += 4) >= most) return true; }
    }
    if (jobs.length) await cutSome(jobs, total);
    return false;
  }

  async function cutSome(list, total) {
    const t = performance.now(), jobs = [];
    for (const n of list) {
      const start = n * HOP, data = await read(start, Math.min(WINDOW, total - start));
      for (const c of [MIC, OTHERS]) { const raw = new Float32Array(WINDOW); raw.set(channel(data, c)); jobs.push({ n, c, start, raw, sound: level(raw) }); }
    }
    await pause();
    const found = await voices.cut(jobs);
    step();
    for (const [i, { c, start, raw }] of jobs.entries()) {
      const side = sides[c], w = { start: start / RATE, voices: found[i] }, loud = [], first = side.loud.length;
      for (let f = first; f * FRAME < start + WINDOW; f++) {
        let s = 0;
        for (let k = f * FRAME - start; k < (f + 1) * FRAME - start && k < WINDOW; k++) s += raw[k] ** 2;
        loud.push(+Math.sqrt(s / FRAME).toFixed(5));
      }
      side.loud.push(...loud);
      Object.assign(jobs[i], { w, newLoud: loud });
    }
    let micLoud = null;
    const echo = echoLevel(sides[MIC].loud, sides[OTHERS].loud);
    for (const { n, c, sound, w, newLoud } of jobs) {
      if (c === MIC && echo)
        w.voices = w.voices.map(v => ({ runs: own(v.runs, w.start, echo), alone: own(v.alone, w.start, echo) })).filter(v => v.runs.length);
      for (const v of w.voices) {
        v.seconds = v.alone.reduce((s, [a, b]) => s + b - a, 0) * STEP;
        if (v.seconds < 1) continue;
        const parts = v.alone.map(([a, b]) => sound.subarray(Math.round(a * STEP * RATE), Math.round(b * STEP * RATE))),
          joined = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
        let at = 0;
        for (const p of parts) { joined.set(p, at); at += p.length; }
        v.print = Array.from(await voices.print(joined), x => +x.toFixed(4));
      }
      sides[c].windows[n] = w;
      // both sides in one line, so that a crash never leaves half a step
      if (c === OTHERS) note({ cut: [[sides[MIC].windows[n], micLoud], [w, newLoud]] }); else micLoud = newLoud;
    }
    cost.voices = (performance.now() - t) / 1000 / list.length;
  }

  // Without a headset the microphone also hears the others: only what is clearly louder than that echo is the user.
  function own(runs, start, echo) {
    const mic = sides[MIC].loud, far = sides[OTHERS].loud, at = i => Math.floor((start + i * STEP) * RATE / FRAME), out = [];
    for (const [a, b] of runs) {
      let from = -1, last = -1;
      for (let i = a; i <= b; i++) {
        let s = 0;
        if (i < b) {
          const f = at(i);
          for (let k = Math.max(0, f - 16); k <= f; k++) s = Math.max(s, far[k] ?? 0);
          if (!(s > 0.003 && mic[f] < echo * s * 2.5)) { if (from < 0) from = i; last = i; continue; }
        }
        if (from >= 0 && (i === b || i - last > 18)) { if (last - from >= 14) out.push([from, last + 1]); from = -1; }
      }
    }
    return out;
  }

  // ---- words ----
  async function soundOf(window) {
    const audio = new Float32Array(Math.ceil(window.length * RATE));
    for (const p of window.pieces) {
      const at = Math.floor(p.at * RATE);
      audio.set(level(channel(await read(Math.floor(p.from * RATE), Math.floor((p.to - p.from) * RATE)), p.c)).subarray(0, audio.length - at), at);
    }
    return audio;
  }

  // null: there are two languages in the window, each half has to be heard alone.
  async function write(window, cuts) {
    const began = performance.now(), heard = await whisper.listen(await soundOf(window));
    step();
    const spoken = window.pieces.reduce((s, p) => s + p.to - p.from, 0),
      { lean, silence } = whisper.judge(heard, language, other),
      parts = cuts && window.pieces.length > 1;
    step();
    if (parts && spoken >= 2 * HALF && Math.abs(lean) < DOUBT) { log(`mixed ${lean.toFixed(1)} in ${window.length.toFixed(0)} s`); return null; }
    const say = (lang, how = 'full') => whisper.write(heard, { step, seconds: window.length, hint: reads[lang][how], language: lang }),
      first = lean > OTHER(spoken) ? other : language;
    let r = await say(first);
    // Unsure words in the language nobody expected are most often no words of it at all: the usual language gets its try, and the surer text stays.
    if (first === other && r.certainty < RETRY) {
      const own = await say(language);
      if (own.certainty > r.certainty - 0.1) r = own;
    } else if (r.stuck) for (const how of ['short', 'none']) { const again = await say(first, how); if (!again.stuck) { r = again; break; } }
    wrote++;
    step();
    cost.window += ((performance.now() - began) / 1000 - cost.window) / Math.min(4, ++cost.runs);
    if (spoken < 3 && (r.certainty < SURE || silence > 0.4 && r.certainty < 0.7)) return [];
    const words = (r.stuck ? unloop(r.words) : r.words).map(w => ({ text: w.text.trim(), ...placeWord(window, w), p: +w.p.toFixed(3), lang: r.language }));
    if (parts && spoken >= 3 && Math.abs(lean) < MIXED && (missed(window, words, { gap: 1 }).length || thin(window, words))) {
      log(`mixed ${lean.toFixed(1)} in ${window.length.toFixed(0)} s`);
      return null;
    }
    if (r.stuck) log('stuck');
    if (r.certainty < 0.5) log(`unsure ${r.certainty.toFixed(2)}`);
    return words;
  }

  // One window, and what is left to do because of it. until: how far each side is written with it.
  async function run({ window, cuts = 4, tried, until = [0, 0], part, tries }) {
    await pause();
    const words = await write(window, cuts), line = { words: words ?? [], holes: [], until, part, tries };
    if (words) {
      const whole = Boolean(part) || !words.length && window.pieces.reduce((n, p) => n + p.to - p.from, 0) >= 4;
      line.holes = missed(window, words, { whole }).map(({ pieces: [p] }) => ({ from: p.from, to: p.to, c: p.c, tried }));
    } else line.split = halves(window).map(h => ({ spans: h.pieces.map(p => [p.from, p.to, p.c]), cuts: cuts - 1, tried }));
    learn(line);
    note(line);
  }

  // Speech of both sides that is not yet written, in the order it was said.
  const unwritten = ended => sides.flatMap(side => speech(side.windows, { from: side.until, ended }).map(([a, b]) => [a, b, side.c]))
    .sort((a, b) => a[0] - b[0]);

  // During a meeting the halves wait until nothing new is left: they cost as much as whole windows, and the rest must not fall behind because of them. A
  // computer that needs longer than SLOW seconds for one window leaves them for after the meeting.
  const nextPart = () => again.parts[0] && {
    part: again.parts[0], window: shape(again.parts[0].spans), cuts: again.parts[0].cuts, tried: again.parts[0].tried,
  };
  const nextAgain = idle => {
    const h = nextHoles(again.holes, idle);
    return h && { tried: h.tried, tries: h.pack, window: shape(h.pack.map(p => [p.from, p.to, p.c])), cuts: 3 };
  };

  // Listening and writing take turns: on a laptop both at once are no faster, they only make it hot.
  async function writeAll(settled, { live = false, stop = () => false, onStep = () => {} } = {}) {
    while (!stop()) {
      const part = !live && nextPart(), window = part ? null : nextWindow(unwritten(settled === Infinity), settled, { live });
      if (!part && !window) break;
      onStep();
      await run(part || { window, until: [MIC, OTHERS].map(c => Math.max(0, ...window.pieces.filter(p => p.c === c).map(p => p.to))) });
    }
    onStep();
  }

  // Windows of words still to be written. What nobody has listened to yet counts with the share of speech found so far.
  const long = list => list.reduce((n, [from, to]) => n + to - from, 0),
    voicesLeft = total => Math.max(0, Math.ceil(total / HOP) - 1 - sides[MIC].windows.length);
  const wordsLeft = total => {
    const heard = sides[MIC].windows.length * HOP / RATE, share = heard > 60 ? long(sides.flatMap(x => speech(x.windows))) / heard : 0.8;
    return (long(unwritten(true)) + voicesLeft(total) * HOP / RATE * share) / 22
      + again.parts.length + again.holes.filter(h => !h.tried && h.to - h.from >= 2.5).length / 3;
  };

  // Everything said before this moment is written.
  // For the screen: how far any side is written, and the words of the last minute before that. A long speech is written before a short word that someone else
  // put in, so this can be ahead of upTo().
  const recent = () => { const reached = Math.max(...sides.map(s => s.until)); return { reached, said: sides.flatMap(s => s.words.filter(w => w.end > reached - 60)) }; };
  const upTo = settled => { const first = unwritten(settled === Infinity)[0]; return Math.max(0, Math.min(settled, first ? first[0] : Infinity)); };

  return {
    // During the meeting: does what can be done with the sound so far and returns. onStep: after every window, so that the user sees how far it is.
    async advance(total, { stop = () => false, onStep = () => {} } = {}) {
      while (await cutVoices(total, false) && !stop());
      const n = sides[MIC].windows.length, settled = n ? (n - 1) * HOP / RATE + 7.5 : 0, state = () => ({ written: upTo(settled), ...recent() });
      if (n && !stop()) {
        await writeAll(settled, { live: true, stop, onStep: () => onStep(state()) });
        const spare = !stop() && cost.window < SLOW && (nextPart() || nextAgain(true));
        if (spare) await run(spare);
      }
      return state();
    },
    // The meeting has ended and there is more left than a few words: the graphics chip gets ready while the processor still writes.
    hurry(total) {
      if (wordsLeft(total) * 22 > 15) return whisper.hurry().then(() => log('graphics ready')).catch(e => log(`no graphics: ${e.message.split('\n')[0]}`));
    },
    // The rest, and then who is who. room: the microphone may hear several people. onProgress({ at, next, ms }): how far it is, and how far the step that
    // begins now will bring it in about so many ms.
    async finish(total, { room = false, me = null, stay = false, onProgress = () => {} } = {}) {
      const seconds = total / RATE;
      // seconds: getting the graphics chip ready, one window on it
      const moves = !stay && whisper.device !== 'GPU' && whisper.graphics && wordsLeft(total) * 22 > 15;
      let done = 0, load = moves ? 8 : 0;
      const word = () => (load || (moves && whisper.device === 'GPU' && !cost.runs) ? 2.8 : cost.window);
      const tell = ahead => {
        const all = done + voicesLeft(total) * cost.voices + load + wordsLeft(total) * word() + 1;
        onProgress({ at: done / all, next: Math.min(1, (done + ahead) / all), ms: ahead * 1000 });
      };
      while (voicesLeft(total) > 0) {
        const n = Math.min(4, voicesLeft(total)), before = sides[MIC].windows.length;
        tell(n * cost.voices);
        await cutVoices(total, true, 4);
        done += n * cost.voices;
        if (sides[MIC].windows.length === before) break;
      }
      await cutVoices(total, true);
      const left = wordsLeft(total) * 22, t = performance.now();
      if (!stay && left > 15) {
        tell(load);
        await whisper.hurry().catch(e => log(`no graphics: ${e.message.split('\n')[0]}`));
        if (whisper.device === 'GPU') { cost.window = 2.8; cost.runs = 0; }
      }
      done += load;
      load = 0;
      step();
      log(`rest ${left.toFixed(0)} s, waited ${Math.round(performance.now() - t)} ms for ${whisper.device}, ${again.parts.length}+${again.holes.length} again`);
      let seen = wrote;
      const count = () => { done += (wrote - seen) * cost.window; seen = wrote; tell(cost.window); };
      await writeAll(Infinity, { onStep: count });
      for (let job; (job = nextPart() || nextAgain());) { await run(job); count(); }
      onProgress({ at: 0.99, next: 1, ms: 1000 });
      const found = settle(sides, { seconds, room, me, terms, said: reads[language].sentences });
      if (names.includes('Claude')) for (const p of found.phrases) p.text = tellApart(p.text);
      return found;
    },
  };
}
