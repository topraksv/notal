// The transcript corrected and the summary written by the person's own Claude. Notal offers the Claude app a small extension (src/claude); the person asks
// there, and what Claude hands over arrives as "veri/claude-düzeltme.json" and "veri/claude.json".
// Notal knows no account, no key and no password, and sends nothing itself.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { VERSION, cleanFound } from '../claude/found.mjs';
import { refused } from '../claude/heard.mjs';
import { MAC, POWERSHELL } from '../meeting/watcher.mjs';
import { corrected, sideBySide } from './corrections.mjs';
import { FILES, fileOf, has, inside, listRecordings, readJson, writeInfo, writeJson } from './library.mjs';
import { change, load, newNotes, writeTexts } from './record.mjs';
import { markOf, merge } from './summary.mjs';

const PARTS = path.join(import.meta.dirname, '../claude'), ICON = path.join(import.meta.dirname, '../shared/brand/notal.png');
const manifest = env => ({
  manifest_version: '0.3', name: 'notal', display_name: 'Notal', version: VERSION,
  description: 'Notal ile kaydettiğin toplantıların transcript’ini Claude düzeltir ve özetler, sonuç Notal’a yazılır.', author: { name: 'Notal' }, icon: 'notal.png',
  server: { type: 'node', entry_point: 'server.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server.mjs'], env } },
  tools: [
    { name: 'list_meetings', description: 'Toplantıları listeler' }, { name: 'read_meeting', description: 'Bir toplantının transcript’ini okur' },
    { name: 'save_corrections', description: 'Yanlış duyulan cümlelerin doğrusunu Notal’a kaydeder' },
    { name: 'save_notes', description: 'Özeti Notal’a kaydeder' },
  ],
  compatibility: { platforms: ['win32', 'darwin'] },
});

// The extension as one file to choose in Claude. It carries this computer's paths, so it is made here and not handed around.
export async function makeExtension(folder, env) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'notal-')),
    zip = path.join(stage, 'notal.zip'),
    to = path.join(folder, 'Notal.mcpb'),
    parts = ['server.mjs', 'found.mjs', 'heard.mjs'], files = ['manifest.json', ...parts, 'notal.png'];
  try {
    fs.writeFileSync(path.join(stage, files[0]), JSON.stringify(manifest(env), null, 2));
    for (const f of parts) fs.copyFileSync(path.join(PARTS, f), path.join(stage, f));
    fs.copyFileSync(ICON, path.join(stage, files.at(-1)));
    // both systems bring the same tar, which can write a zip
    await promisify(execFile)(
      MAC ? '/usr/bin/tar' : path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', stage, ...files], { windowsHide: true },
    );
    fs.copyFileSync(zip, to);
    return to;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// ---- the Claude app ----

// It can run with several profiles, each with its own account ("--user-data-dir"). A meeting must reach the one the user works with: the one that has the
// extension, else the one that is open.
const local = (...p) => path.join(process.env.LOCALAPPDATA ?? '', ...p), alias = () => local('Microsoft', 'WindowsApps', 'claude-desktop.exe');
const usual = () => MAC ? [path.join(os.homedir(), 'Library/Application Support/Claude')] : [local('Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'Claude'), path.join(process.env.APPDATA ?? '', 'Claude')];

// Which version of the extension is there, or null. at: the folder of a profile, null for the usual one.
function installed(at) {
  for (const dir of at ? [at] : usual()) for (const id of inside(path.join(dir, 'Claude Extensions'))) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'Claude Extensions', id, 'manifest.json'), 'utf8'));
      if (m.name === 'notal') return m.version ?? '0';
    } catch { /* another kind of extension */ }
  }
  return null;
}
export const isLinked = at => installed(at) === VERSION;
export const isOutdated = at => ![null, VERSION].includes(installed(at));

// The profiles in the command lines of what is running. Claude Code's own processes have the same name and live elsewhere.
export const profilesIn = lines => [...new Set(lines.filter(l => /\\(WindowsApps|AnthropicClaude)\\/i.test(l) && !/--type=/.test(l)).map(l => {
  const m = /--user-data-dir="([^"]+)"|"--user-data-dir=([^"]+)"|--user-data-dir=(\S+)/.exec(l);
  return m ? m[1] ?? m[2] ?? m[3] : null;
}))];
async function open() {
  if (MAC) return []; // a link reaches whichever Claude is open there, so only the usual profile counts
  const ask = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter \"Name='Claude.exe' or Name='claude-desktop.exe'\" -Property CommandLine | ForEach-Object { $_.CommandLine }";
  try {
    return profilesIn((await promisify(execFile)(
      POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', ask], { windowsHide: true, timeout: 15000, maxBuffer: 2 ** 24 },
    )).stdout.split(/\r?\n/));
  } catch { return []; }
}

