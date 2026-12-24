// Sound of a meeting -> who said what. Left channel: microphone, right: computer. The same steps run while a meeting is recorded, on what is there so far,
// and over a finished file; so the result is the same, only that during a meeting nearly all of it is ready when the meeting ends.
import path from 'node:path';
import { STEP, dot, findPeople, speakers, timeline } from './people.mjs';
import { isGhost, unloop } from './speech.mjs';
import { HOP, RATE, WINDOW, openVoices } from './voices.mjs';
import { hintOf, tellApart } from './jargon.mjs';
import { openWhisper } from './whisper.mjs';
import { halves, missed, nextHoles, nextWindow, placeWord, shape, speech, thin } from './windows.mjs';

// How sure the model is about the language, from the sound alone. The usual language of the meeting has the benefit of the doubt, the more so the less
// there is to judge by: a mumbled "ha, öyle" looks like English
// and would come back as an English sentence nobody said. A window with both languages is halved, because the model would leave out one of them.
// lean from which it is the other language; near zero a window is halved at once, up to MIXED when something was left out; HALF: a half with less speech
// than this is only made when words are missing
const SLOW = 11, OTHER = seconds => (seconds < 6 ? 6 : seconds < 15 ? 3 : 1), DOUBT = 2.5, MIXED = 5, HALF = 8;
const SURE = 0.5, RETRY = 0.6; // average chance of the words: below it a short window is taken for noise; another language needs more
const FRAME = 256;           // loudness is noted every 16 ms
const MIC = 0, OTHERS = 1;

