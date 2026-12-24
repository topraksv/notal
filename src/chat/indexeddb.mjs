// Read-only reader for a Chromium IndexedDB LevelDB folder. No dependencies.
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';

export function uvarint(b, p) {
  let r = 0, m = 1;
  for (;;) { const x = b[p++]; if (x === undefined) throw new Error('eof'); r += (x & 127) * m; if (x < 128) return [r, p]; m *= 128; }
}

export function unsnappy(src, start = 0) {
  let [n, p] = uvarint(src, start);
  const out = Buffer.allocUnsafe(n); let o = 0;
  while (p < src.length && o < n) {
    const t = src[p++], k = t & 3;
    if (k === 0) {
      let len = t >> 2;
      if (len >= 60) { const c = len - 59; len = src.readUIntLE(p, c); p += c; }
      len++; src.copy(out, o, p, p + len); p += len; o += len;
    } else {
      let len, off;
      if (k === 1) { len = ((t >> 2) & 7) + 4; off = ((t >> 5) << 8) | src[p++]; }
      else if (k === 2) { len = (t >> 2) + 1; off = src.readUInt16LE(p); p += 2; }
      else { len = (t >> 2) + 1; off = src.readUInt32LE(p); p += 4; }
      for (let i = 0; i < len; i++, o++) out[o] = out[o - off];
    }
  }
  return out;
}

function block(f, off, size) {
  const raw = f.subarray(off, off + size), type = f[off + size];
  if (type === 0) return raw;
  if (type === 1) return unsnappy(raw);
  throw new Error('compression type ' + type);
}

function* entries(b) {
  const end = b.length - 4 - 4 * b.readUInt32LE(b.length - 4);
  let p = 0, key = Buffer.alloc(0);
  while (p < end) {
    let s, u, v; [s, p] = uvarint(b, p); [u, p] = uvarint(b, p); [v, p] = uvarint(b, p);
    key = Buffer.concat([key.subarray(0, s), b.subarray(p, p + u)]); p += u;
    yield [key, b.subarray(p, p + v)]; p += v;
  }
}

function readTable(file, put, stats) {
  const f = fs.readFileSync(file);
  if (f.length < 48) return;
  let p = f.length - 48, x;
  [x, p] = uvarint(f, p); [x, p] = uvarint(f, p);
  let io, is; [io, p] = uvarint(f, p); [is, p] = uvarint(f, p);
  for (const [, h] of entries(block(f, io, is))) {
    try {
      let q = 0, o, s; [o, q] = uvarint(h, q); [s, q] = uvarint(h, q);
      for (const [k, v] of entries(block(f, o, s))) {
        const tag = k.readBigUInt64LE(k.length - 8);
        put(Buffer.from(k.subarray(0, k.length - 8)), tag >> 8n, Number(tag & 255n), v);
      }
    } catch (e) { stats.badBlocks++; stats.lastError = e.message; }
  }
}

function readLog(file, put, stats) {
  const f = fs.readFileSync(file); let p = 0, parts = [];
  while (p + 7 <= f.length) {
    const left = 32768 - (p % 32768);
    if (left < 7) { p += left; continue; }
    const len = f.readUInt16LE(p + 4), t = f[p + 6];
    if (t === 0 && len === 0) { p += left; continue; }
    const d = f.subarray(p + 7, p + 7 + len); p += 7 + len;
    if (t === 1) parts = [d]; else if (t === 2) { parts = [d]; continue; } else if (t === 3) { parts.push(d); continue; } else parts.push(d);
    const b = Buffer.concat(parts); parts = [];
    try {
      let seq = b.readBigUInt64LE(0), n = b.readUInt32LE(8), q = 12;
      while (n-- > 0) {
        const type = b[q++]; let kl, vl; [kl, q] = uvarint(b, q);
        const k = Buffer.from(b.subarray(q, q + kl)); q += kl; let v = Buffer.alloc(0);
        if (type === 1) { [vl, q] = uvarint(b, q); v = b.subarray(q, q + vl); q += vl; }
        put(k, seq++, type, v);
      }
    } catch (e) { stats.badBatches++; stats.lastError = e.message; }
  }
}

const utf16be = b => { const c = Buffer.from(b.subarray(0, b.length & ~1)); c.swap16(); return c.toString('utf16le'); };

export function parseKey(k) {
  const a = k[0], dl = (a >> 5) + 1, ol = ((a >> 2) & 7) + 1, il = (a & 3) + 1;
  let p = 1; const db = k.readUIntLE(p, Math.min(dl, 6)); p += dl;
  const os = k.readUIntLE(p, Math.min(ol, 6)); p += ol;
  const ix = k.readUIntLE(p, il); p += il;
  return { db, os, ix, rest: k.subarray(p) };
}

export function load(dir) {
  const live = new Map(), stats = { files: 0, locked: 0, badBlocks: 0, badBatches: 0, lastError: null };
  const put = (k, seq, type, v) => {
    const id = k.toString('latin1'), cur = live.get(id);
    if (!cur || seq > cur.seq) live.set(id, { k, seq, type, v: Buffer.from(v) });
  };
  for (const n of fs.readdirSync(dir)) {
    if (!/\.(ldb|sst|log)$/.test(n)) continue;
    try { (n.endsWith('.log') ? readLog : readTable)(path.join(dir, n), put, stats); stats.files++; }
    catch (e) { stats.locked++; stats.lastError = e.code || e.message; }
  }
  const dbs = new Map(), stores = new Map(), records = [];
  for (const { k, type, v } of live.values()) {
    if (type !== 1 || k.length < 4) continue;
    let q; try { q = parseKey(k); } catch { continue; }
    const r = q.rest;
    if (q.db === 0 && r[0] === 201) {
      let p = 1, l; [l, p] = uvarint(r, p); p += l * 2; [l, p] = uvarint(r, p);
      dbs.set(v.length ? v.readUIntLE(0, Math.min(v.length, 6)) : 0, utf16be(r.subarray(p, p + l * 2)));
    } else if (q.db && q.os === 0 && q.ix === 0 && r[0] === 50) {
      const [os, p] = uvarint(r, 1); if (r[p] === 0) stores.set(q.db + '/' + os, utf16be(v));
    } else if (q.db && q.os && q.ix === 1) records.push({ db: q.db, os: q.os, v });
  }
  return { dbs, stores, records, stats };
}

export function decode(v) {
  let [, p] = uvarint(v, 0), b = v.subarray(p);
  if (b[0] === 0xff && b[1] === 0x11 && b[2] === 2) b = unsnappy(b, 3);
  else if (b[0] === 0xff && b[1] === 0x11 && b[2] === 1) throw new Error('stored in blob file');
  // Skip Blink's envelope: take the inner V8 header (FF 0D..FF 10) that follows it.
  for (let i = 0; i < 40; i++) if (b[i] === 0xff && b[i + 1] >= 13 && b[i + 1] <= 16) {
    const c = Buffer.from(b.subarray(i)); if (c[1] > 15) c[1] = 15; // Edge writes wire format 16, Node reads up to 15
    return v8.deserialize(c);
  }
  throw new Error('no V8 header');
}
