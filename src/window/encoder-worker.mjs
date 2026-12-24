// Pictures and sound in, pieces of one MP4 out. A worker, so that nothing the window draws can hold up a frame.
// The file takes the shape of the first picture and keeps it: the source may be resized, closed or replaced without breaking the file.
// A frame is written when the source changes, at least once a second. Every piece can be played on its own, so a crash loses seconds, not the meeting.
import { EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output, StreamTarget } from '../../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs';
import { codec, shape } from '../shared/quality.mjs';

const KEY_MS = 4000, AAC = 1024;
let video, sound, output, videoSource, soundSource, options, zero, beat, addPacket;
let size = null, current = null, opening = null, settle = null; // the last picture; the encoder opens once its shape is known
let picture = 0, lastFrame = -1e9, due = 0, lastKey = -1e9, written = 0, dropped = 0, frames = 0;
let samples = 0, packets = 0, soundStart = 0, stopping = false, blind = false, told = -1e9;

const now = () => performance.now() - zero;
const fail = e => { if (!stopping) postMessage({ error: e.message }); };

function emit() {
  // never more than the chosen rate, also when the pictures come unevenly
  const t = now(), gap = 1000 / options.fps;
  if (stopping || blind || video?.state !== 'configured' || t < due - gap / 4) return;
  due = Math.max(due, t - gap) + gap;
  if (video.encodeQueueSize > 4 && t - told > 5000) { told = t; postMessage({ strain: true }); } // someone else keeps the graphics chip busy
  if (video.encodeQueueSize > 8) { dropped++; return; }
  const frame = new VideoFrame(current, { timestamp: frames ? Math.round(t * 1000) : 0 }), keyFrame = t - lastKey >= KEY_MS;
  lastFrame = t;
  if (keyFrame) lastKey = t;
  video.encode(frame, { keyFrame }); frame.close(); frames++;
}

// Pictures go to the encoder as they come, and it scales them. Drawing each one on a canvas first made it read them back from the graphics chip, and most
// were lost.
const PLANES = { I420: [[1, 1], [2, 1], [2, 1]], NV12: [[1, 1], [2, 2]] }; // how much smaller each plane is, and its bytes per point
const otherShape = f => Math.abs(f.displayWidth / f.displayHeight * size.height / size.width - 1) > 0.01;

// A window that changed its shape during the recording gets black bars, in the colours it came with.
async function withBars(frame) {
  const { width: fw, height: fh } = frame.visibleRect,
    wide = size.width / size.height,
    even = v => Math.ceil(v / 2) * 2,
    w = even(Math.max(fw, fh * wide)),
    h = even(Math.max(fh, fw / wide)),
    left = (w - fw >> 2) * 2,
    top = (h - fh >> 2) * 2;
  const { format, timestamp, colorSpace } = frame, planes = PLANES[format] ?? [[1, 4]]; let bytes = 0;
  // one spare row, so that a shifted plane does not reach into the next
  const layout = planes.map(([less, per]) => {
      const stride = w / less * per, offset = bytes;
      bytes += stride * (h / less + 1);
      return { offset, stride };
    }), data = new Uint8Array(bytes);
  const inside = layout.map(({ offset, stride }, i) => ({ offset: offset + top / planes[i][0] * stride + left / planes[i][0] * planes[i][1], stride }));
  if (PLANES[format]) data.fill(colorSpace.fullRange ? 0 : 16, 0, layout[1].offset).fill(128, layout[1].offset);
  // better stretched than lost
  try {
    await frame.copyTo(data, { layout: inside });
    const barred = new VideoFrame(data, { format, codedWidth: w, codedHeight: h, timestamp, colorSpace, layout });
    frame.close();
    return barred;
  } catch { return frame; }
}
const black = ({ width: w, height: h }) => new VideoFrame(new Uint8Array(w * h * 1.5).fill(16, 0, w * h).fill(128, w * h), {
  format: 'I420', codedWidth: w, codedHeight: h, timestamp: 0,
});

const openVideo = () => opening ??= (async () => {
  size = current ? shape(options, current.displayWidth, current.displayHeight) : { width: options.width, height: options.height };
  const encoder = new VideoEncoder({ error: fail, output: (packet, meta) => {
    written++;
    addPacket(videoSource, EncodedPacket.fromEncodedChunk(packet), meta);
  } });
  const picture = {
      ...size, codec: codec(size.width, size.height, options.fps), bitrate: options.videoBitrate, framerate: options.fps, latencyMode: 'realtime',
      avc: { format: 'avc' },
    },
    hardware = { ...picture, hardwareAcceleration: 'prefer-hardware' };
  encoder.configure((await VideoEncoder.isConfigSupported(hardware)).supported ? hardware : picture); current ??= black(size); video = encoder; emit();
})();

