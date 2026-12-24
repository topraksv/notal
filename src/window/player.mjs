// The video with its own controls: glass that floats over the picture, in a frame with exactly the shape of the recording.
import { short } from '../shared/words.mjs';
import { $, put } from './dom.mjs';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

// label(button, text): names a button by what it does now
export function player(label) {
  const box = $('player'), video = $('video'), seek = $('seek'), glow = $('glow').getContext('2d');
  let idle = 0;
  const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause());
  const wake = () => { box.classList.add('awake'); clearTimeout(idle); idle = setTimeout(() => box.classList.remove('awake'), 2200); };
  const shine = () => { if (video.readyState > 1) glow.drawImage(video, 0, 0, 32, 18); };
  const show = () => {
    const d = Number.isFinite(video.duration) ? video.duration : 0;
    if (document.activeElement !== seek || !seek.matches(':active')) seek.value = d ? video.currentTime / d * 1000 : 0;
    seek.style.setProperty('--p', `${seek.value / 10}%`);
    put($('v-now'), short(Math.floor(video.currentTime)));
  };
  const follow = () => { if (video.paused || video.ended) return; show(); requestAnimationFrame(follow); };
  // the first picture is on the screen a little after its data
  video.onloadedmetadata = () => {
    box.classList.toggle('sound', !video.videoWidth);
    box.parentElement.style.setProperty('--ratio', video.videoWidth / video.videoHeight || 7);
    $('v-all').textContent = short(Math.floor(video.duration));
    show();
    video.requestVideoFrameCallback(shine);
  };
  video.onseeked = () => { shine(); show(); };
  video.addEventListener('timeupdate', shine);
  video.onplay = () => { box.classList.add('playing'); label($('v-play'), 'pause'); wake(); follow(); };
  video.onpause = video.onended = () => { box.classList.remove('playing'); label($('v-play'), 'watch'); show(); };
  video.onclick = $('v-play').onclick = $('v-big').onclick = toggle;
  video.ondblclick = () => $('v-full').click();
  video.onvolumechange = () => { box.classList.toggle('muted', video.muted); label($('v-mute'), video.muted ? 'unmute' : 'mute'); };
  $('v-mute').onclick = () => { video.muted = !video.muted; };
  $('v-speed').onclick = e => {
    video.playbackRate = video.defaultPlaybackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
    e.currentTarget.textContent = `${String(video.playbackRate).replace('.', document.documentElement.lang === 'en' ? '.' : ',')}×`;
  };
  $('v-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen());
  document.addEventListener('fullscreenchange', () => box.classList.toggle('full', Boolean(document.fullscreenElement)));
  seek.oninput = () => { video.currentTime = seek.value / 1000 * (video.duration || 0); show(); };
  box.onpointermove = wake; box.onpointerleave = () => box.classList.remove('awake');
  box.onkeydown = e => {
    if (e.target.closest('button') && e.key === ' ') return;
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (step) video.currentTime = Math.max(0, video.currentTime + step);
    else if (e.key === ' ' || e.key === 'k') toggle(); else if (e.key === 'f') $('v-full').click(); else return;
    e.preventDefault(); wake();
  };
}
