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

// Whether the loudspeaker is heard in the microphone: it is much louder while the others speak than in the quiet moments, and quiet moments with a headset
// on sound the same either way. Loudness of the last minute in steps of 20 ms.
export function echoHeard(mic, far) {
  const during = [], quiet = []; let since = 99;
  for (let i = 0; i < mic.length; i++) {
    since = far[i] > 0.003 ? 0 : since + 1;
    if (far[i] > 0.02) during.push(mic[i]); else if (since > 25) quiet.push(mic[i]);
  }
  if (during.length < 400 || quiet.length < 100) return false;
  const at = (list, share) => list.sort((a, b) => a - b)[Math.floor(list.length * share)];
  return at(during, 0.4) > Math.max(0.004, 4 * at(quiet, 0.3));
}
