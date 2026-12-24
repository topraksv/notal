// The summary written by the person's own Claude. Notal offers the Claude app a small extension (src/claude); the person asks there, and what Claude hands
// over arrives as "veri/claude.json".
// Notal knows no account, no key and no password, and sends nothing itself.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { cleanFound } from '../claude/found.mjs';
import { POWERSHELL } from '../detect/watcher.mjs';
import { fileOf, has, listRecordings, readJson, writeInfo, writeJson } from './library.mjs';
import { markOf, merge } from './summary.mjs';
import { load, newNotes, writeTexts } from './record.mjs';
import { corrected } from './corrections.mjs';

const PARTS = path.join(import.meta.dirname, '../claude'), ICON = path.join(import.meta.dirname, '../shared/brand/notal.png');
const manifest = env => ({
  manifest_version: '0.3', name: 'notal', display_name: 'Notal', version: '1.0.0',
  description: 'Notal ile kaydettiğin toplantıları Claude özetler, özet Notal’a yazılır.', author: { name: 'Notal' }, icon: 'notal.png',
  server: { type: 'node', entry_point: 'server.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server.mjs'], env } },
  tools: [
    { name: 'list_meetings', description: 'Toplantıları listeler' }, { name: 'read_meeting', description: 'Bir toplantının transcript’ini okur' },
    { name: 'save_notes', description: 'Özeti Notal’a kaydeder' },
  ],
  compatibility: { platforms: ['win32'] },
});

// The extension as one file to choose in Claude. It carries this computer's paths, so it is made here and not handed around.
export async function makeExtension(folder, env) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'notal-')),
    zip = path.join(stage, 'notal.zip'),
    to = path.join(folder, 'Notal.mcpb'),
    files = ['manifest.json', 'server.mjs', 'found.mjs', 'notal.png'];
  try {
    fs.writeFileSync(path.join(stage, files[0]), JSON.stringify(manifest(env), null, 2));
    for (const f of [files[1], files[2]]) fs.copyFileSync(path.join(PARTS, f), path.join(stage, f));
    fs.copyFileSync(ICON, path.join(stage, files[3]));
    await promisify(execFile)(
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', stage, ...files], { windowsHide: true },
    );
    fs.copyFileSync(zip, to);
    return to;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// ---- the Claude app ----

// It can run with several profiles, each with its own account ("--user-data-dir"). A meeting must reach the one the user works with: the one that has the
// extension, else the one that is open.
const local = (...p) => path.join(process.env.LOCALAPPDATA ?? '', ...p), alias = () => local('Microsoft', 'WindowsApps', 'claude-desktop.exe');
const usual = () => [local('Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'Claude'), path.join(process.env.APPDATA ?? '', 'Claude')];

// at: the folder of a profile, null for the usual one.
export function isLinked(at) {
  return (at ? [at] : usual()).some(dir => {
    const all = path.join(dir, 'Claude Extensions');
    try {
      return fs.readdirSync(all).some(id => {
        try { return JSON.parse(fs.readFileSync(path.join(all, id, 'manifest.json'), 'utf8')).name === 'notal'; } catch { return false; }
      });
    } catch { return false; }
  });
}

// The profiles in the command lines of what is running. Claude Code's own processes have the same name and live elsewhere.
export const profilesIn = lines => [...new Set(lines.filter(l => /\\(WindowsApps|AnthropicClaude)\\/i.test(l) && !/--type=/.test(l)).map(l => {
  const m = /--user-data-dir="([^"]+)"|"--user-data-dir=([^"]+)"|--user-data-dir=(\S+)/.exec(l);
  return m ? m[1] ?? m[2] ?? m[3] : null;
}))];
async function open() {
  const ask = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter \"Name='Claude.exe' or Name='claude-desktop.exe'\" -Property CommandLine | ForEach-Object { $_.CommandLine }";
  try {
    return profilesIn((await promisify(execFile)(
      POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', ask], { windowsHide: true, timeout: 15000, maxBuffer: 2 ** 24 },
    )).stdout.split(/\r?\n/));
  } catch { return []; }
}

// known: the profile used last time.
export async function findClaude(known = null, running = open) {
  const now = await running(), all = [...new Set([...now, known, null])], at = all.find(isLinked);
  return { at: at === undefined ? all[0] : at, linked: at !== undefined };
}

// Hands the app a file or a link, as a double click would. False when it is not on this computer.
export const launch = (at, what) => new Promise(done => {
  const p = spawn(alias(), [...(at ? [`--user-data-dir=${at}`] : []), what], { detached: true, stdio: 'ignore' });
  p.on('error', () => done(false));
  p.on('spawn', () => { p.unref(); done(true); });
});

// A new conversation in the Claude app with the request already written. The person reads it and sends it.
const REQUEST = {
  tr: id => `Notal uzantısıyla “${id}” toplantısını oku; özetini, kararlarını ve aksiyonlarını çıkarıp Notal’a kaydet.`,
  en: id => `Read the meeting “${id}” with the Notal extension, write its summary, decisions and action items, and save them to Notal.`,
};
export const requestLink = (id, lang) => `claude://claude.ai/new?q=${encodeURIComponent(REQUEST[lang](id))}`;

// What Claude left for a recording becomes its summary; the user's own changes stay.
export function take(dir, lang) {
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

// busy(dir): something else is writing there; it is looked at again after that. Returns the folders with a new summary.
export const takeAll = (root, lang, busy) => listRecordings(root).map(r => path.join(root, r.id))
  .filter(dir => has(dir, 'claude') && !busy(dir))
  .filter(dir => {
    try { return take(dir, lang); } catch { return false; }
  });

// Calls back shortly after Claude has written into the recordings folder.
export function watchFolder(root, onNew) {
  // a drive that is not there: looked at when the window comes to the front
  let timer = null;
  try {
    fs.mkdirSync(root, { recursive: true });
    const w = fs.watch(root, { recursive: true }, (_, f) => {
      if (f && path.basename(f) === 'claude.json') { clearTimeout(timer); timer = setTimeout(onNew, 200); }
    });
    w.on('error', () => w.close());
    return () => { clearTimeout(timer); w.close(); };
  } catch { return () => {}; }
}
