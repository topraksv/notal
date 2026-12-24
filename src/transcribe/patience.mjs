// How long to wait for a model before its process is ended and started again.
// a step that does nothing; one that still works; loading, which on a first start includes building programs for the graphics chip
const STUCK = 90000, SLOW = 300000, OPENING = 600000;

// beat: ms since the last finished step, worked: processor time used since then, in ms.
// A step takes a few seconds. On a computer that is busy with everything else it may take minutes: as long as the process gets work done, it is slow and
// not stuck.
export const stuck = ({ beat, worked = 0, opening = false }) => beat > (opening ? OPENING : worked > beat * 0.05 ? SLOW : STUCK);

// Milliseconds since the last reset(). A clock that jumped means that the computer slept: that is nobody's silence.
export function silence(now = Date.now) {
  let last = now(), looked = last;
  return { reset() { last = looked = now(); }, get ms() { const t = now(); if (t - looked > 20000) last = t; looked = t; return t - last; } };
}
