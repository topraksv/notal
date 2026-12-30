// notal on a Mac, where the microphone, the screen, the computer's sound and notifications are given to an app, by its name and its signature. The Electron
// that npm brings has no signature of its own, and opened from Terminal it asks in the name of Terminal, which may not record the computer's sound. So the
// first start makes Notal.app in the project folder, a copy of that Electron which takes no room of its own, and every start is handed over to it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MAC } from '../meeting/watcher.mjs';
import { NAME } from '../shared/brand/logo.mjs';
import { strings } from '../shared/strings.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..'), APP = path.join(ROOT, `${NAME}.app`), INSIDE = path.join(APP, 'Contents/Resources/app');
const run = (file, ...args) => execFileSync(file, args, { stdio: 'pipe' });

function make(electron, about) {
  const t = strings('tr'), resources = path.dirname(INSIDE);
  fs.rmSync(APP, { recursive: true, force: true });
  run('/bin/cp', '-Rc', electron, APP);
  for (const [key, value] of Object.entries({
    CFBundleIdentifier: 'com.github.topraksv.notal', CFBundleName: NAME, CFBundleDisplayName: NAME, CFBundleIconFile: 'notal.icns',
    NSMicrophoneUsageDescription: t.whyMic, NSAudioCaptureUsageDescription: t.whySystem,
  })) run('/usr/bin/plutil', '-replace', key, '-string', value, path.join(APP, 'Contents/Info.plist'));
  run('/usr/bin/sips', '-s', 'format', 'icns', path.join(ROOT, 'src/shared/brand/notal.png'), '--out', path.join(resources, 'notal.icns'));
  fs.mkdirSync(INSIDE);
  fs.writeFileSync(path.join(INSIDE, 'main.mjs'), `import ${JSON.stringify(pathToFileURL(path.join(ROOT, 'src/main/main.mjs')).href)};\n`);
  fs.writeFileSync(path.join(INSIDE, 'package.json'), about);
  run('/usr/bin/codesign', '--force', '--deep', '-s', '-', APP);
}

// True when Notal.app has taken over and this process has nothing left to do.
export function handOver() {
  const electron = path.resolve(process.execPath, '../../..');
  if (!MAC || electron === APP) return false;
  // another Electron or another place of the project: made anew
  const about = JSON.stringify({ name: 'notal', type: 'module', main: 'main.mjs', version: process.versions.electron, root: ROOT });
  let old = null;
  try { old = fs.readFileSync(path.join(INSIDE, 'package.json'), 'utf8'); } catch { /* the first start */ }
  try {
    if (old !== about) make(electron, about);
    run('/usr/bin/open', '-a', APP, '--args', ...process.argv.slice(2));
    return true;
  } catch (e) { console.error(e.message); return false; } // better in the name of Terminal than not at all
}
