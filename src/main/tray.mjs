// The icon next to the clock and the menu above it.
import { Menu, Notification, Tray, screen } from 'electron';
import path from 'node:path';
import { MAC } from '../meeting/watcher.mjs';
import { NAME } from '../shared/brand/logo.mjs';

const WIDTH = 300, GAP = 12;

// page(file, options): makes a window. look(): { phase, app } for the icon. state(): all the menu shows. act: what can be chosen, by name.
// onShown(on): the menu wants the microphone's level. onBalloon(): the last message was clicked.
export function makeTray({ page, brand, t, look, state, act, onShown, onBalloon }) {
  const image = name => path.join(brand, `${name}.png`);
  const icon = new Tray(image('tray')).on('click', act.open).on('right-click', open).on('balloon-click', onBalloon);
  let drawn = null, menu = null, hidden = 0, end = null, fallback = null, told = null;

  const visible = () => Boolean(menu?.isVisible());
  const show = (open = true) => menu?.webContents.send('menu', { open, ...state() });

  // The window is made for the first right-click and thrown away a minute after the last one, so that it costs nothing in between.
  function open() {
    if (visible() || Date.now() - hidden < 250) return hide(); // the click that closed it, or a second click on the icon
    clearTimeout(end);
    clearTimeout(fallback);
    fallback = setTimeout(() => { if (!visible()) { menu?.destroy(); icon.popUpContextMenu(plain()); } }, 1500);
    if (menu) return show();
    menu = page('tray.html', { width: WIDTH, height: 320, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, title: NAME });
    menu.setAlwaysOnTop(true, 'pop-up-menu');
    menu.setContentProtection(true); // never part of a recording of the whole screen
    menu.on('blur', hide);
    menu.on('closed', () => { menu = null; });
    menu.webContents.once('did-finish-load', () => show());
  }
  function hide() {
    if (!visible()) return;
    hidden = Date.now();
    show(false);
    onShown(false);
    setTimeout(() => menu?.hide(), 100); // it fades first
    clearTimeout(end);
    end = setTimeout(() => menu?.destroy(), 60000);
  }

  // Windows' own menu, for the case that ours does not open.
  const plain = () => Menu.buildFromTemplate([
    { label: t().openApp, click: act.open },
    ['recording', 'saving'].includes(look().phase) ? { label: t().stop, click: act.stop } : { label: t().recordNow, click: act.record },
    { type: 'separator' },
    { label: t().quit, click: act.quit },
  ]);

  return {
    visible, hide,
    window: () => menu,
    update: () => { if (visible()) show(); },
    level: v => { if (visible()) menu.webContents.send('level', v); },
    tell(content, { title = NAME, icon: iconType = 'info' } = {}) {
      if (!MAC) return icon.displayBalloon({ title, content, iconType });
      told = new Notification({ title, body: content }).on('click', onBalloon); // kept: one that is cleared away hears no click
      told.show();
    },
    draw() {
      const { phase, app } = look(), key = [phase, app, t().quit].join();
      if (key === drawn) return;
      drawn = key;
      const recording = phase === 'recording' || phase === 'saving';
      icon.setImage(image(recording ? 'tray-rec' : phase === 'live' ? 'tray-live' : 'tray'));
      icon.setToolTip(`${NAME}: ${recording ? t().recording : phase === 'live' ? `${app} ${t().live}` : t().waiting}`);
    },
    // The page has measured itself: stand above the icon, at the edge where the taskbar is.
    place(tall) {
      const at = icon.getBounds(), point = at.width ? { x: at.x + at.width / 2, y: at.y + at.height / 2 } : screen.getCursorScreenPoint();
      const { bounds, workArea: a } = screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) });
      const height = Math.min(a.height - 2 * GAP, Math.ceil(tall)), x = Math.min(a.x + a.width - WIDTH - GAP, Math.max(a.x + GAP, point.x - WIDTH / 2));
      menu.setBounds({ x: Math.round(x), y: a.y > bounds.y ? a.y + GAP : a.y + a.height - height - GAP, width: WIDTH, height });
      if (visible()) return;
      clearTimeout(fallback);
      menu.show();
      onShown(true);
    },
  };
}
