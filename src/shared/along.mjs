// How far a running step is at this moment. The models speak up after each piece of work, and a piece can take ten seconds. In between, the bar goes on
// towards the place where the piece is expected to end; when that takes longer than thought it slows down and never gets there on its own.
export function along({ progress = 0, next = 0, ms = 0, told = 0 }, now = Date.now()) {
  if (!(next > progress && ms > 0)) return progress;
  const x = Math.max(0, now - told) / ms;
  return progress + (next - progress) * (x < 0.7 ? x : 1 - 0.3 * Math.exp((0.7 - x) / 0.3));
}
