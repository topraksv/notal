// Sound of any sample rate to the 16 kHz the speech models want, piece by piece. The windowed sinc keeps what lies above 8 kHz from folding back into the
// speech.
export function toSpeechRate(from, to = 16000, { wings = 8, phases = 256 } = {}) {
  if (from === to) return x => x;
  const step = from / to, cut = Math.min(1, to / from) * 0.94, half = Math.ceil(wings / cut), taps = 2 * half, table = new Float32Array((phases + 1) * taps);
  for (let p = 0; p <= phases; p++) {
    let sum = 0; const row = table.subarray(p * taps, (p + 1) * taps);
    for (let k = 0; k < taps; k++) {
      const d = k - half + 1 - p / phases, x = Math.PI * d * cut;
      row[k] = (x ? Math.sin(x) / x : 1) * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.abs(d) / half)));
      sum += row[k];
    }
    for (let k = 0; k < taps; k++) row[k] /= sum;
  }
  let tail = new Float32Array(half), at = half; // where the next sample is taken, counted in the kept rest
  return piece => {
    const all = new Float32Array(tail.length + piece.length); all.set(tail); all.set(piece, tail.length);
    const out = new Float32Array(Math.max(0, Math.ceil((all.length - half - at) / step))); let n = 0;
    for (; n < out.length && at + half < all.length; at += step) {
      const c = Math.floor(at), row = Math.round((at - c) * phases) * taps, first = c - half + 1;
      let sum = 0;
      for (let k = 0; k < taps; k++) sum += all[first + k] * table[row + k];
      out[n++] = sum;
    }
    const drop = Math.max(0, Math.floor(at) - half); tail = all.slice(drop); at -= drop; return out.subarray(0, n);
  };
}