// read(from, count): Int16Array, both channels interleaved. note(line): keeps finished steps, so that nothing is done twice after a crash; notes: lines of
// an earlier run.
export async function openTranscriber({
  read, models, cache, language = 'tr', terms = '', threads, device, note = () => {}, notes = [], step = () => {}, pause = async () => {}, log = () => {},
}) {
  const [voices, whisper] = await Promise.all([
    openVoices(models, { threads }), openWhisper(path.join(models, 'OpenVINO/whisper-large-v3-turbo-int8-ov'), { cache, threads, device }),
  ]);
  const other = language === 'tr' ? 'en' : 'tr',
    names = terms.split(',').map(x => x.trim()).filter(x => x.length > 1),
    reads = Object.fromEntries([language, other].map(l => {
    // the model reads 223 pieces of words at most
      const h = hintOf(names, l);
      let list = [...names], full;
      do full = whisper.encode(` ${h.full(list.join(', '))}`); while (full.length > 220 && list.pop());
      return [l, { full: [...full], short: [...whisper.encode(` ${h.short}`)], none: [], sentences: h.sentences }];
    })), cost = { voices: 0.45, window: 9, runs: 0 }; // seconds a step takes, learned while running: a ten-second window of voices, a window of words
  const sides = [MIC, OTHERS].map(c => ({ c, windows: [], loud: [], until: 0, words: [] })),
    again = { parts: [], holes: [] },
    time = { voices: 0, listen: 0, write: 0, windows: 0 };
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
    if (jobs.length) await cutSome(jobs, total); return false;
  }

  async function cutSome(list, total) {
    const t = performance.now(), jobs = [];
    for (const n of list) {
      const start = n * HOP, data = await read(start, Math.min(WINDOW, total - start));
      for (const c of [MIC, OTHERS]) { const raw = new Float32Array(WINDOW); raw.set(channel(data, c)); jobs.push({ n, c, start, raw, sound: level(raw) }); }
    }
    await pause(); const found = await voices.cut(jobs); step();
    for (const [i, { c, start, raw }] of jobs.entries()) {
      const side = sides[c], w = { start: start / RATE, voices: found[i] }, loud = [], first = side.loud.length;
      for (let f = first; f * FRAME < start + WINDOW; f++) {
        let s = 0;
        for (let k = f * FRAME - start; k < (f + 1) * FRAME - start && k < WINDOW; k++) s += raw[k] ** 2;
        loud.push(+Math.sqrt(s / FRAME).toFixed(5));
      }
      side.loud.push(...loud); jobs[i].w = w; jobs[i].newLoud = loud;
    }
    let micLoud = null; const echo = echoLevel(sides[MIC].loud, sides[OTHERS].loud);
    for (const { n, c, sound, w, newLoud } of jobs) {
      if (c === MIC && echo)
        w.voices = w.voices.map(v => ({ runs: own(v.runs, w.start, echo), alone: own(v.alone, w.start, echo) })).filter(v => v.runs.length);
      for (const v of w.voices) {
        v.seconds = v.alone.reduce((s, [a, b]) => s + b - a, 0) * STEP; if (v.seconds < 1) continue;
        const parts = v.alone.map(([a, b]) => sound.subarray(Math.round(a * STEP * RATE), Math.round(b * STEP * RATE))),
          joined = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
        let at = 0;
        for (const p of parts) { joined.set(p, at); at += p.length; }
        v.print = Array.from(await voices.print(joined), x => +x.toFixed(4));
      }
      // both sides in one line, so that a crash never leaves half a step
      sides[c].windows[n] = w; if (c === OTHERS) note({ cut: [[sides[MIC].windows[n], micLoud], [w, newLoud]] }); else micLoud = newLoud;
    }
    time.voices += performance.now() - t; cost.voices = (performance.now() - t) / 1000 / list.length;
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
    let t = performance.now();
    const began = t, heard = await whisper.listen(await soundOf(window));
    step();
    time.listen += performance.now() - t;
    t = performance.now();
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
    time.write += performance.now() - t;
    time.windows++;
    step();
    cost.window += ((performance.now() - began) / 1000 - cost.window) / Math.min(4, ++cost.runs);
    log.trace?.({ window, lean, silence, spoken, ...r });
    if (spoken < 3 && (r.certainty < SURE || silence > 0.4 && r.certainty < 0.7)) return [];
    const words = (r.stuck ? unloop(r.words) : r.words).map(w => ({ text: w.text.trim(), ...placeWord(window, w), p: +w.p.toFixed(3), lang: r.language }));
    if (parts && spoken >= 3 && Math.abs(lean) < MIXED && (missed(window, words, { gap: 1 }).length || thin(window, words))) {
      log(`mixed ${lean.toFixed(1)} in ${window.length.toFixed(0)} s`);
      return null;
    }
    if (r.stuck) log('stuck'); if (r.certainty < 0.5) log(`unsure ${r.certainty.toFixed(2)}`);
    return words;
  }

  // One window, and what is left to do because of it. until: how far each side is written with it.
  async function run({ window, cuts = 4, tried, until = [0, 0], part, tries }) {
    await pause();
    const words = await write(window, cuts),
      line = {
        words: words ?? [],
        holes: words ? missed(window, words, { whole: !!part
          || !words.length && window.pieces.reduce((n, p) => n + p.to - p.from, 0) >= 4 }).map(({ pieces: [p] }) => ({ from: p.from, to: p.to, c: p.c, tried }))
        : [],
        until, part, tries,
      };
    if (!words) line.split = halves(window).map(h => ({ spans: h.pieces.map(p => [p.from, p.to, p.c]), cuts: cuts - 1, tried })); learn(line); note(line);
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
    for (let job; !stop();) {
      const next = !live && nextPart(), window = next ? null : nextWindow(unwritten(settled === Infinity), settled, { live }); if (!next && !window) break;
      job = next || { window, until: [MIC, OTHERS].map(c => Math.max(0, ...window.pieces.filter(p => p.c === c).map(p => p.to))) }; onStep(); await run(job);
    }
    onStep();
  }

  // Windows of words still to be written. What nobody has listened to yet counts with the share of speech found so far.
  const long = list => list.reduce((n, [from, to]) => n + to - from, 0),
    voicesLeft = total => Math.max(0, Math.ceil(total / HOP) - 1 - sides[MIC].windows.length);
  const wordsLeft = total => {
    const heard = sides[MIC].windows.length * HOP / RATE, share = heard > 60 ? long(sides.flatMap(x => speech(x.windows))) / heard : 0.8;
    return (long(unwritten(true)) + voicesLeft(total) * HOP / RATE * share) / 22 + again.parts.length + again.holes.filter(h => !h.tried && h.to - h.from >= 2.5).length / 3;
  };

  // Everything said before this moment is written.
  const upTo = settled => { const first = unwritten(settled === Infinity)[0]; return Math.max(0, Math.min(settled, first ? first[0] : Infinity)); };

  return {
    get device() { return whisper.device; }, time,
    // During the meeting: does what can be done with the sound so far and returns. onStep: after every window, so that the user sees how far it is.
    async advance(total, { stop = () => false, onStep = () => {} } = {}) {
      while (await cutVoices(total, false) && !stop());
      const n = sides[MIC].windows.length, settled = n ? (n - 1) * HOP / RATE + 7.5 : 0, state = () => ({ written: upTo(settled), heard: settled });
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
      let seen = time.windows; const count = () => { done += (time.windows - seen) * cost.window; seen = time.windows; tell(cost.window); };
      await writeAll(Infinity, { onStep: count });
      for (let job; (job = nextPart() || nextAgain());) { await run(job); count(); }
      onProgress({ at: 0.99, next: 1, ms: 1000 });
      const found = settle(sides, { seconds, room, me, terms, said: reads[language].sentences });
      if (names.includes('Claude')) for (const p of found.phrases) p.text = tellApart(p.text);
      return { ...found, time };
    },
  };
}

