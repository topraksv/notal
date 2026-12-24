// Picture sizes. No Node or browser parts, so the page, the encoder and the main process share it.
export const QUALITIES = {
  480: { name: '480p', width: 854, height: 480, bitrate: 1_200_000 },
  720: { name: 'HD', width: 1280, height: 720, bitrate: 3_000_000 },
  1080: { name: 'Full HD', width: 1920, height: 1080, bitrate: 6_000_000 },
  1440: { name: '2K', width: 2560, height: 1440, bitrate: 11_000_000 },
};
export const FPS = [30, 60], KEEP = [30, 90, 0]; // frames a second; days a video is kept once its transcript exists, 0 = always
const even = v => Math.round(v / 2) * 2;

// The largest picture for this choice. Never larger than the screen: enlarging adds no detail. The bitrate of the choice stays, so 2K on a Full HD screen
// is compressed less.
export function box(quality, display) {
  const { width, height } = QUALITIES[quality], k = display ? Math.min(1, Math.max(display.width / width, display.height / height)) : 1;
  return { width: even(width * k), height: even(height * k) };
}

// The picture takes the shape of what is recorded, so the video has no black bars. Shapes no meeting window has (a small join box, a tall strip) give 16:9.
export function shape({ width, height }, w, h) {
  const ratio = w / h, wide = width / height;
  if (!(ratio >= 1.3 && ratio <= 2.4)) return { width, height };
  return ratio > wide ? { width, height: even(width / ratio) } : { width: even(height * ratio), height };
}

// H.264 level 4.2 holds 1080p60; larger pictures need 5.1.
export function codec(width, height, fps) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return blocks <= 8704 && blocks * fps <= 522240 ? 'avc1.64002a' : 'avc1.640033';
}

// The bitrate is set for 30 fps; screen content needs little extra for more frames.
export const videoBitrate = ({ quality, fps }) => Math.round(QUALITIES[quality].bitrate * (fps / 30) ** 0.5);
export const perHour = settings => (videoBitrate(settings) + 128_000) * 3600 / 8 / 1e9; // GB, sound included
