/**
 * The living ground for a page with no React: the extension's side panel and an Electron window. `ground-state.ts`
 * answers the same question from theme.ts; here the page's own `tokens.css` does, so the palette and the scheme are
 * the ones the page is wearing and nothing is told twice.
 */
import { mountGround } from "./ground-gl.js";

/**
 * Whether the page is drawn dark: `data-scheme` settles it, and without one the system does.
 * @param {MediaQueryList} system
 */
const isDark = (system) => {
  const scheme = getComputedStyle(document.documentElement).colorScheme;
  return scheme === "dark" || (scheme !== "light" && system.matches);
};

/**
 * The palette's folds in one scheme. A custom property keeps its `light-dark()` as text; a colour in a probe of that
 * scheme is what resolves it.
 * @param {HTMLElement} probe
 * @param {"light" | "dark"} scheme
 */
function folds(probe, scheme) {
  probe.style.colorScheme = scheme;
  const fold = (/** @type {number} */ i) => {
    probe.style.color = `var(--ground-${i})`;
    const [r = 0, g = 0, b = 0] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? []).map(Number);
    return /** @type {const} */ ([r, g, b]);
  };
  return /** @type {const} */ ([fold(0), fold(1), fold(2), fold(3)]);
}

/**
 * Draws the ground on `canvas` and follows the system's scheme and motion settings by itself. Call `update` after the
 * page's palette, scheme or ground switch changes.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} on The person's ground switch: off holds one still picture.
 * @param {() => Partial<import("./ground-gl.js").GroundLook>} [mood] What the page's own state asks for instead, read at every `update`.
 */
export function groundOnPage(canvas, on, mood) {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let switched = on;
  const look = () => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.hidden = true;
    const still = !switched || reduced.matches;
    const calm = getComputedStyle(document.documentElement).getPropertyValue(still ? "--ground-calm-still" : "--ground-calm-live");
    const drawn = { dark: isDark(system), day: folds(probe, "light"), night: folds(probe, "dark"), calm: Number(calm), warm: 0, on: switched, ...mood?.() };
    probe.remove();
    return drawn;
  };
  const host = mountGround(canvas, look());
  const follow = () => host.set(look());
  system.addEventListener("change", follow);
  reduced.addEventListener("change", follow);
  return {
    press: host.press,
    hold: host.hold,
    /** @param {boolean} next */
    update(next) {
      switched = next;
      follow();
    },
  };
}
