// Pure decisions about meetings: when one starts and ends, which window belongs to it, what to call it.

export const APPS = { zoom: 'Zoom', teams: 'Teams' };

// First part of the title of the main Teams window, by section, in Turkish and English.
const TEAMS_SECTIONS = /^(\(\d+\)\s*)?(chat|sohbet|calendar|takvim|activity|etkinlik|teams|ekipler|teams and channels|ekipler ve kanallar|calls|aramalar|files|dosyalar|onedrive|apps|uygulamalar|copilot|settings|ayarlar|microsoft teams)\s*(\||$)/i;

// The window an app always has, with or without a meeting: chats, calendar, home.
const isMain = w => (w.app === 'zoom' ? /^ZPPTMain/.test(w.cls ?? '') || /^zoom( workplace)?$/i.test(w.title.trim()) : TEAMS_SECTIONS.test(w.title.trim()));

// The minimized or compact form of a meeting still counts as open; toasts and tooltips do not.
export const meetingOpen = (windows, app) => windows.some(w => w.app === app && !isMain(w) && (w.min || (w.w >= 150 && w.h >= 100)));

export function windowScore(w) {
  if (isMain(w)) return -5;
  let s = 1;
  if (w.min) s -= 4;
  if (w.w < 400 || w.h < 250) s -= 2;
  if (/meeting|toplantı|webinar/i.test(w.title)) s += 3;
  return s;
}

// On equal score the larger window wins: a popped-out chat or a floating panel is smaller than the meeting.
export function bestWindow(windows, app) {
  let best = null;
  for (const w of windows)
    if (w.app === app && (!best || windowScore(w) > windowScore(best) || (windowScore(w) === windowScore(best) && w.w * w.h > best.w * best.h))) best = w;
  return best;
}

export class MeetingTracker {
  // The microphone alone may pause while the meeting goes on (headset change); with the meeting window gone too, it is over.
  // While that window is open, a missing microphone gets a minute: a Bluetooth headset may need that long to come back.
  constructor({ graceMs = 10000, openMs = 60000, closedMs = 3000 } = {}) { Object.assign(this, { graceMs, openMs, closedMs, live: new Map() }); }

  // A meeting the user records by hand although the app does not use the microphone (joined without sound): its window decides.
  adopt(app, now) { if (!this.isLive(app)) this.live.set(app, { mic: now, window: now, hadWindow: true, over: false, silent: true }); }

  // active: apps using the microphone. open: apps with a meeting window. Returns [{ type: 'start' | 'end', app }].
  update(active, open, now) {
    const events = [];
    for (const app of active) if (!this.live.has(app)) {
      this.live.set(app, { mic: now, window: now, hadWindow: false, over: false });
      events.push({ type: 'start', app });
    }
    for (const [app, m] of this.live) {
      const mic = active.includes(app), window = open.includes(app);
      if (m.over) { // left the meeting, but the app still holds the microphone
        if (!mic) this.live.delete(app);
        else if (window) { Object.assign(m, { mic: now, window: now, over: false }); events.push({ type: 'start', app }); }
        continue;
      }
      if (mic) { m.mic = now; m.silent = false; } else if (m.silent && window) m.mic = now;
      if (window) { m.window = now; m.hadWindow = true; }
      const closed = m.hadWindow && now - m.window >= this.closedMs;
      if (closed && mic) { m.over = true; events.push({ type: 'end', app }); }
      else if (!mic && (closed || now - m.mic >= (window ? this.openMs : this.graceMs))) { this.live.delete(app); events.push({ type: 'end', app }); }
    }
    return events;
  }

  isLive(app) { return this.live.has(app) && !this.live.get(app).over; }
}

// Titles that say what the window does, not what the meeting is about.
const GENERIC = /^(toplantıya katıl(ma|ın)?|join( a| the)? meeting|joining.*|katılınıyor.*|meeting|toplantı|meeting now|şimdi toplantı.*|zoom.*|microsoft teams.*|arama|call|.*(kompakt görünüm|compact view).*)$/i;

export function meetingName(app, windows, fallback) {
  if (app === 'teams') {
    const w = bestWindow(windows, app);
    const name = w && windowScore(w) > -4 ? w.title.split('|').map(x => x.trim()).filter(x => x && !GENERIC.test(x))[0] : '';
    if (name) return name;
  }
  return fallback;
}

// The calendar entry of a meeting joined now: right app, on now or about to be, closest start first.
export function calendarName(app, entries, now) {
  const link = { zoom: /zoom\.us|zoom/i, teams: /teams/i }[app], early = 15 * 60000;
  const fits = entries.filter(e => link.test(e.location ?? '') && Date.parse(e.start) - early <= now && now <= Date.parse(e.end));
  fits.sort((a, b) => Math.abs(Date.parse(a.start) - now) - Math.abs(Date.parse(b.start) - now));
  return fits[0]?.subject.replace(/^((fw|fwd|re|ynt|ilt):\s*)+/i, '').trim() || null;
}
