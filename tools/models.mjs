// npm run models: fetches the models from Hugging Face, 4.7 GB in all. Every file is checked, and a download that was cut off goes on where it stopped.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { files, missing } from '../src/transcribe/models.mjs';

const hashOf = async file => { const h = createHash('sha256'); for await (const part of fs.createReadStream(file)) h.update(part); return h.digest('hex'); };
const mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);

async function fetchOne({ url, file, name, size, sha }) {
  const part = `${file}.part`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let tries = 0; ; tries++) {
    let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (have > size) { fs.rmSync(part); have = 0; }
    try {
      if (have < size) {
        const answer = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {} });
        if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
        if (have && answer.status !== 206) { fs.rmSync(part); have = 0; }
        const out = fs.openSync(part, 'a'); let told = 0;
        try {
          for await (const bytes of answer.body) {
            for (let at = 0; at < bytes.length;) at += fs.writeSync(out, bytes, at);
            have += bytes.length;
            if (process.stdout.isTTY && Date.now() - told > 500) { told = Date.now(); process.stdout.write(`\r${name}  ${mb(have)} / ${mb(size)} MB   `); }
          }
        } finally { fs.closeSync(out); }
      }
      if (await hashOf(part) !== sha) { fs.rmSync(part); throw new Error('file is damaged'); }
      fs.renameSync(part, file); console.log(`${process.stdout.isTTY ? '\r' : ''}${name}  ${mb(size)} MB   `);
      return;
    } catch (e) { if (tries === 4) throw new Error(`${name}: ${e.message}`); await new Promise(r => setTimeout(r, 2000 * (tries + 1))); }
  }
}

if (process.argv.includes('--check')) {
  const bad = [];
  for (const f of files()) if (!fs.existsSync(f.file) || await hashOf(f.file) !== f.sha) bad.push(f.name);
  console.log(bad.length ? `Eksik ya da bozuk:\n${bad.join('\n')}` : 'Bütün modeller tamam.'); process.exit(bad.length ? 1 : 0);
}
const list = missing();
if (!list.length) console.log('Bütün modeller yerinde.');
else {
  console.log(`${list.length} dosya inecek, ${(list.reduce((n, f) => n + f.size, 0) / 1e9).toFixed(1)} GB.`);
  for (const f of list) await fetchOne(f);
  console.log('Tamam. Uygulamayı npm start ile aç.');
}