async function readPicture(stream, id) {
  const reader = stream.getReader(); picture = id;
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ done: true })); if (done) break;
    if (picture !== id || stopping) { value.close(); reader.cancel().catch(() => {}); return; }
    const next = size && otherShape(value) ? await withBars(value) : value; if (stopping) { next.close(); return; }
    const grew = current && next.displayWidth !== current.displayWidth, full = next.displayHeight >= options.height * 0.9;
    current?.close();
    current = next;
    if (video) { emit(); continue; }
    // the window may still be growing
    if (grew) clearTimeout(settle); if (grew || !settle) settle = setTimeout(() => openVideo().catch(fail), grew || full ? 300 : options.settle);
  }
  if (picture === id && !stopping) postMessage({ ended: id });
}

// The sound follows the clock: a gap (device change, stall) is filled with silence, so it never drifts from the picture.
function silence(count) {
  for (let left = count; left > 0;) {
    const n = Math.min(left, 48000),
      d = new AudioData({
        format: 'f32-planar', sampleRate: options.sampleRate, numberOfFrames: n, numberOfChannels: 2,
        timestamp: Math.round(samples / options.sampleRate * 1e6), data: new Float32Array(n * 2),
      });
    sound.encode(d);
    d.close();
    samples += n;
    left -= n;
  }
}

const behind = () => (now() - soundStart) / 1000 * options.sampleRate - samples; // samples missing until now

async function readSound(stream) {
  const reader = stream.getReader();
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ done: true })); if (done || stopping) { value?.close(); return; }
    const lag = behind() - value.numberOfFrames, half = options.sampleRate / 2;
    if (lag > half) silence(Math.round(lag));
    if (lag > -half) { sound.encode(value); samples += value.numberOfFrames; }
    value.close();
  }
}

async function start(o) {
  options = o; let size = 0;
  output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1 }),
    target: new StreamTarget(new WritableStream({ write({ data, position }) {
      if (position !== size) throw new Error('MP4 out of order');
      const piece = data.slice(); size += piece.length; postMessage({ chunk: piece }, [piece.buffer]);
    } })),
  });
  videoSource = new EncodedVideoPacketSource('avc'); soundSource = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(videoSource); output.addAudioTrack(soundSource); await output.start();
  let queue = Promise.resolve();
  addPacket = (source, packet, meta) => { queue = queue.then(() => source.add(packet, meta)).catch(fail); };
  output.settled = () => queue;
  sound = new AudioEncoder({ error: fail, output: (c, meta) => {
    const at = soundStart / 1000 + packets++ * AAC / o.sampleRate;
    addPacket(soundSource, EncodedPacket.fromEncodedChunk(c).clone({ timestamp: at, duration: AAC / o.sampleRate }), meta);
  } });
  sound.configure({ codec: 'mp4a.40.2', sampleRate: o.sampleRate, numberOfChannels: 2, bitrate: 128000 });
  zero = performance.now(); readSound(o.sound).catch(fail);
  beat = setInterval(() => {
    // the first frame waits for a picture, so that the video does not open black
    if (!video) { if (now() > 4000 && !current) openVideo().catch(fail); } else if (now() - lastFrame > 1000) emit();
    if (behind() > options.sampleRate * 2) silence(Math.round(behind())); }, 500);
}

// The disk is nearly full: the picture ends here, the sound goes on.
async function noPicture() {
  if (blind || stopping) return;
  await openVideo();
  blind = true;
  await video.flush();
  await output.settled();
  videoSource.close();
  postMessage({ blind: now() / 1000 });
}

async function stop() {
  // one last frame, so the picture lasts as long as the sound
  if (stopping) return; clearInterval(beat); clearTimeout(settle); await openVideo(); due = 0; emit(); stopping = true;
  await Promise.all([video, sound].map(e => (e?.state === 'configured' ? e.flush() : null)));
  current?.close(); await output.settled(); await output.finalize();
  postMessage({ done: { frames, written, dropped, seconds: now() / 1000 } });
}

onmessage = ({ data }) => {
  if (data.start) start(data.start).then(() => postMessage({ started: true }), fail);
  else if (data.picture) readPicture(data.picture, data.id).catch(fail);
  else if (data.noPicture) noPicture().catch(fail);
  else if (data.stop) stop().catch(e => postMessage({ error: e.message }));
};