// Raises quiet stretches, up to sixteen times, so that a soft voice next to a loud one is not taken for silence. Pauses within loud speech stay quiet: the
// loudest moment within a second and a half counts.
export function level(sound, { frame = 800, reach = 30, want = 0.08, most = 16 } = {}) {
  const n = Math.ceil(sound.length / frame), loud = new Float32Array(n), gain = new Float32Array(n + 1);
  for (let f = 0; f < n; f++) {
    let s = 0, k = 0;
    for (let i = f * frame; i < (f + 1) * frame && i < sound.length; i++, k++) s += sound[i] ** 2;
    loud[f] = Math.sqrt(s / k);
  }
  for (let f = 0; f < n; f++) {
    let top = 0;
    for (let k = Math.max(0, f - reach); k <= Math.min(n - 1, f + reach); k++) if (loud[k] > top) top = loud[k];
    gain[f] = Math.max(1, Math.min(most, want / (top || 1)));
  }
  gain[n] = gain[n - 1];
  return sound.map((x, i) => { const f = i / frame | 0, at = i / frame - f; return x * (gain[f] + (gain[f + 1] - gain[f]) * at); });
}

// How loud the others come back through the microphone, as a share of their own loudness; null when that cannot be told.
export function echoLevel(mic, far) {
  const r = [];
  for (let i = 0; i < mic.length; i++) if (far[i] > 0.003) r.push(mic[i] / far[i]);
  if (r.length < 120) return null;
  r.sort((a, b) => a - b);
  return r[r.length >> 1];
}

// Words and voices of both sides -> phrases. who: 'me', 'room1'... (others at the same microphone), 0, 1, 2... (people on the computer side, in the order
// they first speak).
export function settle(sides, { seconds, room = false, me = null, terms = '', said = [] } = {}) {
  const phrases = [], prints = {}, order = s => [...s.words].sort((a, b) => a.start - b.start), [mic, far] = sides;
  const people = findPeople(far.windows), heard = timeline(far.windows, people.prints.length, seconds); people.prints.forEach((p, i) => { prints[i] = p; });
  const here = findPeople(mic.windows, { least: 20 }),
    near = timeline(mic.windows, here.prints.length, seconds),
    names = here.prints.map(() => 'me'),
    talk = near.map(h => h.reduce((s, x) => s + (x > 0.4 ? STEP : 0), 0));
  // A voice at the microphone that is always heard together with one of the others, and sounds like them, is their echo.
  here.prints.forEach((p, i) => {
    people.prints.forEach((q, k) => {
      if (dot(p, q) < 0.35) return;
      let both = 0;
      near[i].forEach((x, t) => { if (x > 0.4 && Math.max(heard[k][t], heard[k][t - 12] ?? 0) > 0.3) both += STEP; });
      if (both > talk[i] * 0.6) names[i] = null;
    });
  });
  const real = names.map((n, i) => i).filter(i => names[i]);
  if (real.length) {
    const first = me ? real.reduce((a, b) => (dot(here.prints[b], me) > dot(here.prints[a], me) ? b : a)) : -1,
      own = first >= 0 && dot(here.prints[first], me) >= 0.5 ? first : real.reduce((a, b) => (talk[b] > talk[a] ? b : a));
    let n = 0;
    for (const i of real) if (i !== own && room && dot(here.prints[i], here.prints[own]) < 0.3) names[i] = `room${++n}`;
    prints.me = here.prints[own];
    for (const i of real) if (names[i] !== 'me') prints[names[i]] = here.prints[i];
  }
  for (const p of speakers(order(mic), near)) if (!names.length || names[p.who]) phrases.push({ ...p, who: names[p.who] ?? 'me', c: MIC });
  for (const p of speakers(order(far), heard)) phrases.push({ ...p, c: OTHERS });
  const alone = real.length === 1 ? talk[real[0]] : 0; // seconds of a single voice at the microphone: enough of it teaches the app the user's own voice
  return {
    phrases: phrases.filter(p => !isGhost(p.text, terms, {
      said, sure: p.words.reduce((s, w) => s + w[3], 0) / p.words.length,
    })).sort((a, b) => a.start - b.start || a.end - b.end),
    prints, alone,
  };
}
