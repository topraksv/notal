// Reads meeting chats from the local cache of the new Teams client (Windows).
// Read-only. Opens the IndexedDB folder only, never cookies, Local Storage or tokens.
import path from 'node:path';
import { load, decode } from './indexeddb.mjs';

const CACHE = 'Packages/MSTeams_8wekyb3d8bbwe/LocalCache/Microsoft/MSTeams/EBWebView/WV2Profile_tfw/IndexedDB/https_teams.microsoft.com_0.indexeddb.leveldb';
export const defaultCacheDir = () => path.join(process.env.LOCALAPPDATA ?? '', CACHE);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescape = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

export function htmlToText(html) {
  return unescape(String(html ?? '')
    .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, url, label) => {
      const text = label.replace(/<[^>]+>/g, '').trim();
      return !text || text === url ? url : `${text} (${url})`;
    })
    .replace(/<img\b[^>]*?alt="([^"]*)"[^>]*>/gi, '$1')
    .replace(/<img\b[^>]*>/gi, '[görsel]')
    .replace(/<br\s*\/?>|<\/(p|div|li|blockquote|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Teams keeps one database per UI language, so the same message can appear twice. Newest version wins.
function newest(map, key, item, version) {
  const old = map.get(key);
  if (!old || version > old.version) map.set(key, { item, version });
}

const attendees = xml => [...xml.matchAll(/<part\b[^>]*>([\s\S]*?)<\/part>/g)].map(([, p]) => ({
  name: unescape(p.match(/<displayName>([^<]*)</)?.[1] ?? ''),
  seconds: Math.round(+(p.match(/<duration>([\d.]+)</)?.[1] ?? 0)),
})).filter(p => p.name);

export function readMeetings(dir = defaultCacheDir()) {
  const { dbs, stores, records, stats } = load(dir);
  const titles = new Map(), messages = new Map();
  let undecoded = 0;
  for (const r of records) {
    const db = dbs.get(r.db) ?? '', store = stores.get(`${r.db}/${r.os}`) ?? '';
    const chats = db.startsWith('Teams:replychain-manager:') && /^replychains(-\d+)?$/.test(store);
    const convs = db.startsWith('Teams:conversation-manager:') && store === 'conversations';
    if (!chats && !convs) continue;
    let o; try { o = decode(r.v); } catch { undecoded++; continue; }
    if (convs) {
      if (String(o.id).startsWith('19:meeting_')) newest(titles, o.id, o.threadProperties?.topic || o.chatTitle?.shortTitle || '', +o.version || 0);
    } else if (String(o.conversationId).startsWith('19:meeting_')) {
      for (const m of Object.values(o.messageMap ?? {})) newest(messages, `${o.conversationId}|${m.id}`, m, +m.version || 0);
    }
  }
  const meetings = new Map();
  for (const [key, { item: m }] of messages) {
    const id = key.slice(0, key.lastIndexOf('|'));
    if (!meetings.has(id)) meetings.set(id, { id, title: titles.get(id)?.item || 'Adsız toplantı', messages: [], calls: [] });
    const meeting = meetings.get(id), at = new Date(m.originalArrivalTime);
    if (/^(RichText\/Html|Text)$/.test(m.messageType)) {
      const text = htmlToText(m.content);
      const files = (Array.isArray(m.properties?.files) ? m.properties.files : []).map(f => f.fileName ?? f.title).filter(Boolean);
      if (!text && !files.length) continue; // deleted messages keep an empty body
      meeting.messages.push({ at, sender: m.imDisplayName || m.fromDisplayNameInToken || 'Bilinmeyen', text, files, edited: Boolean(m.properties?.edittime), mine: Boolean(m.isSentByCurrentUser) });
    } else if (m.messageType === 'Event/Call') {
      const ended = /<ended\s*\/?>/.test(m.content);
      meeting.calls.push({ at, type: ended ? 'ended' : 'started', attendees: ended ? attendees(m.content) : [] });
    }
  }
  const list = [...meetings.values()];
  for (const m of list) {
    m.messages.sort((a, b) => a.at - b.at); m.calls.sort((a, b) => a.at - b.at);
    m.lastActivity = new Date(Math.max(...m.messages.map(x => +x.at), ...m.calls.map(x => +x.at), 0));
  }
  return { meetings: list.sort((a, b) => b.lastActivity - a.lastActivity), stats: { ...stats, undecoded } };
}

// from/to let the recorder keep only what was written while it was running.
export function toMarkdown(meeting, { from, to } = {}) {
  const day = d => d.toLocaleDateString('tr-TR'), time = d => d.toLocaleTimeString('tr-TR');
  const out = [`# ${meeting.title}: chat`]; let last = '';
  for (const m of meeting.messages) {
    if ((from && m.at < from) || (to && m.at > to)) continue;
    if (day(m.at) !== last) out.push('', `## ${last = day(m.at)}`, '');
    const files = m.files.length ? ` [dosya: ${m.files.join(', ')}]` : '';
    out.push(`- **${time(m.at)} ${m.sender}:** ${m.text.replace(/\n/g, '\n  ')}${files}${m.edited ? ' (düzenlendi)' : ''}`);
  }
  return out.join('\n') + '\n';
}

// Everyone else known to have been in the meeting while it was recorded.
export function participants(meeting, { from, to }) {
  const own = new Set(meeting.messages.filter(m => m.mine).map(m => m.sender));
  const called = meeting.calls.filter(c => c.type === 'ended' && c.at >= from).slice(0, 1).flatMap(c => c.attendees.map(a => a.name));
  return [...new Set([...called, ...meeting.messages.filter(m => m.at >= from && m.at <= to).map(m => m.sender)].filter(n => n && n !== 'Bilinmeyen' && !own.has(n)))];
}

// The meeting that was on during a recording: its call overlaps the recording, or it has the name seen on the window and was active then.
export function findCall(meetings, { from, to, name }) {
  const near = 5 * 60000; let best = null;
  for (const m of meetings) {
    let began = null;
    for (const c of [...m.calls, null]) {
      if (c?.type === 'started' && !began) { began = c.at; continue; }
      const start = began ?? c?.at, end = c?.type === 'ended' ? c.at : null; began = null;
      if (start && start <= to && (end ?? to) >= from && (end || to - start < 12 * 3600000) && (!best || start > best.start)) best = { meeting: m, start };
    }
  }
  return best?.meeting ?? meetings.find(m => name && m.title === name && m.lastActivity >= from - near && m.lastActivity <= +to + near) ?? null;
}
