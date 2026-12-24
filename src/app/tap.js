// Audio worklet: hands over both channels as interleaved 16-bit samples, half a second at a time.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Int16Array(16000); this.n = this.frames = 0; this.port.onmessage = () => this.send(); }
  send() { if (this.n) { const b = this.block.slice(0, this.n); this.port.postMessage(b, [b.buffer]); this.n = 0; } }
  put(l, r) { this.block[this.n++] = l; this.block[this.n++] = r; this.frames++; if (this.n === this.block.length) this.send(); }
  process([input]) {
    // Sound stands still for a moment when a headset is changed. Silence takes its place, because the times of the transcript are those of the video.
    const now = Date.now(); this.from ??= now; const lost = Math.floor((now - this.from) * 16) - this.frames;
    if (lost > 16000 * 600) this.from = now - this.frames / 16; else if (lost > 16000) for (let i = 0; i < lost; i++) this.put(0, 0); // more than ten minutes is a clock set anew
    const l = input[0], r = input[1] ?? l, sample = (c, i) => (c ? Math.max(-1, Math.min(1, c[i])) * 32767 : 0);
    for (let i = 0; i < 128; i++) this.put(sample(l, i), sample(r, i));
    return true;
  }
}
registerProcessor('tap', Tap);
