// Records one meeting: picture from a window or screen, computer sound and microphone. The MP4 is written by encoder-worker.mjs.
// The same sound also leaves as 16 kHz samples, microphone left and computer right, so the transcript knows who spoke.

// The graphics chip needs about 1.5 seconds for its first H.264 picture. Spent once after the start, it does not cost the beginning of a meeting.
export async function warmUp() {
  const encoder = new VideoEncoder({ output() {}, error() {} }), width = 1920, height = 1080;
  try {
    encoder.configure({ codec: 'avc1.64002a', width, height, bitrate: 6e6, framerate: 60, latencyMode: 'realtime', hardwareAcceleration: 'prefer-hardware' });
    const frame = new VideoFrame(new Uint8Array(width * height * 1.5), { format: 'I420', codedWidth: width, codedHeight: height, timestamp: 0 });
    encoder.encode(frame, { keyFrame: true });
    frame.close();
    await encoder.flush();
    encoder.close();
  } catch { /* no hardware encoder: the recording uses the other one */ }
}

// The first time a Mac asks the user about the microphone and about the computer's sound, and calls back only with the answer. The meeting does not wait for
// it: the recording begins, and what is allowed later joins it.
const soon = opening => Promise.race([opening, new Promise(done => setTimeout(done, 5000))]);

export class Recorder {
  // needSource('picture' | 'sound'): asks the app to line up what the next getDisplayMedia call returns; false when there is nothing to show.
  // onStrain(): pictures are being lost. onBlind(seconds): the picture ended there, on request.
  constructor(o) { Object.assign(this, { onStrain() {}, onBlind() {} }, o); }

