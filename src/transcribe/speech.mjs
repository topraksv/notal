// The texts of a transcript: throwing away what nobody said, paragraphs, and the readable file.
// Whisper fills silence with lines it learned from subtitles.
const GHOSTS = /^(altyaz[ıi]( m\.? ?k\.?)?|izlediğiniz için teşekkür(ler| ederim| ederiz)|abone olmay[ıi] unutmay[ıi]n.*|bir sonraki videoda görüşmek üzere.*|thanks? (you )?for watching.*|please subscribe.*|subtitles by.*|♪+)$/i;
// terms: the words of the hint, said: its sentences. People really say such sentences too, so one of them only counts as read aloud when the model was not sure of it.
export function isGhost(text, terms = '', { said = [], sure = 1 } = {}) {
  const t = text.trim().replace(/[.!?…\s]+$/, '');
  if (t.split(/\s+/).length > 2 && terms.toLowerCase().includes(t.toLowerCase())) return true; // it read the hint aloud
  if (sure < 0.6 && said.some(s => s.toLowerCase().replace(/[.!?…\s]+$/, '') === t.toLowerCase())) return true;
  if (!/\p{L}|\p{N}/u.test(t) || GHOSTS.test(t) || GHOSTS.test(t.toLocaleLowerCase('tr'))) return true; // İ and I need Turkish rules
  const words = t.toLowerCase().split(/\s+/); return words.length >= 8 && new Set(words).size <= words.length / 5; // stuck in a loop
}

// The model sometimes repeats the same words until its page is full. Keeps them once.
export function unloop(words) {
  const t = words.map(w => w.text.trim().toLowerCase()); for (let i = 0; i < t.length; i++) for (let size = 1; size <= 12; size++) { let n = 1; while (t.slice(i + n * size, i + (n + 1) * size).join(' ') === t.slice(i, i + size).join(' ') && i + (n + 1) * size <= t.length) n++; if (n >= (size < 3 ? 6 : 4)) return [...words.slice(0, i + size), ...unloop(words.slice(i + n * size))]; }
  return words;
}

// Joins neighbouring phrases of one speaker into paragraphs.
export function paragraphs(phrases, { pause = 2, max = 420 } = {}) {
  const out = [];
  for (const p of [...phrases].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && last.who === p.who && p.start - last.end < pause && last.text.length < max) { last.text += ' ' + p.text; last.end = Math.max(last.end, p.end); if (p.parts) last.parts.push(...p.parts); } else out.push({ ...p, ...(p.parts ? { parts: [...p.parts] } : {}) });
  }
  return out;
}

export const clock = s => [s / 3600, (s / 60) % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
export const transcriptMarkdown = (title, when, list) => `# ${title}: transcript\n\n${when}\n\n${list.map(p => `**[${clock(p.start)}] ${p.who}:** ${p.text}`).join('\n\n')}\n`;
export const parseTranscript = md => [...md.matchAll(/^\*\*\[(\d+):(\d\d):(\d\d)\] (.+?):\*\* (.*)$/gm)].map(([, h, m, s, who, text]) => ({ start: +h * 3600 + +m * 60 + +s, who, text }));
