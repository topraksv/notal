// After a meeting: sound to transcript, transcript to summary, sound to a small file. One recording at a time, and nothing heavy while one is being recorded.
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { along } from '../shared/words.mjs';
import { ALL, fileOf, has, left, readInfo, readJson, writeInfo, writeJson } from './library.mjs';
import { follow, markOf, merge } from './summary.mjs';
import { forget, load, newNotes, writeTexts } from './record.mjs';
import { carry, cased, corrected, respell, sameVoices } from './corrections.mjs';
import { labels } from './known.mjs';

// free memory a model is started with, and below which it is ended before the computer begins to crawl. Asked for as available memory everywhere: what a Mac
// calls free leaves out all it can give back at once, and is hardly ever 3 GB.
const GB = 2 ** 30, NEED = { transcribe: 3 * GB, second: 2 * GB, summarize: 6 * GB }, FLOOR = GB, PATIENCE = 600;

// Where the bar of a step begins and what it does until the model speaks up for the first time.
const begin = step => ({
  progress: 0, ...(step === 'keep' ? { next: 0.9, ms: 6000 } : { next: 0.06, ms: 9000 }), told: Date.now(), base: null, since: Date.now(),
});

// How sure the speech model was of a sentence, 0 to 1. The summary leaves out what it hardly understood.
const sureOf = words => (words?.length ? { sure: +(words.reduce((s, w) => s + w[3], 0) / words.length).toFixed(2) } : {});

export class Jobs {
  // settings(): current settings. busy(): true while a meeting is recorded. calm(): true during a meeting that is not recorded; a transcript that begins
  // then is left to the processor. The summary needs the graphics chip, and what is already on it is done sooner than it could move. names(): words for the
  // speakers. voices(): the people known by voice.
  // engine(task, job, options): runs a model. sound: keeps and restores it. learn(print): the user's own voice. first(): the models were never built for
  // this computer. onDone(dir): a new transcript is ready, and the summary if there is to be one. onNamed(dir): the folder may get its final name now,
  // returns the folder. onLost(): a folder was moved while its job was waiting.
  constructor(o) {
    Object.assign(this, {
      onNamed: d => d, onDone() {}, learn() {}, log() {}, first: () => false, calm: () => false, free: process.availableMemory,
    }, o, { queue: [], now: null, quitting: false });
  }

  // Closing the app is not a failed try.
  quit() {
    if (this.quitting) return;
    this.quitting = true;
    if (this.now) {
      try { writeInfo(this.now.dir, { tries: Math.max(0, (readInfo(this.now.dir).tries ?? 1) - 1) }); } catch { /* folder gone */ }
      this.now.engine?.stop();
    }
  }

  // facts: settles once name, people and chat are known.
  add(dir, wanted = left(dir) ?? ALL, facts = null) {
    if (this.touches(dir)) return;
    const steps = wanted.filter(s => s === 'restore' || ALL.includes(s)), at = steps.indexOf('transcript') + 1; // what is left comes from a file
    if (at && !steps.includes('second')) steps.splice(at, 0, 'second'); // begun by an earlier Notal
    writeInfo(dir, { todo: steps });
    this.queue.push({ dir, steps, facts });
    this.next();
  }

  waiting(dir) { return this.queue.some(j => j.dir === dir); }
  touches(dir) { return this.now?.dir === dir || this.waiting(dir); }
  // While the transcript is in the making there is nothing to correct; after that there is.
  settled(dir) { return !this.waiting(dir) && (this.now?.dir !== dir || ['second', 'summary', 'keep'].includes(this.now.step)); }
  idle = async () => { while (this.busy() && !this.now?.dropped) await wait(1000); this.go(); };
  go() { if (this.now?.dropped) throw new Error('dropped'); }

  // The recording is being deleted: its job ends, and the files are free when this returns. Its folder may have a new name by then.
  async drop(dir) {
    this.queue = this.queue.filter(j => j.dir !== dir);
    const mine = this.now;
    if (mine?.dir !== dir) return dir;
    mine.dropped = true;
    mine.engine?.stop();
    while (this.now === mine) await wait(50);
    return mine.dir;
  }

