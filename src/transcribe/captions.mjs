// A small Turkish model writes what is being said within a second or two. It knows no punctuation and few English words, so during the meeting it is a
// draft for the screen, and after it a second opinion on Whisper's text. Both sides are heard at once; who speaks is told by which side is louder.
import { echoHeard, echoLevel } from './loudness.mjs';

const RATE = 16000, FRAME = RATE / 50, SHORTEST = 3 * 50, LONGEST = 9 * 50; // loudness every 20 ms; a piece is 3 to 9 seconds long
const HUSH = 0.0025, PAUSE = 0.15; // nobody speaks below this loudness; a pause is this quiet compared with the speech around it

// hear: openEar() of zipformer.mjs. read(from, count): Int16Array, both sides interleaved.
export function captions({ hear, read }) {
  const mic = [], far = []; // loudness of the last minute, for the echo of the others in the microphone
  let echo = 0, at = 0, noted = 0; // the first sample that is not in a finished piece, and in no loudness yet

  function listen(total) {
    const data = read(at, total - at), n = data.length >> 1, sound = new Float32Array(n), sides = [0, 1].map(() => new Float32Array(Math.floor(n / FRAME)));
    for (let i = 0; i < n; i++) sound[i] = Math.max(-1, Math.min(1, (data[i * 2] + data[i * 2 + 1]) / 32768));
    for (const [c, loud] of sides.entries()) for (let f = 0; f < loud.length; f++) {
      let s = 0;
      for (let i = f * FRAME; i < (f + 1) * FRAME; i++) s += data[i * 2 + c] ** 2;
      loud[f] = Math.sqrt(s / FRAME) / 32768;
    }
    for (let f = Math.max(0, Math.ceil((noted - at) / FRAME)); f < sides[0].length; f++) { mic.push(sides[0][f]); far.push(sides[1][f]); noted = at + (f + 1) * FRAME; }
    if (mic.length > 3500) { mic.splice(0, 500); far.splice(0, 500); }
    return { sound, sides, loud: sides[0].map((x, f) => Math.max(x, sides[1][f])) };
  }

  // Where a piece can end: the last real pause after three seconds, or the quietest moment once it is nine seconds long.
  function cutOf(loud) {
    const around = f => { let s = 0; for (let k = -5; k <= 5; k++) s = Math.max(s, loud[f + k] ?? 0); return s; };
    const top = loud.reduce((a, b) => Math.max(a, b), 0), to = Math.min(loud.length - 6, LONGEST);
    let best = -1, low = Infinity;
    for (let f = SHORTEST; f <= to; f++) { const x = around(f); if (x <= low) { low = x; best = f; } }
    return best > 0 && (low < Math.max(HUSH, top * PAUSE) || loud.length >= LONGEST) ? best : -1;
  }

  async function words({ sound, sides }, a, b, start) {
    echo = echoLevel(mic, far) ?? echo; // the others may have been silent for a while
    const list = await hear(sound.subarray(a * FRAME, b * FRAME));
    const strength = (loud, w) => { let s = 0; for (let f = a + Math.floor(w.start * 50); f < Math.min(b, a + Math.ceil(w.end * 50) + 5); f++) s += loud[f] ?? 0; return s; };
    for (const w of list) w.c = strength(sides[0], w) > strength(sides[1], w) * Math.max(1, echo * 2.5) ? 0 : 1;
    // one word alone on the other side is an echo or a breath
    return list.map((w, i) => ({
      text: w.text, start: start + a / 50 + w.start, end: start + a / 50 + w.end, c: i && i < list.length - 1 && list[i - 1].c === list[i + 1].c ? list[i - 1].c : w.c,
    }));
  }

  // The sound so far -> { words: pieces that are finished, open: the one still being said, echo: the microphone hears the loudspeaker }. behind: more than
  // that many seconds are left out. all: what is still being said is wanted too.
  return async function advance(total, { behind = 60, all = true } = {}) {
    if (total - at > behind * RATE) at = noted = total - behind * RATE;
    const heard = listen(total), begin = at / RATE, done = [];
    let a = 0;
    for (let cut; (cut = cutOf(heard.loud.subarray(a))) > 0; a += cut)
      if (heard.loud.subarray(a, a + cut).some(x => x > HUSH)) done.push(...await words(heard, a, a + cut, begin));
    at += a * FRAME;
    const rest = heard.loud.subarray(a), open = all && rest.some(x => x > HUSH) ? await words(heard, a, heard.loud.length, begin) : [];
    return { words: done, open, echo: echoHeard(mic, far) };
  };
}
