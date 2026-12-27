// The project itself: there is no bundler and no type checker, so a wrong path or a missing text would only show when somebody opens that window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { strings } from '../src/shared/strings.mjs';

const ROOT = path.join(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const files = ['src', 'tools', 'tests'].flatMap(d => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(f => path.join(d, f)))
  .filter(f => /\.(mjs|cjs|js|html)$/.test(f));

test('every file that is asked for is there', () => {
  const wanted = /(?:from|import|import\(|href=|src=|new Worker\(|addModule\(|join\(import\.meta\.dirname,) ?['"]([^'"#$]+\.\w+)['"]/g;
  for (const f of files) for (const [, to] of read(f).matchAll(wanted)) {
    if (/^(node:|\w+:)/.test(to) || (!/^\.|\//.test(to) && !fs.existsSync(path.join(ROOT, path.dirname(f), to)) && /from/.test(to))) continue;
    assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), to)), `${f} asks for ${to}`);
  }
});

test('pages for the window use nothing that only Node has', () => {
  const seen = new Set(), visit = f => {
    if (seen.has(f) || /node_modules/.test(f)) return;
    seen.add(f);
    const text = read(f);
    assert.doesNotMatch(text, /from 'node:|from 'electron'/, f);
    for (const [, to] of text.matchAll(/(?:from |src=|new Worker\()['"]([^'"]+\.mjs)['"]/g)) visit(path.join(path.dirname(f), to));
  };
  for (const f of files) if (f.endsWith('.html')) visit(f);
  assert.ok(seen.size > 15);
});

test('no comment has swallowed the code behind it', () => {
  for (const f of files) read(f).split('\n').forEach((line, i) => {
    const comment = line.match(/(?<![:'"`\\])\/\/ (.*)$/)?.[1] ?? '';
    assert.ok(!(/(\w\??\.\w+\(|[\w)\]] = [\w(!$]|=> |\); )/.test(comment) && /[;{}]\s*$/.test(comment)), `${f}:${i + 1}`);
  });
});

test('both languages have the same texts, every one is used, and none is missing', () => {
  const tr = Object.keys(strings('tr')), all = files.filter(f => f.startsWith('src')).map(read).join('\n');
  assert.deepEqual(Object.keys(strings('en')), tr);
  assert.deepEqual(tr.filter(k => !new RegExp(`(\\bt|t\\(\\))\\.${k}\\b|data-(t|label)="${k}"|'${k}'`).test(all)), []);
  const used = [...all.matchAll(/data-(?:t|label)="(\w+)"|(?<![\w.])t\(\)\.(\w+)/g)].map(m => m[1] ?? m[2]);
  assert.deepEqual([...new Set(used)].filter(k => !tr.includes(k)), []);
});

test('every message to the window has a channel the window may hear', () => {
  const open = read('src/main/preload.cjs').match(/HEARD = \[([^\]]*)\]/)[1].match(/[\w:]+/g);
  for (const f of files)
    if (/src.main.*\.mjs$/.test(f)) for (const [, channel] of read(f).matchAll(/\.send\('([\w:]+)'/g)) assert.ok(open.includes(channel), channel);
});
