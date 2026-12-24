// The chat of a Zoom meeting. Zoom keeps it encrypted, so it is read while it is on the screen, the way a screen reader does; a chat saved by Zoom itself
// is taken as well.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { POWERSHELL } from '../detect/watcher.mjs';

const TIME = /(?<!\d)(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*(AM|PM|ÖÖ|ÖS|a\.m\.|p\.m\.))?(?![\d:])/iu;
const ALL = String.raw`everyone|herkes(?:e)?|me|you|ben|siz(?:e)?|sana|bana|[^,:\n]{2,60}`,
  TO = new RegExp(String.raw`^(?:from |kimden:? )?(.{1,60}?)\s+(?:to|kime:?|→|->|>|⟶)\s+(?:${ALL})(?:\s*\((?:direct message|privately|özel|doğrudan)[^)]*\))?$`, 'iu');
const EVERYONE = /^(?:from |kimden:? )?(.{1,60}?)[,\s]+(?:to everyone|herkese|everyone)$/iu;
const NOISE = /^(reply|yanıtla|react|tepki.*|more|daha fazla.*|edited|düzenlendi|new|yeni|unread|okunmamış|\d+ (?:reply|replies|yanıt)|today|bugün|yesterday|dün|delivered|seen|görüldü)$/iu;
const tidy = s => s.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim(), bare = s => tidy(s).replace(/^[\s,.:;·-]+|[\s,:;·-]+$/g, '');

const LABELS = /(?:\s*(?:reply|yanıtla|react|tepki ver|more|daha fazla))+$/iu;
const senderOf = s => {
  if (/\p{L}.*\d[:.]\d\d\D*\p{L}{3}/u.test(s)) return null;
  const t = bare(s.replace(TIME, ' ')).replace(LABELS, ''), m = t.match(TO) ?? t.match(EVERYONE);
  return m ? bare(m[1]) : null;
};
function clockOf(s) {
  const m = s.match(TIME);
  if (!m) return null;
  let h = +m[1];
  const half = m[4]?.toLowerCase();
  if (/p|ös/.test(half ?? '') && h < 12) h += 12;
  if (/^a|öö/.test(half ?? '') && h === 12) h = 0;
  return h < 24 && +m[2] < 60 ? h * 3600 + +m[2] * 60 + +(m[3] ?? 0) : null;
}

// One message as Zoom shows it: { name, texts } -> { who, text, clock }. Zoom does not document the form and changes it, so several are understood; null
// when it is not a message.
export function readItem({ name = '', texts = [] }) {
  const parts = texts.map(tidy).filter(s => s && !NOISE.test(s) && !/^[•·|,.:;–-]+$/.test(s)), whole = tidy(name);
  let who = null, clock = clockOf(whole);
  const rest = [];
  if (parts.length > 1) {
    for (const p of parts) {
      const onlyTime = !bare(p.replace(TIME, ''));
      if (onlyTime) { clock ??= clockOf(p); continue; }
      const s = !who && p.length < 140 ? senderOf(p) : null;
      if (s) { who = s; clock ??= clockOf(p); continue; }
      rest.push(p);
    }
    if (!who && rest.length > 1 && rest[0].length <= 60) who = rest.shift(); // name and message as two texts of their own
    if (rest[0] && /^(to|kime:?)$/i.test(rest[0])) rest.splice(0, 2);
    else if (rest.length > 1 && /^(to )?(everyone|herkes|herkese)$/i.test(rest[0])) rest.shift();
    if (who && rest.length) return { who, text: rest.join(' '), clock };
    // The writer stands in the name only, glued to the words: "Ali Veli to Everyone 10:32ReplyHello".
    const at = rest.length ? whole.indexOf(rest[0]) : -1;
    if (at > 0) { who = senderOf(whole.slice(0, at).replace(TIME, ' ')); if (who) return { who, text: rest.join(' '), clock }; }
  }
  // Everything in one sentence: "Ali Veli to Everyone, 10:32 AM, hello" or "10:32 From Ali Veli to Everyone: hello".
  const line = parts.length === 1 && parts[0].length > whole.length ? parts[0] : whole;
  if (!line) return null;
  for (const m of line.matchAll(/[,:]\s/g)) {
    const s = senderOf(line.slice(0, m.index));
    if (!s) continue;
    let text = tidy(line.slice(m.index + 1));
    const t = text.match(TIME);
    if (t && text.indexOf(t[0]) < 2) text = tidy(text.slice(t[0].length + text.indexOf(t[0])).replace(/^[\s,:]+/, ''));
    else if (t && text.endsWith(t[0])) text = bare(text.slice(0, -t[0].length));
    return text ? { who: s, text, clock: clockOf(line.slice(0, m.index)) ?? (t ? clockOf(t[0]) : null) } : null;
  }
  const mid = line.match(TIME);
  if (mid?.index > 2) {
    const s = senderOf(line.slice(0, mid.index)), text = bare(line.slice(mid.index + mid[0].length));
    if (s && text) return { who: s, text, clock: clockOf(mid[0]) };
  }
  const m = line.match(/^([^,:]{2,60}),\s*(.+)$/);
  if (m && clock !== null) { const text = bare(m[2].replace(TIME, '')); return text ? { who: bare(m[1]), text, clock } : null; }
  return null;
}

