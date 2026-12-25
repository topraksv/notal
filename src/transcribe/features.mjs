// Sound -> the pictures the models look at: Whisper's log-mel spectrogram and the filter bank of the voice model.
const RATE = 16000;

// Complex Fourier transform for lengths made of 4, 2 and 5 (Stockham, no bit reversal). Returns fn(re, im), which works in place.
function fourier(n) {
  const stages = [];
  for (let l = 1; l < n;) {
    const rest = n / l, r = rest % 4 === 0 ? 4 : rest % 2 === 0 ? 2 : 5, c = new Float64Array(l * r), s = new Float64Array(l * r);
    for (let j = 0; j < l; j++) for (let p = 0; p < r; p++) {
      const w = 2 * Math.PI * j * p / (l * r);
      c[j * r + p] = Math.cos(w);
      s[j * r + p] = -Math.sin(w);
    }
    stages.push({ l, r, m: n / (l * r), c, s });
    l *= r;
  }
  const tr = new Float64Array(n),
    ti = new Float64Array(n),
    C1 = Math.cos(0.4 * Math.PI),
    C2 = Math.cos(0.8 * Math.PI),
    S1 = Math.sin(0.4 * Math.PI),
    S2 = Math.sin(0.8 * Math.PI);
  return (re, im) => {
    let ar = re, ai = im, br = tr, bi = ti;
    for (const { l, r, m, c, s } of stages) {
      const q = l * m;
      for (let j = 0; j < l; j++) {
        const base = j * r * m, to = j * m, t = j * r;
        for (let k = 0; k < m; k++) {
          let i = base + k;
          const o = to + k, x0 = ar[i], y0 = ai[i];
          i += m;
          let c1 = c[t + 1], s1 = s[t + 1];
          const x1 = ar[i] * c1 - ai[i] * s1, y1 = ar[i] * s1 + ai[i] * c1;
          if (r === 2) { br[o] = x0 + x1; bi[o] = y0 + y1; br[o + q] = x0 - x1; bi[o + q] = y0 - y1; continue; }
          i += m;
          c1 = c[t + 2];
          s1 = s[t + 2];
          const x2 = ar[i] * c1 - ai[i] * s1, y2 = ar[i] * s1 + ai[i] * c1;
          i += m;
          c1 = c[t + 3];
          s1 = s[t + 3];
          const x3 = ar[i] * c1 - ai[i] * s1, y3 = ar[i] * s1 + ai[i] * c1;
          if (r === 4) {
            const a = x0 + x2, b = y0 + y2, d = x0 - x2, e = y0 - y2, f = x1 + x3, g = y1 + y3, h = x1 - x3, u = y1 - y3;
            br[o] = a + f;
            bi[o] = b + g;
            br[o + q] = d + u;
            bi[o + q] = e - h;
            br[o + 2 * q] = a - f;
            bi[o + 2 * q] = b - g;
            br[o + 3 * q] = d - u;
            bi[o + 3 * q] = e + h;
            continue;
          }
          i += m; c1 = c[t + 4]; s1 = s[t + 4];
          const x4 = ar[i] * c1 - ai[i] * s1, y4 = ar[i] * s1 + ai[i] * c1;
          const a = x1 + x4,
            b = y1 + y4,
            d = x2 + x3,
            e = y2 + y3,
            f = x1 - x4,
            g = y1 - y4,
            h = x2 - x3,
            u = y2 - y3,
            ax = x0 + C1 * a + C2 * d,
            ay = y0 + C1 * b + C2 * e,
            bx = x0 + C2 * a + C1 * d,
            by = y0 + C2 * b + C1 * e,
            cx = S1 * g + S2 * u,
            cy = S1 * f + S2 * h,
            dx = S2 * g - S1 * u,
            dy = S2 * f - S1 * h;
          br[o] = x0 + a + d;
          bi[o] = y0 + b + e;
          br[o + q] = ax + cx;
          bi[o + q] = ay - cy;
          br[o + 4 * q] = ax - cx;
          bi[o + 4 * q] = ay + cy;
          br[o + 2 * q] = bx + dx;
          bi[o + 2 * q] = by - dy;
          br[o + 3 * q] = bx - dx;
          bi[o + 3 * q] = by + dy;
        }
      }
      [ar, br] = [br, ar]; [ai, bi] = [bi, ai];
    }
    if (ar !== re) { re.set(ar); im.set(ai); }
  };
}

// Triangular filters as [first bin, weights]. scale: 'slaney' as Whisper was trained with, 'kaldi' as voice models are.
function melFilters({ bins, count, size, low, high, scale }) {
  const linear = 200 / 3, knee = 1000, ratio = Math.log(6.4) / 27;
  const toMel = scale === 'kaldi' ? f => 1127 * Math.log(1 + f / 700) : f => f < knee ? f / linear : knee / linear + Math.log(f / knee) / ratio;
  const toHz = m => m < knee / linear ? m * linear : knee * Math.exp(ratio * (m - knee / linear));
  const a = toMel(low), b = toMel(high), edge = Array.from({ length: count + 2 }, (_, i) => a + (b - a) * i / (count + 1)), out = [];
  for (let k = 0; k < count; k++) {
    const [l, c, r] = edge.slice(k, k + 3), hz = scale === 'kaldi' ? null : [l, c, r].map(toHz), w = []; let first = -1;
    for (let i = 0; i < bins; i++) {
      const f = i * RATE / size, x = hz ? f : toMel(f), [p, q, s] = hz ?? [l, c, r], v = Math.min((x - p) / (q - p), (s - x) / (s - q));
      if (v > 0) { if (first < 0) first = i; w[i - first] = v * (hz ? 2 / (hz[2] - hz[0]) : 1); }
    }
    out.push([Math.max(0, first), Float32Array.from(w, x => x ?? 0)]);
  }
  return out;
}

