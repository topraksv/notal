// The light model that writes along on the screen while a meeting is recorded. The transcript itself is made after the meeting: a large model next to a
// running meeting costs pictures, and then the whole screen stutters. This one must never be felt either: it rests when pictures of the recording are lost
// or nobody can see it, and ends when that happens again or memory is short.
import os from 'node:os';

const WARMUP = 8000, REST = 60000, GB = 2 ** 30;

// start(options) -> { done, post, stop }. samples(): how much sound is on disk. wanted(): false while nobody looks or the battery is nearly empty. onEnd():
// it has given up for this recording. every: ms between two looks at the sound. begin, keep: free memory to begin with, and to go on with.
export function goLive({
  start, samples, wanted = () => true, onState = () => {}, onEnd = () => {}, every = 1500, begin = 3.5 * GB, keep = 3 * GB, now = Date.now,
  free = os.freemem, log = () => {},
}) {
  const born = now();
  let engine = null, failed = false, strained = false, resting = 0, over = false, paused = null;
  const end = () => { if (over) return; over = true; clearInterval(timer); engine?.stop(); engine = null; onEnd(); };

  function tick() {
    if (over) return;
    const t = now();
    if (!engine) {
      if (t - born < WARMUP || t < resting || !wanted()) return;
      if (free() < begin) { if (t - born > 60000) end(); return; }
      const mine = engine = start({ onState: s => { if (engine === mine) onState(s); } });
      paused = null;
      mine.done.catch(e => {
        if (engine !== mine || over) return;
        engine = null;
        log(`live ${e.message}`);
        if (failed) end();
        failed = true;
        resting = now() + 10000;
      });
    }
    if (free() < keep) return end();
    const wait = t < resting || !wanted();
    if (wait !== paused) engine.post({ pause: paused = wait });
    engine.post({ written: samples() });
  }
  const timer = setInterval(tick, every);

  return {
    tick,
    // Pictures were lost. Once can be anything; twice means this computer cannot do both.
    strain() {
      if (over || !engine || now() < resting) return;
      if (strained) return end();
      strained = true;
      resting = now() + REST;
      tick();
    },
    cancel() { over = true; clearInterval(timer); engine?.stop(); engine = null; },
  };
}

// Whether to suggest a headset. The microphone has to hear the loudspeaker in three looks, a while apart; three looks without it take the hint back.
export function headset({ every = 20000, now = Date.now } = {}) {
  let looked = -Infinity, n = 0, on = false;
  return echo => {
    if (now() - looked < every) return on;
    looked = now();
    n = Math.max(0, Math.min(3, n + (echo ? 1 : -1)));
    if (n === 3 || !n) on = n > 0;
    return on;
  };
}

// What the recording screen shows of the last two minutes. lines(): [{ c, text, draft }], c being the side that speaks, draft the words that may still change.
export function spoken({ most = 40, back = 120 } = {}) {
  let words = [], open = [];
  return {
    hear(s) { words.push(...s.words); open = s.open; const end = words.at(-1)?.end ?? 0; words = words.filter(w => w.end > end - back); },
    clear() { words = []; open = []; },
    lines() {
      const out = [];
      let last = null;
      for (const [key, list] of [['text', words], ['draft', open]]) for (const w of list) {
        // the model knows no full stops: a long speech gets a new line where somebody took a breath
        if (last?.c !== w.c || w.start - last.end > 0.8 && out.at(-1).text.length > 90) out.push({ c: w.c, text: '', draft: '' });
        out.at(-1)[key] += (out.at(-1)[key] && ' ') + w.text;
        last = w;
      }
      return out.slice(-most);
    },
  };
}