// "10:05:33 From Ali Veli to Everyone:" with the message below it, or on the same line in older versions. A date may stand in front.
export function readSaved(file, day) {
  const out = [];
  for (const raw of file.replace(/^\ufeff/, '').split(/\r?\n/)) {
    const m = raw.match(/^(?:(\d{4}-\d\d-\d\d)\s+)?(\d\d:\d\d:\d\d)\s+(?:From\s+|Kimden:?\s+)?(.+?)(?:\s+(?:to|kime:?)\s+.+?)?\s*:(?:\s+(.*))?$/iu);
    if (m) out.push({ at: new Date(`${m[1] ?? day}T${m[2]}`).toISOString(), who: bare(m[3]), text: tidy(m[4] ?? '') });
    else if (out.length && raw.trim()) out.at(-1).text = tidy(`${out.at(-1).text} ${raw}`);
  }
  return out.map(x => ({ ...x, text: x.text.replace(/^Replying to "[^"]*"\s*/i, '') })).filter(x => x.text);
}

const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function savedChats(folder, from, to) {
  const out = []; let dirs;
  try { dirs = fs.readdirSync(folder, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { return out; }
  for (const d of dirs) try {
    for (const f of fs.readdirSync(path.join(folder, d.name))) {
      const file = path.join(folder, d.name, f);
      if (!/\.txt$/i.test(f)) continue;
      const t = fs.statSync(file).mtimeMs;
      if (t < from || t > to + 60000) continue;
      out.push(...readSaved(fs.readFileSync(file, 'utf8'), dayOf(new Date(from))));
    }
  } catch { /* not readable */ }
  return out.filter(m => Date.parse(m.at) >= from - 60000 && Date.parse(m.at) <= to + 60000);
}

const alike = (a, b) => {
  const x = new Set(a.toLocaleLowerCase('tr').split(/\s+/)), y = b.toLocaleLowerCase('tr').split(/\s+/);
  return y.filter(w => x.has(w)).length * 2 >= Math.min(x.size, y.length);
};

// Collects during the recording. The same message may be read again after the panel was closed and opened: it counts once. seenAt: when it was first read,
// for a message without a time.
export function collector(from) {
  const list = new Map(), rows = new Map();
  return {
    add(item, seenAt = Date.now()) {
      // Zoom shows minutes only
      const m = readItem(item);
      if (!m) return;
      let at = seenAt;
      if (m.clock !== null) {
        const d = new Date(seenAt);
        d.setHours(0, 0, 0, 0);
        at = +d + m.clock * 1000;
        if (at > seenAt + 120000) at -= 864e5;
        if (seenAt - at < 80000 && at <= seenAt) at = seenAt;
      }
      if (at < from - 60000) return; // written before the recording
      const key = `${m.who}\n${m.text}\n${m.clock ?? ''}`;
      if (list.has(key)) { rows.set(item.id, key); return; }
      // The same row with other words: corrected by its writer, unless the list only used the row again for another message while scrolling.
      const old = list.get(rows.get(item.id)), edited = old && old.who === m.who && old.clock === m.clock && alike(old.text, m.text);
      if (edited) list.delete(rows.get(item.id));
      list.set(key, { at: edited ? old.at : new Date(at).toISOString(), who: m.who, text: m.text, clock: m.clock });
      if (item.id) rows.set(item.id, key);
    },
    all: () => [...list.values()].map(({ at, who, text }) => ({ at, who, text })).sort((a, b) => a.at.localeCompare(b.at)),
  };
}

// me: what the app calls the user; Zoom says "You".
export function watchZoomChat({ me = 'Ben', note = () => {}, documents = null } = {}) {
  const from = Date.now(), found = collector(from); let items = 0, child = null, stopped = false, tries = 0;
  const start = () => {
    child = spawn(POWERSHELL, [
      '-NoProfile', '-NonInteractive', '-File', path.join(import.meta.dirname, 'zoom-chat.ps1'), '-ParentPid', String(process.pid),
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    readline.createInterface({ input: child.stdout }).on('line', l => { try { found.add(JSON.parse(l)); items++; } catch { /* half a line */ } });
    child.stderr.on('data', d => { said = (said + d).slice(-500); }); child.on('error', () => {}); // a chat that cannot be read must not disturb the recording
    child.on('exit', code => {
      if (stopped) return;
      note(`zoom chat ended ${code} ${said.trim().split('\n')[0]}`);
      if (++tries < 3) setTimeout(() => { if (!stopped) start(); }, 5000);
    });
  };
  start();
  return { async stop() {
    if (!stopped) { stopped = true; child?.kill(); }
    const read = found.all(), saved = documents ? savedChats(path.join(documents, 'Zoom'), from, Date.now()) : [];
    note(`zoom chat: ${items} read, ${read.length} messages, ${saved.length} saved by Zoom`);
    return (saved.length >= read.length ? saved : read).map(m => (/^(siz|sen|ben|you|me)$/i.test(m.who) ? { ...m, who: me } : m));
  } };
}
