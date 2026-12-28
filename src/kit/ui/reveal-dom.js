/**
 * A change of look that opens as a circle from the control that asked for it, for a page with no React: `k-reveal`
 * in parts.css draws it from the three lengths set here. The caller starts none with motion off.
 * @param {Element} control
 * @param {() => void} change
 */
export function openFrom(control, change) {
  const { left, top, width, height } = control.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  for (const [name, value] of Object.entries({ "from-x": x, "from-y": y, reach })) document.documentElement.style.setProperty(`--k-${name}`, `${value}px`);
  const circle = document.startViewTransition(change);
  // Until it ends the page is a picture that takes no press, so a press ends it. A mouse's click would still go to
  // the picture, where its button went down: the capture gives it to what stands there.
  const skip = (/** @type {PointerEvent} */ e) => {
    circle.skipTransition();
    document.elementFromPoint(e.clientX, e.clientY)?.setPointerCapture(e.pointerId);
  };
  document.addEventListener("pointerdown", skip, true);
  void circle.finished.finally(() => document.removeEventListener("pointerdown", skip, true));
  // A press or the next choice cuts this circle short, and `ready` refuses; the look has changed all the same.
  circle.ready.catch(() => undefined);
}