let whisper = null;
// 30 seconds of sound -> 128 x 3000. audio may be shorter; the rest counts as silence.
export function logMel(audio, { frames = 3000, mels = 128 } = {}) {
  const N = 400, HOP = 160;
  whisper ??= {
    fft: fourier(N), filters: melFilters({ bins: 201, count: mels, size: N, low: 0, high: 8000, scale: 'slaney' }),
    hann: Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)),
  };
  const { fft, filters, hann } = whisper,
    out = new Float32Array(mels * frames),
    re = new Float64Array(N),
    im = new Float64Array(N),
    power = [new Float64Array(201), new Float64Array(201)],
    total = frames * HOP;
  const at = i => { if (i < 0) i = -i; else if (i >= total) i = 2 * total - 2 - i; return i < audio.length ? audio[i] : 0; }; // edges are mirrored
  const used = Math.min(frames, Math.ceil((audio.length + N) / HOP) + 1); let max = -Infinity;
  out.fill(-10);
  for (let t = 0; t < used; t += 2) { // two frames in one transform: one as the real, one as the imaginary part
    const a = t * HOP - N / 2, b = a + HOP;
    for (let i = 0; i < N; i++) { re[i] = at(a + i) * hann[i]; im[i] = at(b + i) * hann[i]; }
    fft(re, im);
    for (let k = 0; k <= 200; k++) {
      const j = (N - k) % N, xr = (re[k] + re[j]) / 2, xi = (im[k] - im[j]) / 2, yr = (im[k] + im[j]) / 2, yi = (re[j] - re[k]) / 2;
      power[0][k] = xr * xr + xi * xi;
      power[1][k] = yr * yr + yi * yi;
    }
    for (let s = 0; s < 2 && t + s < frames; s++) for (let m = 0; m < mels; m++) {
      const [first, w] = filters[m];
      let sum = 0;
      for (let i = 0; i < w.length; i++) sum += w[i] * power[s][first + i];
      const v = Math.log10(Math.max(sum, 1e-10));
      out[m * frames + t + s] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], max - 8) + 4) / 4;
  return out;
}

// Kaldi's filter bank: frames x 80, logarithms. at(frame): the first sample of a frame, sample(i): the sound there.
const BANDS = 80, LONG = 400;
const kaldi = (high, window) => ({
  fft: fourier(512), filters: melFilters({ bins: 256, count: BANDS, size: 512, low: 20, high, scale: 'kaldi' }),
  window: Float64Array.from({ length: LONG }, (_, i) => window(2 * Math.PI * i / (LONG - 1))),
});
function bank({ fft, filters, window }, { out, n, at, sample, gain }) {
  const N = 512, re = new Float64Array(N), im = new Float64Array(N), x = new Float64Array(LONG);
  for (let t = 0; t < n; t += 2) { // two frames in one transform, as above
    re.fill(0); im.fill(0);
    for (const [s, to] of [re, im].entries()) {
      if (t + s >= n) break;
      const a = at(t + s);
      let dc = 0;
      for (let i = 0; i < LONG; i++) dc += x[i] = sample(a + i);
      dc /= LONG;
      for (let i = 0; i < LONG; i++) to[i] = ((x[i] - dc) - 0.97 * (x[Math.max(0, i - 1)] - dc)) * gain * window[i];
    }
    fft(re, im);
    for (let s = 0; s < 2 && t + s < n; s++) for (let m = 0; m < BANDS; m++) {
      const [first, w] = filters[m];
      let sum = 0;
      for (let i = 0; i < w.length; i++) {
        const k = first + i, j = (N - k) % N, p = s ? (im[k] + im[j]) / 2 : (re[k] + re[j]) / 2, q = s ? (re[j] - re[k]) / 2 : (im[k] - im[j]) / 2;
        sum += w[i] * (p * p + q * q);
      }
      out[(t + s) * BANDS + m] = Math.log(Math.max(sum, 1.1920929e-7));
    }
  }
}

let voice = null;
// For the voice model: the mean of every band is taken away.
export function voiceBank(audio, frames) {
  voice ??= kaldi(8000, w => 0.54 - 0.46 * Math.cos(w));
  const n = Math.min(Math.max(0, 1 + Math.floor((audio.length - LONG) / 160)), frames), out = new Float32Array(frames * BANDS), mean = new Float64Array(BANDS);
  bank(voice, { out, n, at: t => t * 160, sample: i => audio[i], gain: 32768 });
  for (let t = 0; t < n; t++) for (let m = 0; m < BANDS; m++) mean[m] += out[t * BANDS + m];
  for (let t = 0; t < n; t++) for (let m = 0; m < BANDS; m++) out[t * BANDS + m] -= mean[m] / n;
  // a short voice is repeated, silence would change the print
  for (let t = n; t < frames && n; t++) out.copyWithin(t * BANDS, (t % n) * BANDS, (t % n + 1) * BANDS);
  return out;
}

let caption = null;
// For the live captions: a frame every 10 ms from the first sample to the last, the edges are mirrored.
export function captionBank(audio) {
  caption ??= kaldi(7600, w => (0.5 - 0.5 * Math.cos(w)) ** 0.85);
  const have = audio.length, n = Math.floor((have + 80) / 160), out = new Float32Array(n * BANDS);
  bank(caption, { out, n, at: t => t * 160 + 80 - LONG / 2, sample: i => audio[i < 0 ? -i - 1 : i >= have ? 2 * have - 1 - i : i], gain: 1 });
  return { frames: n, data: out };
}
