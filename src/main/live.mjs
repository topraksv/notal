// The transcript grows while the meeting is recorded, so that only its last seconds are left to do when the meeting ends.
// It must never be felt: it waits when pictures of the recording are lost, when memory is short or the battery is low, and what it leaves is done after the
// meeting.
import os from 'node:os';

const WARMUP = 8000, REST = 60000, GB = 2 ** 30;

// start(options) -> { done, post, stop }. samples(): how much sound is on disk. power(): false when the battery is nearly empty. every: ms between two
// looks at the sound. patience: how often pictures may be lost before it gives up. begin, keep: free memory to begin with, and to go on with.
export function goLive({
  start, samples, power = () => true, onChange = () => {}, onState = () => {}, every = 2000, patience = 5, begin = 4 * GB, keep = 2 * GB, now = Date.now,
  free = os.freemem, log = () => {},
}) {
  const born = now();
  let engine = null, failed = 0, resting = 0, strains = 0, over = false, paused = null, state = { at: null, later: false };
  const tell = patch => { const next = { ...state, ...patch }; if (JSON.stringify(next) === JSON.stringify(state)) return; state = next; onChange(state); };
  const drop = () => { engine?.stop(); engine = null; tell({ later: true }); };

  function tick() {
    if (over || state.later) return;
    const t = now();
    if (!engine) {
      if (t - born < WARMUP || t < resting || !power()) return;
      if (free() < begin) { if (t - born > 60000) tell({ later: true }); return; }
      const mine = engine = start({ onState: s => { if (engine !== mine) return; if ('written' in s) tell({ at: s.written }); onState(s); } });
      paused = null;
      mine.done.catch(e => {
        if (engine !== mine || over) return;
        engine = null;
        log(`live ${e.message}`);
        if (++failed > 1) tell({ later: true }); else resting = now() + 10000;
      });
    }
    if (free() < keep) return drop();
    const wait = t < resting || !power();
    if (wait !== paused) engine.post({ pause: paused = wait });
    engine.post({ written: samples() });
  }
  const timer = setInterval(tick, every);

  return {
    tick, state: () => state,
    // Pictures were lost. Once can be anything; again and again means this computer cannot do both. Returns whether there was something to stop.
    strain() {
      if (over || !engine || now() < resting) return false;
      resting = now() + REST;
      if (++strains > patience) drop(); else tick();
      return true;
    },
    // The meeting is over: gives the running engine to whoever wants the result, or null. It may take all the power now, unless a meeting goes on (stay).
    // Whoever closes the sound file tells it where the sound ends.
    finish(stay = false) {
      const e = engine;
      over = true;
      clearInterval(timer);
      engine = null;
      e?.post({ pause: false, stay });
      return e;
    },
    cancel() { over = true; clearInterval(timer); engine?.stop(); engine = null; },
  };
}

// What the recording screen shows: the sentences Whisper has written, and after them the draft of what it has not written yet.
// lines(): [{ c, text, draft }], c being the side that speaks.
export function spoken({ most = 40 } = {}) {
  let said = [], at = 0, words = [], open = [];
  // one side's words -> sentences, so that two people who talk at once do not cut each other's lines
  const sentences = c => said.filter(w => w.c === c).sort((a, b) => a.start - b.start).reduce((out, w) => {
    const l = out.at(-1);
    if (l && w.start - l.end < 1 && !/[.?!…]$/.test(l.text)) { l.text += ` ${w.text}`; l.end = w.end; } else out.push({ c, start: w.start, end: w.end, text: w.text });
    return out;
  }, []);
  return {
    whisper(s) { said = s.said; at = s.reached; words = words.filter(w => w.end > at); },
    // Whisper may be resting or have given up: then the draft of the last two minutes stands alone
    draft(s) { words.push(...s.words); open = s.open; const end = words.at(-1)?.end ?? 0; words = words.filter(w => w.end > end - 120); },
    clear() { words = []; open = []; }, // the draft has ended: old words must not look like new ones
    lines() {
      const out = [], add = (c, key, text) => {
        if (out.at(-1)?.c !== c) out.push({ c, text: '', draft: '' });
        out.at(-1)[key] += (out.at(-1)[key] && ' ') + text;
      };
      for (const s of [...sentences(0), ...sentences(1)].sort((a, b) => a.start - b.start)) add(s.c, 'text', s.text);
      for (const w of [...words, ...open]) if ((w.start + w.end) / 2 > at) add(w.c, 'draft', w.text);
      return out.slice(-most);
    },
  };
}