  async start({ width, height, fps, videoBitrate, settle, systemAudio, mic }) {
    this.fps = fps;
    this.audio = new AudioContext({ sampleRate: 48000 });
    this.mix = this.audio.createMediaStreamDestination();
    this.speech = new AudioContext({ sampleRate: 16000 }); this.sides = this.speech.createChannelMerger(2);
    await this.speech.audioWorklet.addModule('tap.js');
    this.inputs = {};
    for (const name of ['system', 'mic']) {
      const gain = this.audio.createGain(), meter = this.audio.createAnalyser();
      meter.fftSize = 1024; gain.connect(meter); meter.connect(this.mix);
      this.inputs[name] = { gain, meter, on: name === 'mic' ? mic : systemAudio, side: name === 'mic' ? 0 : 1, stream: null, nodes: [] };
    }
    await Promise.all([this.audio.resume(), this.speech.resume()]);
    this.encoder = new Worker('encoder-worker.mjs', { type: 'module' });
    let begun; const started = new Promise(resolve => { begun = resolve; });
    this.done = new Promise((resolve, reject) => {
      this.encoder.onmessage = ({ data }) => {
        if (data.chunk) this.onChunk(data.chunk);
        else if (data.started) begun(); else if (data.strain) this.onStrain(); else if (data.blind !== undefined) this.onBlind(data.blind);
        else if (data.ended === this.picture) this.openPicture(); // window was closed: look for the next one
        else if (data.done) resolve(data.done); else if (data.error) reject(new Error(data.error));
      };
      this.encoder.onerror = e => reject(new Error(e.message || 'encoder'));
    });
    this.done.catch(() => {}); // also reported by start() and stop()
    const sound = new MediaStreamTrackProcessor({ track: this.mix.stream.getAudioTracks()[0] }).readable;
    await soon(Promise.all([this.inputs.system.on && this.openSound(), this.inputs.mic.on && this.openMic()]));
    if (this.stopped) return; // the meeting ended while the devices were opening
    this.encoder.postMessage({ start: { width, height, fps, videoBitrate, settle, sampleRate: this.audio.sampleRate, sound } }, [sound]);
    await Promise.race([started, this.done]); this.recording = true;
    if (this.blind) this.encoder.postMessage({ noPicture: true }); else await soon(this.openPicture());
    this.watchDevices();
    this.tap = new AudioWorkletNode(this.speech, 'tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
    this.tap.port.onmessage = e => this.onSound(e.data); this.sides.connect(this.tap);
  }

  // The two getDisplayMedia calls must not overlap: the app answers each with what needSource lined up last.
  capture(kind, constraints) {
    const run = async () => (await this.needSource(kind)) ? navigator.mediaDevices.getDisplayMedia(constraints) : null;
    return this.asking = (this.asking ?? Promise.resolve()).then(run, run);
  }

  async openPicture() {
    clearTimeout(this.retry);
    if (this.blind) return;
    try {
      // Chromium looks for a new picture a little later than asked, each time; asked twice as often it misses none. An unchanged window gives no picture,
      // and the encoder keeps to the rate.
      const stream = await this.capture('picture', { video: { frameRate: { max: this.fps * 2 } } });
      if (this.stopped || this.blind) return stream?.getTracks().forEach(t => t.stop());
      if (stream) {
        this.track?.stop(); this.track = stream.getVideoTracks()[0];
        const frames = new MediaStreamTrackProcessor({ track: this.track, maxBufferSize: 1 }).readable;
        this.failed = false;
        return void this.encoder.postMessage({ picture: frames, id: this.picture = (this.picture ?? 0) + 1 }, [frames]);
      }
    } catch (e) { if (this.failed) this.onWarning('picture', e.message); this.failed = true; } // once is the window that closed with the meeting
    if (!this.stopped) this.retry = setTimeout(() => this.openPicture(), 2000);
  }

  // Computer sound comes with a screen, not with the meeting window: sound taken with a window ends when that window closes.
  async openSound() {
    try {
      const stream = await this.capture('sound', { video: true, audio: true });
      if (this.stopped) return stream?.getTracks().forEach(t => t.stop());
      stream?.getVideoTracks()[0].stop();
      // a Mac that does not let its sound be recorded gives a track that has ended already
      if (stream?.getAudioTracks()[0]?.readyState !== 'live') throw new Error('no sound');
      this.connect('system', new MediaStream(stream.getAudioTracks()));
    } catch (e) { this.onWarning('system', e.message); }
  }

  connect(name, stream) {
    const input = this.inputs[name];
    this.release(input);
    const mix = this.audio.createMediaStreamSource(stream), side = this.speech.createMediaStreamSource(stream), mono = this.speech.createGain();
    mono.channelCount = 1; mono.channelCountMode = 'explicit';
    mix.connect(input.gain); side.connect(mono).connect(this.sides, 0, input.side);
    input.stream = stream; input.nodes = [mix, side, mono];
    stream.getAudioTracks()[0].onended = () => {
      if (this.stopped || input.stream !== stream) return;
      input.stream = null;
      if (name === 'mic') this.openMic(); else this.openSound();
    };
  }

  // Several people may sit at this microphone, unless it is on someone's head.
  headset() {
    const name = this.inputs.mic.stream?.getAudioTracks()[0]?.label ?? '';
    return /head(set|phone)|kulakl|earphone|hands-?free|airpods|buds|jabra|plantronics|poly |evolve|hyperx|arctis/i.test(name)
      && !/speak|conference|hoparl/i.test(name);
  }

  noPicture() { if (this.blind) return; this.blind = true; if (this.recording) { this.track?.stop(); this.encoder.postMessage({ noPicture: true }); } }

  release(input) { input.nodes.forEach(n => n.disconnect()); input.stream?.getTracks().forEach(t => t.stop()); input.nodes = []; input.stream = null; }

  async openMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      if (this.stopped || !this.inputs.mic.on) return stream.getTracks().forEach(t => t.stop());
      this.connect('mic', stream);
    } catch (e) { this.onWarning('mic', e.message); }
  }

  setMic(on) {
    const { mic } = this.inputs;
    mic.on = on;
    if (on) return void this.openMic();
    this.release(mic); // gives the device back, not just silence
  }

  // A headset plugged in mid-meeting becomes the new default device; the open tracks would stay on the old one.
  watchDevices() {
    const defaults = async () => {
      const all = await navigator.mediaDevices.enumerateDevices(), label = kind => all.find(d => d.kind === kind && d.deviceId === 'default')?.label ?? '';
      return { mic: label('audioinput'), system: label('audiooutput') };
    };
    let known = defaults();
    this.onDevices = async () => {
      const before = await known, now = await (known = defaults());
      if (this.stopped) return;
      if (now.mic !== before.mic && this.inputs.mic.on) this.openMic();
      if (now.system !== before.system && this.inputs.system.on) this.openSound();
    };
    navigator.mediaDevices.addEventListener('devicechange', this.onDevices);
  }

  // Loudness of each input, 0 to 1, for the meters.
  levels() {
    const out = {}, data = this.loudness ??= new Float32Array(1024);
    for (const [name, { meter }] of Object.entries(this.inputs)) {
      meter.getFloatTimeDomainData(data);
      const rms = Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length);
      out[name] = Math.max(0, Math.min(1, 1 + Math.log10(rms + 1e-6) / 3)); // -60 dB .. 0 dB
    }
    return out;
  }

  async stop() {
    if (this.stopped) return this.done;
    this.stopped = true;
    clearTimeout(this.retry); navigator.mediaDevices.removeEventListener('devicechange', this.onDevices);
    this.tap?.port.postMessage('flush');
    if (this.recording) this.encoder.postMessage({ stop: true });
    try { if (this.recording) return await this.done; } finally {
      this.track?.stop(); this.encoder?.terminate();
      for (const { stream } of Object.values(this.inputs)) stream?.getTracks().forEach(t => t.stop());
      await Promise.all([this.audio.close(), this.speech?.close()]);
    }
  }
}
