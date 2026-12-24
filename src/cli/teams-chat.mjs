// npm run chat            -> last 15 meetings that have chat messages
// npm run chat -- 3       -> print the chat of meeting 3
// npm run chat -- 3 a.md  -> save it to a file
import fs from 'node:fs';
import { readMeetings, toMarkdown } from '../chat/teams.mjs';

const [index, file] = process.argv.slice(2);
const { meetings, stats } = readMeetings();
const list = meetings.filter(m => m.messages.length).slice(0, 15);
if (stats.locked || stats.badBlocks || stats.undecoded) console.error(`Uyarı: bazı kayıtlar okunamadı (dosya ${stats.locked}, blok ${stats.badBlocks}, kayıt ${stats.undecoded}).`);
if (!index) {
  list.forEach((m, i) => console.log(`${String(i + 1).padStart(2)}. ${m.lastActivity.toLocaleString('tr-TR')}  ${m.title}  (${m.messages.length} mesaj)`));
} else {
  const m = list[index - 1];
  if (!m) { console.error('Bu numarada toplantı yok.'); process.exit(1); }
  if (file) { fs.writeFileSync(file, toMarkdown(m)); console.log(`Kaydedildi: ${file}`); } else console.log(toMarkdown(m));
}
