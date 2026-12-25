// A summary as Claude hands it over, made safe to keep. Used by the extension, which tells Claude what is wrong, and by the app, which trusts no file.
export const VERSION = '1.1.0'; // of the extension: another one is offered again
export const KINDS = ['task', 'decision', 'open'];
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''), seconds = v => (Number.isFinite(v) && v >= 0 ? v : null);
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

export function cleanFound(raw) {
  const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 200).map(i => ({
    kind: i?.kind, text: text(i?.text, 400), who: text(i?.who, 60) || null, due: isDay(i?.due) ? i.due : null, said: text(i?.said, 60), at: seconds(i?.at),
  })).filter(i => KINDS.includes(i.kind) && i.text && i.at !== null);
  const topics = (Array.isArray(raw?.topics) ? raw.topics : []).slice(0, 40)
      .map(x => ({ at: seconds(x?.at), text: text(x?.text, 300) }))
      .filter(x => x.text && x.at !== null),
    overview = text(raw?.overview, 3000);
  return overview || items.length ? { overview, items, topics } : null;
}

// What Claude sent, with line numbers, as { found } or { problems } it can correct.
export function fromLines(raw, lines) {
  const problems = [], at = (n, where) => { const l = lines.find(x => x.n === n); if (!l) problems.push(`${where}: there is no line ${n}`); return l?.at; };
  if (!text(raw?.overview, 1)) problems.push('overview is empty');
  const items = (raw?.items ?? []).map((i, n) => {
    const where = `items[${n}]`;
    if (!KINDS.includes(i?.kind)) problems.push(`${where}: kind must be one of ${KINDS.join(', ')}`);
    if (!text(i?.text, 1)) problems.push(`${where}: text is empty`);
    if (i?.due && !isDay(i.due)) problems.push(`${where}: due must be a date like 2026-12-31 or null`);
    return { ...i, at: at(i?.line, where) };
  });
  const topics = (raw?.topics ?? []).map((x, n) => ({ ...x, at: at(x?.line, `topics[${n}]`) }));
  return problems.length ? { problems } : { found: cleanFound({ overview: raw.overview, items, topics }) };
}