  async next() {
    if (this.now || !this.queue.length) return;
    let { dir, steps, facts } = this.queue.shift();
    this.now = { dir, step: steps[0], ...begin(steps[0]), engine: null, facts };
    this.onChange();
    try {
      writeInfo(dir, { tries: (readInfo(dir).tries ?? 0) + 1 });
      for (const [i, step] of steps.entries()) {
        await this.idle();
        Object.assign(this.now, { step, ...begin(step) });
        this.onChange();
        await this[step](dir);
        if (step === 'transcript') this.now.dir = dir = await this.onNamed(dir);
        this.go();
        writeInfo(dir, { todo: steps.slice(i + 1) });
        this.onChange();
      }
      writeInfo(dir, { error: null, todo: [] });
      if (steps.includes('transcript') || steps.includes('second')) this.onDone(dir);
    } catch (e) {
      if (this.quitting) return;
      if (!this.now.dropped) this.log(`job ${e.stack}`);
      if (this.now.dropped) { /* nothing is left to be done */ } else if (!fs.existsSync(dir)) this.onLost();
      else try { writeInfo(dir, { error: String(e.message).split('\n')[0].slice(0, 300) }); } catch { /* folder removed meanwhile */ }
    }
    this.now = null;
    this.onChange();
    this.next();
  }

  // Waits for free memory; after ten minutes the recording steps aside for the next one and can be tried again.
  async space(need) {
    if (this.free() >= need) return;
    const tell = short => { if (this.now) { this.now.short = short; this.onChange(); } };
    this.log(`memory: ${(this.free() / GB).toFixed(1)} GB free`);
    tell(true);
    for (let seconds = 0; this.free() < need; seconds++) {
      this.go();
      if (this.quitting || seconds > PATIENCE) throw new Error('memory');
      await wait(1000);
    }
    tell(false);
  }

  // at: how far the model is with its part, next: how far it will be after the piece it begins now, in about ms. The bar never goes back: a model that
  // starts again takes over where the bar stands.
  progress = p => {
    const n = this.now;
    if (!n) return;
    const { at, next = at, ms = 0 } = typeof p === 'number' ? { at: p } : p, shown = along(n);
    if (n.base === null) Object.assign(n, { base: shown, since: Date.now() });
    const place = x => n.base + (1 - n.base) * x;
    n.progress = Math.max(shown, place(at));
    n.next = Math.max(n.progress, place(next));
    n.ms = ms;
    n.told = Date.now();
    this.onChange(true);
  };
  opening = on => {
    const now = on && this.first();
    if (this.now && Boolean(this.now.opening) !== now) {
      Object.assign(this.now, { opening: now, ...(now ? { progress: along(this.now), next: 0.4, ms: 150000, told: Date.now() } : {}) });
      this.onChange();
    }
  };

  // Runs a model. When a recording begins or memory runs short it gives way and starts again afterwards; the steps already done are kept. A graphics driver
  // that fails gets no second chance: then the processor does the work.
  async run(task, job) {
    const devices = task === 'second' ? ['CPU'] : [undefined, 'CPU'], options = { onProgress: this.progress, onOpening: this.opening, onLog: text => this.log(text) };
    let need = NEED[task], last;
    while (devices.length) {
      await this.space(need);
      if (this.now) this.now.base = null; // it goes on where an earlier one was: the time left is measured from there
      const mine = this.engine(task, { ...job, device: task === 'transcribe' && this.calm() ? 'CPU' : devices[0] }, options);
      let gaveWay = false;
      if (this.now) this.now.engine = mine;
      const watch = setInterval(() => {
        if (gaveWay) return;
        const short = this.free() < FLOOR;
        if (short) { need += GB; this.log(`memory: ${task} ended`); }
        if (short || this.busy()) { gaveWay = true; mine.stop(); }
      }, 1000);
      try { return await mine.done; }
      catch (e) { if (this.quitting || this.now?.dropped) throw e; if (!gaveWay) { last = e; this.log(`${task} ${devices.shift() ?? 'default'}: ${e.message}`); } }
      finally { clearInterval(watch); this.opening(false); if (this.now) this.now.engine = null; }
      await this.idle();
    }
    throw last;
  }

  // What the speech model should know: names and words of this meeting.
  hearing(dir) {
    const info = readInfo(dir),
      s = this.settings(),
      words = [s.terms, ...s.spellings.map(x => x.to), ...this.voices().filter(v => !v.me).map(v => v.name), ...(info.people ?? []).slice(0, 25), info.name];
    return {
      pcm: fileOf(dir, 'sound'), journal: fileOf(dir, 'steps'), language: info.speech ?? s.speech,
      terms: [...new Set(words.map(x => String(x ?? '').trim()).filter(Boolean))].join(', '), room: Boolean(info.room),
      me: this.voices().find(v => v.me)?.print ?? null,
    };
  }

