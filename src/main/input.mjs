// What comes from the window is only believed as far as it has the expected form.
import { KINDS } from '../shared/words.mjs';

export const clean = s => String(s ?? '').replace(/[*[\]:\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);

export function cleanEdit(e) {
  const at = { c: e.c ? 1 : 0, start: Number(e.start), end: Number(e.end), was: e.was === undefined ? undefined : String(e.was) };
  if (e.op === 'name') return { op: 'name', who: String(e.who), name: clean(e.name) };
  if (e.op === 'same') return { op: 'same', who: String(e.who), as: String(e.as) };
  if (!Number.isFinite(at.start) || !Number.isFinite(at.end)) throw new Error('edit');
  if (e.op === 'who') return { op: 'who', ...at, who: String(e.who), ...(e.name ? { name: clean(e.name) } : {}) };
  if (e.op === 'text' && e.old) return { op: 'text', ...at, old: line(e.old), text: line(e.text), ...(e.by === 'back' ? { by: 'back' } : {}) };
  throw new Error('edit');
}

export function cleanNote(n) {
  if ('overview' in n) return { overview: line(n.overview) };
  if (n.add) return { add: KINDS.includes(n.add) ? n.add : 'task', text: line(n.text) };
  return {
    id: Number(n.id),
    ...('text' in n ? { text: line(n.text) } : {}),
    ...('who' in n ? { who: n.who === null ? null : String(n.who), name: n.name ? clean(n.name) : null } : {}),
    ...('due' in n ? { due: /^\d{4}-\d\d-\d\d$/.test(n.due) ? n.due : null } : {}),
    ...('deleted' in n ? { deleted: Boolean(n.deleted) } : {}),
  };
}