// known: the profile used last time.
export async function findClaude(known = null, running = open) {
  const now = await running(), all = [...new Set([...now, known, null])], at = [isLinked, installed, () => true].map(is => all.find(is)).find(x => x !== undefined);
  return { at, linked: isLinked(at), outdated: isOutdated(at) };
}

// Hands the app a file or a link, as a double click would. False when it is not on this computer.
export const launch = (at, what) => new Promise(done => {
  if (MAC) return execFile('/usr/bin/open', ['-b', 'com.anthropic.claudefordesktop', what], e => done(!e));
  const p = spawn(alias(), [...(at ? [`--user-data-dir=${at}`] : []), what], { detached: true, stdio: 'ignore' });
  p.on('error', () => done(false));
  p.on('spawn', () => { p.unref(); done(true); });
});

// A new conversation in the Claude app with the request already written. The person reads it and sends it.
const REQUEST = {
  tr: id => `Notal uzantısıyla “${id}” toplantısını oku. Yanlış duyulan yerleri düzelt, sonra özetini, kararlarını ve aksiyonlarını çıkar. Hepsini Notal’a kaydet.`,
  en: id => `Read the meeting “${id}” with the Notal extension. Correct what was misheard, then write its summary, decisions and action items. Save all of it to Notal.`,
};
export const requestLink = (id, lang) => `claude://claude.ai/new?q=${encodeURIComponent(REQUEST[lang](id))}`;

// What Claude corrected. Every sentence is checked here again, against the text as it stands now: the file could come from anywhere.
function takeFixes(dir, lang, terms) {
  const given = readJson(dir, 'fixes')?.fixes, { machine, edits } = load(dir);
  fs.rmSync(fileOf(dir, 'fixes'), { force: true });
  if (!Array.isArray(given) || !machine) return false;
  const lines = new Map(sideBySide(corrected(machine, edits), readJson(dir, 'second', [])).map(l => [l.n, l]));
  const fixes = given.flatMap(f => {
    const l = lines.get(f?.n), text = typeof f?.text === 'string' ? f.text.replace(/\s+/g, ' ').trim() : '';
    if (!l || f.old !== l.text || text === l.text || refused(text, l, terms)) return [];
    lines.delete(f.n);
    return [{ op: 'text', by: 'claude', c: l.c, start: l.start, end: l.end, was: l.who, old: l.text, text }];
  });
  if (!fixes.length) return false;
  change(dir, { fixes }, lang);
  writeTexts(dir, lang); // Claude may read on at once
  writeInfo(dir, { fixed: Date.now() });
  return true;
}
// What Claude left for a recording becomes its summary; the user's own changes stay.
function takeNotes(dir, lang) {
  const found = cleanFound(readJson(dir, 'claude')), { machine, edits, notes } = load(dir);
  fs.rmSync(fileOf(dir, 'claude'), { force: true });
  if (!found || !machine) return false;
  const { phrases, names } = corrected(machine, edits);
  writeJson(dir, 'notes', { ...merge(notes, { ...found, from: markOf(phrases) }, names), by: 'claude' });
  newNotes(dir);
  writeTexts(dir, lang);
  writeInfo(dir, { claude: Date.now(), wanted: false, error: null });
  return true;
}
export function take(dir, lang, terms = '') {
  const fixed = has(dir, 'fixes') && takeFixes(dir, lang, terms); // first: the notes were written from the corrected text
  return has(dir, 'claude') && takeNotes(dir, lang) || fixed;
}

// busy(dir): something else is writing there; it is looked at again after that. Returns the folders with something new.
export const takeAll = (root, { lang, terms }, busy) => listRecordings(root).map(r => path.join(root, r.id))
  .filter(dir => { try { return !busy(dir) && take(dir, lang, terms); } catch { return false; } });

// Calls back shortly after Claude has written into the recordings folder.
export function watchFolder(root, onNew) {
  const ours = [FILES.claude, FILES.fixes].map(f => path.basename(f));
  let timer = null;
  try {
    fs.mkdirSync(root, { recursive: true });
    const w = fs.watch(root, { recursive: true }, (_, f) => {
      if (f && ours.includes(path.basename(f))) { clearTimeout(timer); timer = setTimeout(onNew, 200); }
    });
    w.on('error', () => w.close());
    return () => { clearTimeout(timer); w.close(); };
  } catch { return () => {}; } // a drive that is not there: looked at when the window comes to the front
}
