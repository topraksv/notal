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
    const all = new Float32Array(tail.length + piece.length);
    all.set(tail); all.set(piece, tail.length);
    const out = new Float32Array(Math.max(0, Math.ceil((all.length - half - at) / step))); let n = 0;
    for (; n < out.length && at + half < all.length; at += step) {
      const c = Math.floor(at), row = Math.round((at - c) * phases) * taps, first = c - half + 1;
      let sum = 0;
      for (let k = 0; k < taps; k++) sum += all[first + k] * table[row + k];
      out[n++] = sum;
    }
    const drop = Math.max(0, Math.floor(at) - half);
    tail = all.slice(drop); at -= drop;
    return out.subarray(0, n);
  };
}

// The samples of a file, one after the other -> pieces of the same sound in one channel at 16 kHz. Where the file has a gap there is silence.
export function toSpeech(to = 16000) {
  let convert, rate = 0, made = 0, part = new Float32Array(0);
  return sample => {
    const { numberOfFrames: count, numberOfChannels: channels, sampleRate, timestamp } = sample, mono = new Float32Array(count);
    if (part.length < count) part = new Float32Array(count);
    for (let planeIndex = 0; planeIndex < channels; planeIndex++) {
      sample.copyTo(part, { planeIndex, format: 'f32-planar' });
      for (let i = 0; i < count; i++) mono[i] += part[i] / channels;
    }
    sample.close();
    if (rate !== sampleRate) { convert = toSpeechRate(sampleRate); rate = sampleRate; }
    const gap = Math.round(timestamp * to) - made, pieces = gap > to / 10 ? [new Float32Array(gap), convert(mono)] : [convert(mono)];
    for (const p of pieces) made += p.length;
    return pieces;
  };
}
