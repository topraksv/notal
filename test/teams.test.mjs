// Builds a tiny fake Teams cache on disk, so no real chat data is needed.
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import v8 from 'node:v8';
import { unsnappy } from '../src/chat/indexeddb.mjs';
import { findCall, htmlToText, participants, readMeetings, toMarkdown } from '../src/chat/teams.mjs';

const varint = n => { const b = []; while (n > 127) { b.push((n & 127) | 128); n = Math.floor(n / 128); } return Buffer.from([...b, n]); };
const be = s => { const b = Buffer.from(s, 'utf16le'); b.swap16(); return b; };
const key = (db, os, ix, ...rest) => Buffer.concat([Buffer.from([0, db, os, ix]), ...rest]);
const str = s => Buffer.concat([varint(s.length), be(s)]);
const value = (o, wire = 16) => { const b = v8.serialize(o); b[1] = wire; return Buffer.concat([varint(1), Buffer.from('ff15fe00000000000000000000', 'hex'), b]); };
function writeLog(file, pairs) {
  const head = Buffer.alloc(12); head.writeBigUInt64LE(1n); head.writeUInt32LE(pairs.length, 8);
  const body = Buffer.concat([head, ...pairs.flatMap(([k, v]) => [Buffer.from([1]), varint(k.length), k, varint(v.length), v])]);
  const out = []; let p = 0, pos = 0;
  while (p < body.length) {
    const n = Math.min(32768 - (pos % 32768) - 7, body.length - p), first = p === 0, last = p + n === body.length;
    const h = Buffer.alloc(7); h.writeUInt16LE(n, 4); h[6] = first && last ? 1 : first ? 2 : last ? 4 : 3;
    out.push(h, body.subarray(p, p + n)); p += n; pos += n + 7;
  }
  fs.writeFileSync(file, Buffer.concat(out));
}
const ID = '19:meeting_abc@thread.v2', T = Date.UTC(2026, 11, 23, 9, 0, 0);
const msg = (id, content, extra = {}) => ({ id, version: id, messageType: 'RichText/Html', content, originalArrivalTime: T + +id * 1000, imDisplayName: 'Test Kişi', properties: {}, ...extra });
function cache(messages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teams-cache-'));
  const db = (id, name) => [key(0, 0, 0, Buffer.from([201]), str('o'), str(name)), Buffer.from([id])];
  const store = (id, name) => [key(id, 0, 0, Buffer.from([50, 1, 0])), be(name)];
  writeLog(path.join(dir, '000001.log'), [
    db(1, 'Teams:replychain-manager:x:tr-tr'), store(1, 'replychains-2'), db(2, 'Teams:conversation-manager:x:tr-tr'), store(2, 'conversations'),
    ...messages.map((m, i) => [key(1, 1, 1, Buffer.from([i])), value({ conversationId: m.conv ?? ID, messageMap: { a: m } })]),
    [key(2, 1, 1, Buffer.from([1])), value({ id: ID, version: 1, threadProperties: { topic: 'Sprint Planlama' } })],
  ]);
  return dir;
}

test('reads title, sender, time and text of a meeting chat', () => {
  const { meetings, stats } = readMeetings(cache([msg('2', '<p>ikinci</p>'), msg('1', '<p>ilk</p>')]));
  assert.equal(stats.undecoded, 0); assert.equal(meetings.length, 1); assert.equal(meetings[0].title, 'Sprint Planlama');
  assert.deepEqual(meetings[0].messages.map(m => m.text), ['ilk', 'ikinci']);
  assert.equal(+meetings[0].messages[0].at, T + 1000); assert.equal(meetings[0].messages[0].sender, 'Test Kişi');
});
test('ignores chats that are not meetings', () => assert.equal(readMeetings(cache([msg('1', 'özel', { conv: '19:x@unq.gbl.spaces' })])).meetings.length, 0));
test('keeps the edited version once and drops deleted messages', () => {
  const m = readMeetings(cache([msg('1', 'yeni', { version: '9', properties: { edittime: '9' } }), msg('1', 'eski'), msg('3', '')])).meetings[0].messages;
  assert.equal(m.length, 1); assert.equal(m[0].text, 'yeni'); assert.equal(m[0].edited, true);
});
test('reads records longer than one 32 KB log block', () => {
  const long = 'ş'.repeat(50000); assert.equal(readMeetings(cache([msg('1', long)])).meetings[0].messages[0].text, long);
});
test('reads attendees from the call-ended event', () => {
  const xml = '<ended/><partlist><part identity="a"><name>x</name><displayName>Ay&#x15F;e</displayName><duration>61.4</duration></part></partlist>';
  assert.deepEqual(readMeetings(cache([msg('1', xml, { messageType: 'Event/Call' })])).meetings[0].calls[0].attendees, [{ name: 'Ayşe', seconds: 61 }]);
});
test('markdown keeps only the recorded time range', () => {
  const m = readMeetings(cache([msg('1', 'önce'), msg('60', 'kayıtta')])).meetings[0], md = toMarkdown(m, { from: new Date(T + 30000) });
  assert.ok(md.includes('kayıtta') && !md.includes('önce'));
});
test('html to text: links, line breaks, emoji, entities', () => {
  assert.equal(htmlToText('<p>a &amp; b<br>c</p><p><a href="https://x.y">link</a> <img alt="🙂" src="z"></p>'), 'a & b\nc\nlink (https://x.y) 🙂');
  assert.equal(htmlToText('&lt;b&gt; &#99999999;'), '<b> &#99999999;');
});
test('snappy: literal and overlapping copy', () => assert.equal(unsnappy(Buffer.from([9, 8, 97, 98, 99, 9, 3])).toString(), 'abcabcabc'));

test('finds the meeting that was on during a recording', () => {
  const at = m => new Date(Date.UTC(2026, 11, 23, 10, m)), call = (type, m) => ({ type, at: at(m), attendees: [] }), meet = (title, calls, last) => ({ title, calls, messages: [], lastActivity: at(last) });
  const past = meet('Eski', [call('started', 0), call('ended', 20)], 20), on = meet('Sprint', [call('started', 0), call('ended', 5), call('started', 30)], 30), later = meet('Sonra', [call('started', 59)], 59);
  assert.equal(findCall([past, on, later], { from: at(35), to: at(50) }).title, 'Sprint'); // still running, joined late
  assert.equal(findCall([past], { from: at(35), to: at(50) }), null);
  assert.equal(findCall([meet('Demo', [], 52)], { from: at(35), to: at(50), name: 'Demo' }).title, 'Demo');
});
test('participants come from the call record and the chat', () => {
  const at = m => new Date(Date.UTC(2026, 11, 23, 10, m)), m = { calls: [{ type: 'ended', at: at(40), attendees: [{ name: 'Ayşe' }, { name: 'Ben' }] }, { type: 'ended', at: at(5), attendees: [{ name: 'Eski' }] }], messages: [{ at: at(20), sender: 'Can' }, { at: at(1), sender: 'Dün' }] };
  assert.deepEqual(participants(m, { from: at(10), to: at(39) }), ['Ayşe', 'Ben', 'Can']); m.messages.push({ at: at(25), sender: 'Ben', mine: true }); assert.deepEqual(participants(m, { from: at(10), to: at(39) }), ['Ayşe', 'Can']); // the user is not one of the others
});
