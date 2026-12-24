// The opening, once per start: a pen writes the N the way a hand does, the sound bars and the name follow, then the logo goes to its corner and the app
// comes in around it.
// Any key or click ends the drawing. The animations run on the browser's clock; nothing here draws a frame.
import { lockup } from '../shared/brand/logo.mjs';

const PEN = 'cubic-bezier(.5, .05, .3, 1)', SPRING = 'cubic-bezier(.3, 1.5, .5, 1)', GLIDE = 'cubic-bezier(.6, 0, .15, 1)';

export async function intro(corner) {
  const at = corner.getBoundingClientRect(), stage = document.createElement('div');
  stage.className = 'brand opening-logo';
  stage.innerHTML = lockup({ pens: true });
  document.body.append(stage);
  Object.assign(stage.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px` });
  const mark = stage.querySelector('.mark').getBoundingClientRect(),
    word = stage.querySelector('.word').getBoundingClientRect(),
    width = word.right - mark.left,
    k = Math.min(4.4, innerWidth * 0.5 / width);
  const middle = `translate(${innerWidth / 2 - at.left - (mark.left - at.left + width / 2) * k}px, ${innerHeight / 2 - at.top - (mark.top - at.top + mark.height / 2) * k}px) scale(${k})`;
  stage.style.transform = middle;

  const part = (name, frames, delay, duration, easing = PEN) => [...stage.querySelectorAll(name)].map((e, i) => e.animate(frames, { delay: delay + i * 90, duration, easing, fill: 'both' }));
  const write = [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }];
  const drawing = [
    ...part('.pen-one', write, 80, 480), ...part('.pen-leaf', write, 460, 680), ...part('.pen-two', write, 1020, 480),
    ...part('.sides rect', [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], 1320, 420, SPRING),
    ...part('.pen-name', [{ transform: 'translateX(-440px)' }, { transform: 'none' }], 1240, 820),
  ];
  const skip = () => drawing.forEach(a => a.finish());
  addEventListener('pointerdown', skip); addEventListener('keydown', skip);
  await Promise.all(drawing.map(a => a.finished)); removeEventListener('pointerdown', skip); removeEventListener('keydown', skip);

  const move = stage.animate([{ transform: middle }, { transform: 'none' }], { delay: 220, duration: 760, easing: GLIDE, fill: 'both' });
  await new Promise(done => setTimeout(done, 480)); arrive();
  await move.finished; corner.style.visibility = ''; stage.remove();
}

// Glass must not sit inside a fading parent, or it loses what it bends; so each piece comes in by itself.
function arrive() {
  document.documentElement.classList.remove('opening');
  const come = (name, from, delay, duration = 620, easing = 'cubic-bezier(.2, .8, .2, 1)') => document.querySelectorAll(name)
    .forEach(e => e.animate([from, {}], { delay, duration, easing, fill: 'backwards' }));
  come('#side', { opacity: 0, transform: 'translateX(-40px)' }, 0);
  come('#home > :is(h1, #hint, #action-text, #choice, #choice-note)', { opacity: 0, transform: 'translateY(16px)' }, 160);
  come('#home .orb', { transform: 'scale(0)' }, 220, 760, SPRING);
}
