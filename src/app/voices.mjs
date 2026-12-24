// Who the voices on the computer side are. A name given once in a transcript is remembered with its voice print, on this computer only.
import fs from 'node:fs';
import path from 'node:path';

const SURE = 0.62, CLEAR = 0.1; // how alike a voice must be, and how far ahead of the next known person
const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').match(/[a-z0-9]+/g) ?? [];
export const like = (a, b) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return s / (Math.sqrt(x * y) || 1); };

export function loadVoices(file) { try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(v) ? v.filter(x => typeof x?.name === 'string' && Array.isArray(x.print)) : []; } catch { return []; } }
export function saveVoices(file, list) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(list)); fs.renameSync(file + '.tmp', file); }

// Adds a voice, or refines the one already known under this name. No name: the user's own voice.
export function remember(list, name, print) {
  const old = list.find(v => v.name === name), n = Math.min(old?.heard ?? 0, 9);
  return [...list.filter(v => v !== old), { name, ...(name ? {} : { me: true }), heard: n + 1, print: print.map((x, i) => +(((old?.print[i] ?? 0) * n + x) / (n + 1)).toFixed(4)) }];
}

// "isil.caglar" and "Işıl Çağlar" are the same person.
export const isUser = (name, account) => { const a = fold(account), n = fold(name); return a.length > 0 && (a.every(x => n.includes(x)) || a.join('') === n.join('')); };

// A label for each voice; one that spoke too little has no print. A known voice gets its name only when it is clearly that person; in a call of two the other one is known; otherwise numbers.
export function labels(prints, known, { others, speaker, people = [] }) {
  const rows = prints.map(p => (p ? known : []).map(k => [like(p, k.print), k.name]).sort((a, b) => b[0] - a[0])), used = new Set(), out = Array(prints.length).fill(null);
  for (const { i } of rows.map((r, i) => ({ i, best: r[0]?.[0] ?? 0 })).sort((a, b) => b.best - a.best)) {
    const [first, second] = rows[i]; if (first && first[0] >= SURE && first[0] - (second?.[0] ?? 0) >= CLEAR && !used.has(first[1])) { out[i] = first[1]; used.add(first[1]); }
  }
  if (prints.length <= 1) return [out[0] ?? (people.length === 1 ? people[0] : others)];
  return out.map((n, i) => n ?? `${speaker} ${i + 1}`);
}

const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Puts a name in place of a label, in the transcript and in the summary. Whole words only: "Konuşmacı 1" is not "Konuşmacı 12".
export const renameIn = (text, from, to) => text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(from)}(?![\\p{L}\\p{N}])`, 'gu'), () => to);