  async restore(dir) { await this.sound.restore(dir); fs.rmSync(fileOf(dir, 'steps'), { force: true }); }

  async transcript(dir) {
    if (!has(dir, 'sound')) return;
    const { phrases, prints, alone } = await this.run('transcribe', this.hearing(dir));
    await this.now?.facts;
    const info = readInfo(dir),
      { me, room, ...words } = this.names(),
      known = this.voices().filter(v => !v.me),
      far = [...new Set([...Object.keys(prints), ...phrases.map(p => String(p.who))])].filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
    const theirs = labels(far.map(k => prints[k]), known, { ...words, ...(info.added ? { others: `${words.speaker} 1` } : {}), people: info.people }),
      here = Object.keys(prints).filter(k => k.startsWith('room')),
      near = labels(here.map(k => prints[k]), known, { others: `${room} 1`, speaker: room });
    const names = { me, ...Object.fromEntries(far.map((k, i) => [k, theirs[i]])), ...Object.fromEntries(here.map((k, i) => [k, near[i]])) };
    const machine = {
      language: info.speech ?? this.settings().speech,
      phrases: phrases.map(p => ({
        c: p.c, who: String(p.who ?? 'other'), start: +p.start.toFixed(2), end: +p.end.toFixed(2),
        text: respell(p.text, [...cased(this.settings().terms), ...this.settings().spellings]), ...sureOf(p.words),
      })),
      prints, names: phrases.some(p => p.who === null) ? { ...names, other: words.others } : names,
    };
    const { machine: before, edits, notes } = load(dir);
    writeJson(dir, 'edits', before ? carry(before, edits, machine) : []);
    if (before && notes) writeJson(dir, 'notes', follow(notes, sameVoices(before, machine), corrected(before, edits).names));
    writeJson(dir, 'machine', machine);
    writeInfo(dir, { fixed: null });
    forget(dir);
    writeTexts(dir, this.settings().lang);
    if (alone >= 60 && !info.added) this.learn(prints.me);
    fs.rmSync(fileOf(dir, 'steps'), { force: true });
  }

  // What the light model hears in the whole recording. It is for Claude, who corrects the transcript with it; without it everything else goes on.
  async second(dir) {
    if (load(dir).machine?.language !== 'tr' || !has(dir, 'sound')) return; // it knows no other language
    try {
      writeJson(dir, 'second', await this.run('second', { pcm: fileOf(dir, 'sound') }));
      writeTexts(dir, this.settings().lang);
    } catch (e) { if (this.quitting || this.now?.dropped) throw e; this.log(`second ${e.message}`); }
  }

  async summary(dir) {
    const { machine, edits, notes } = load(dir), { lang, summary } = this.settings(), info = readInfo(dir);
    if (!(summary || info.wanted) || !machine?.phrases.length) return;
    if (notes?.by === 'claude' && !info.wanted) return; // Claude's summary is only replaced when the user asks for it
    const
      { phrases, names } = corrected(machine, edits),
      start = Date.parse(info.start ?? Date.now()),
      end = Math.max(...phrases.map(p => p.end)),
      chat = readJson(dir, 'talk', []).map(m => ({
        at: Math.max(0, Math.min(end, (Date.parse(m.at) - start) / 1000)), who: m.who, text: m.text, chat: true,
      }));
    const lines = [...phrases.map(p => ({ at: p.start, who: names[p.who] ?? p.who, text: p.text, sure: p.sure })), ...chat].sort((a, b) => a.at - b.at);
    const found = await this.run('summarize', { title: info.name, lang, me: names.me ?? this.names().me, lines });
    // the user may have corrected something meanwhile
    writeJson(dir, 'notes', merge(load(dir).notes, { ...found, from: markOf(phrases) }, names));
    newNotes(dir);
    writeTexts(dir, lang);
  }

  // An added file has its sound in the copy of that file.
  async keep(dir) {
    if (readInfo(dir).added && has(dir, 'video')) fs.rmSync(fileOf(dir, 'sound'), { force: true }); else await this.sound.keep(dir);
  }
}
