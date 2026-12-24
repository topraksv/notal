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
