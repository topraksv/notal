// The transcript grows while the meeting is recorded, so that only its last seconds are left to do when the meeting ends.
// It must never be felt: it waits when pictures of the recording are lost, when memory is short or the battery is low, and what it leaves is done after the
// meeting.
import os from 'node:os';

const WARMUP = 8000, REST = 60000, MEMORY = 4 * 2 ** 30, SHORT = 2 * 2 ** 30; // free memory to begin with, and to go on with

// start(options) -> { done, post, stop }. samples(): how much sound is on disk. power(): false when the battery is nearly empty.
export function goLive({ start, samples, power = () => true, onChange = () => {}, now = Date.now, free = os.freemem, log = () => {} }) {
  const born = now();
  let engine = null, failed = 0, resting = 0, strains = 0, over = false, paused = null, state = { at: null, later: false };
  const tell = patch => { const next = { ...state, ...patch }; if (JSON.stringify(next) === JSON.stringify(state)) return; state = next; onChange(state); };
  const drop = () => { engine?.stop(); engine = null; tell({ later: true }); };

  function tick() {
    if (over || state.later) return;
    const t = now();
    if (!engine) {
      if (t - born < WARMUP || t < resting || !power()) return;
      if (free() < MEMORY) { if (t - born > 60000) tell({ later: true }); return; }
      const mine = engine = start({ onState: ({ written }) => tell({ at: written }) });
      paused = null;
      mine.done.catch(e => {
        if (engine !== mine || over) return;
        engine = null;
        log(`live ${e.message}`);
        if (++failed > 1) tell({ later: true }); else resting = now() + 10000;
      });
    }
    if (free() < SHORT) return drop();
    const wait = t < resting || !power();
    if (wait !== paused) engine.post({ pause: paused = wait });
    engine.post({ written: samples() });
  }
  const timer = setInterval(tick, 2000);

  return {
    tick, state: () => state,
    // Pictures were lost. Once can be anything; again and again means this computer cannot do both.
    strain() {
      if (over || !engine || now() < resting) return;
      resting = now() + REST;
      if (++strains > 5) drop(); else tick();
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
