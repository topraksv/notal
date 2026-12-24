// The chat of a meeting, wherever it came from: [{ at: ISO time, who, text }].
export function messagesMarkdown(title, list) {
  const day = d => d.toLocaleDateString('tr-TR'), out = [`# ${title}: chat`]; let last = '';
  for (const m of list) {
    const at = new Date(m.at);
    if (day(at) !== last) out.push('', `## ${last = day(at)}`, '');
    out.push(`- **${at.toLocaleTimeString('tr-TR')} ${m.who}:** ${m.text.replace(/\n/g, '\n  ')}`);
  }
  return `${out.join('\n')}\n`;
}
