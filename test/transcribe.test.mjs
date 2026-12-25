import test from 'node:test'; import assert from 'node:assert/strict';
import { isGhost, paragraphs, transcriptMarkdown } from '../src/transcribe/speech.mjs';
import { hintOf, tellApart } from '../src/transcribe/jargon.mjs';
import { STEP, findPeople, speakers, timeline } from '../src/transcribe/people.mjs';
import { echoHeard, echoLevel, level } from '../src/transcribe/loudness.mjs';
import { settle } from '../src/transcribe/phrases.mjs';
import { halves, missed, nextHoles, nextWindow, placeWord, shape, speech } from '../src/transcribe/windows.mjs';
import { captions } from '../src/transcribe/captions.mjs';
import { silence, stuck } from '../src/transcribe/patience.mjs';
import { isUser, labels, remember } from '../src/main/known.mjs';
import { replaceWord } from '../src/shared/words.mjs';

test('subtitle ghosts and loops are dropped, real sentences stay', () => {
  for (const g of ['Altyazı M.K.', ' İzlediğiniz için teşekkürler.', '...', 've ve ve ve ve ve ve ve ve ve']) assert.ok(isGhost(g), g);
  assert.ok(isGhost('Nağme, Tuğberk, Örnek', 'Nağme, Tuğberk, Örnek, KVKK')); assert.ok(!isGhost('Nağme bakacak.', 'Nağme, Tuğberk')); // the hint read aloud
  for (const ok of ['Teşekkürler.', 'Altyazıyı videoya ekleyelim.', 'Tamam.']) assert.ok(!isGhost(ok), ok);
});
test('the readable transcript: in order, sentences of one person together', () => {
  const list = paragraphs([
    { who: 'Karşı taraf', start: 3661, end: 3663, text: 'Merhaba.' }, { who: 'Ben', start: 1, end: 2, text: 'Bir.' },
    { who: 'Ben', start: 2.5, end: 3, text: 'İki.' },
  ]);
  assert.equal(transcriptMarkdown('X', 'y', list), '# X: transcript\n\ny\n\n**[00:00:01] Ben:** Bir. İki.\n\n**[01:01:01] Karşı taraf:** Merhaba.\n');
});
test('names: known voice, call of two, otherwise numbers', () => {
  const words = { others: 'Karşı taraf', speaker: 'Konuşmacı' }, known = remember(remember([], 'Ayşe', [1, 0, 0]), 'Mehmet', [0, 1, 0]);
  // could be either
  assert.deepEqual(labels([[0.9, 0.1, 0.1], [0, 0, 1]], known, words), ['Ayşe', 'Konuşmacı 2']);
  assert.deepEqual(labels([[0.7, 0.7, 0]], known, words), ['Karşı taraf']);
  assert.deepEqual(labels([[1, 0, 0], [0.95, 0.1, 0]], known, words), ['Ayşe', 'Konuşmacı 2']);
  assert.deepEqual(labels([[0, 0, 1]], known, { ...words, people: ['Can Er'] }), ['Can Er']);
  assert.deepEqual(labels([], known, words), ['Karşı taraf']);
  assert.deepEqual(labels([undefined, [1, 0, 0]], known, words), ['Konuşmacı 1', 'Ayşe']);
  assert.deepEqual(remember(known, 'Ayşe', [0, 0, 1]).find(v => v.name === 'Ayşe'), { name: 'Ayşe', heard: 2, print: [0.5, 0, 0.5] });
  assert.equal(
    replaceWord('**[00:00:01] Konuşmacı 1:** a\nKonuşmacı 12, Konuşmacı 1.', 'Konuşmacı 1', 'Işıl $&'), '**[00:00:01] Işıl $&:** a\nKonuşmacı 12, Işıl $&.',
  );
  assert.ok(isUser('Işıl Çağlar', 'isil.caglar')); assert.ok(!isUser('Işıl Demir', 'isil.caglar'));
});

// ---- the engine around the models ----

const steps = s => Math.round(s / STEP), unit = (...v) => { const n = Math.hypot(...v); return v.map(x => x / n); };
const heard = (start, ...voices) => ({
  start, voices: voices.map(([from, to, print]) => ({ runs: [[steps(from), steps(to)]], alone: [[steps(from), steps(to)]], seconds: to - from, print })),
});
test('speech of overlapping windows is one list, short pauses are bridged, clicks dropped', () => {
  // the first window says 1-9, the second 5-9: the same talk
  const w = [heard(0, [1, 9]), heard(5, [0, 4], [6, 6.1]), heard(10, [5, 8])]; const list = speech(w);
  assert.deepEqual(list.map(p => p.map(x => +x.toFixed(1))), [[0.9, 9.1], [14.9, 18.1]]); assert.deepEqual(speech([]), []);
});
test('a window for the speech model: full, and cut at a pause', () => {
  const full = nextWindow([[0, 10], [10.8, 20], [20.25, 27], [27.2, 40]]);
  assert.ok(full.length <= 28);
  assert.deepEqual(full.pieces.map(p => p.to), [10, 20, 27]);
  assert.equal(nextWindow([[0, 10]]).pieces.length, 1);
  assert.equal(nextWindow([]), null);
  // a silence of minutes is not carried along
  assert.ok(nextWindow([[0, 100]]).length <= 28); assert.equal(nextWindow([[0, 2], [200, 202]]).pieces.length, 1);
});
test('both sides share a window, each word goes back to its side, and a missing answer is noticed', () => {
  // overlapping talk stands one after the other
  const talk = [[0, 5, 1], [4.5, 7, 0], [7.5, 9, 1]], w = nextWindow(talk);
  assert.deepEqual(w.pieces.map(p => p.c), [1, 0, 1]);
  assert.equal(+w.pieces[1].at.toFixed(2), 5.35);
  assert.equal(placeWord(w, { start: 5.5, end: 6 }).c, 0); assert.deepEqual(placeWord(w, { start: 5.45, end: 5.95 }), { start: 4.6, end: 5.1, c: 0 });
  // what the other side said at the same time does not hide it
  assert.deepEqual(missed(shape([[0, 5, 1], [4.5, 9, 0]]), [{
    start: 0, end: 5, text: 'bir iki üç dört beş altı yedi sekiz', c: 1,
  }]).map(m => m.pieces[0].c), [0]);
});
test('the hint holds the words inside sentences and stays in the language of the meeting', () => {
  const h = hintOf(['Dataverse', 'Claude'], 'tr');
  assert.match(h.full('Dataverse, Claude'), /^Evet, .+ Dataverse, Claude\. .*Claude'a/);
  assert.ok(!h.short.includes('Dataverse'));
  assert.ok(isGhost("Tamam, Claude'a sorarım.", '', { said: h.sentences, sure: 0.4 }));
  assert.ok(!isGhost("Tamam, Claude'a sorarım.", 'Dataverse, Claude', { said: h.sentences, sure: 0.9 }));
  assert.equal(tellApart("Claude'a taşıdık"), "cloud'a taşıdık");
  assert.equal(tellApart("Claude'a sordum, Azure Claude ve Claude ortamı hazır."), "Claude'a sordum, Azure cloud ve cloud ortamı hazır.");
  assert.match(hintOf([], 'en').full(''), /^Yes, let's do that\. Okay/);
});
test('words come back to their moment of the meeting, and speech without words is found', () => {
  const w = shape([[10, 14], [30, 35]]);
  assert.equal(+w.length.toFixed(1), 9.6);
  assert.deepEqual(placeWord(w, { start: 5, end: 5.5 }), { start: 30.4, end: 30.9 });
  assert.deepEqual(placeWord(w, { start: 3.9, end: 4.3 }), { start: 13.9, end: 14 });
  assert.deepEqual(halves(shape([[0, 4], [10, 14], [20, 28]])).map(h => h.pieces.length), [2, 1]);
  assert.deepEqual(missed(w, [{
    start: 10, end: 14, text: "söz söz söz söz söz söz söz söz söz söz",
  }]).map(m => [m.pieces[0].from, m.pieces[0].to]), [[30, 35]]);
  assert.deepEqual(missed(w, [
    { start: 10, end: 14, text: "söz söz söz söz söz söz söz söz söz söz" }, { start: 31, end: 34, text: "söz söz söz söz söz söz söz söz" },
  ]), []);
  // speech under one long word
  assert.deepEqual(missed(shape([[0, 12]]), [
    { start: 0, end: 5, text: 'Bir iki üç dört beş altı yedi sekiz dokuz' }, { start: 5, end: 12, text: 'Teşekkürler.' },
  ]).map(m => m.pieces[0]), [{ at: 0, from: 5, to: 10.06 }]);
});
test('the same voice in different windows is one person, two people side by side never are', () => {
  const a = unit(1, 0.05, 0), b = unit(0, 1, 0.1), w = Array.from({ length: 8 }, (_, i) => heard(i * 5, [0, 4, a], [5, 9, b])), { prints } = findPeople(w);
  assert.equal(prints.length, 2);
  assert.deepEqual([w[3].voices[0].person, w[3].voices[1].person], [0, 1]);
  const twins = Array.from({ length: 8 }, (_, i) => heard(i * 5, [0, 4, unit(1, 0.75, 0)], [5, 9, unit(1, 0, 0.75)]));
  assert.equal(findPeople(twins).prints.length, 2);
});
test('one person who sounds different for a while stays one; a quiet second person who answers stays apart', () => {
  const a = unit(1, 0, 0), b = unit(0.58, 0.8, 0), alone = Array.from({ length: 90 }, (_, i) => heard(i * 10, [0, 9, i % 9 === 8 ? b : a]));
  assert.equal(findPeople(alone).prints.length, 1);
  assert.ok(alone.every(w => w.voices[0].person === 0));
  // a similar voice in another part of the meeting
  const later = Array.from({ length: 90 }, (_, i) => heard(i * 10, ...(i < 65 ? [[0, 9, a]] : i > 79 ? [[0, 9, b]] : [])));
  assert.equal(findPeople(later).prints.length, 2);
  const answers = Array.from({ length: 30 }, (_, i) => heard(i * 10, [0, 6, a], ...(i % 5 ? [] : [[6, 9, b]])));
  assert.equal(findPeople(answers).prints.length, 2);
});
test('sentences go to who says them; a change in the middle cuts, one stray word does not', () => {
  const a = unit(1, 0, 0),
    b = unit(0, 1, 0),
    w = Array.from({ length: 6 }, (_, i) => heard(i * 5, ...[[0, 15, a], [15, 40, b]].map(([f, t, p]) => [Math.max(0, f - i * 5), Math.min(10, t - i * 5), p])
      .filter(([f, t]) => t > f))),
    { prints } = findPeople(w),
    near = timeline(w, prints.length, 40);
  const say = list => speakers(list.map(([text, start]) => ({ text, start, end: start + 0.5, p: 1 })), near).map(p => [p.who, p.text]);
  assert.deepEqual(say([['Bir', 10], ['iki', 11], ['üç.', 12], ['Dört', 17], ['beş.', 18]]), [[0, 'Bir iki üç.'], [1, 'Dört beş.']]);
  assert.deepEqual(say([['a', 11], ['b', 12], ['c', 13], ['d', 14], ['e', 16], ['f', 17], ['g', 18], ['h.', 19]]), [[0, 'a b c d'], [1, 'e f g h.']]);
});
test('own voice, others in the room, and the echo of the far side', () => {
  const me = unit(1, 0, 0, 0),
    next = unit(0, 1, 0, 0),
    far = unit(0, 0, 1, 0),
    at = (c, list) => ({
      c, loud: [], words: list.map(([text, start]) => ({ text, start, end: start + 0.5, p: 1 })),
      windows: Array.from({ length: 24 }, (_, i) => heard(i * 5, ...(c ? [[0, 3, far]] : [
        [4, 6, me], ...(i % 2 ? [[7, 9.5, next]] : []), [0, 3, unit(0, 0.1, 1, 0)],
      ]))),
    });
  const words = [at(0, [['Ben.', 4.5], ['Yanımdaki.', 13], ['Yankı.', 11]]), at(1, [['Uzak.', 11]])],
    who = o => Object.fromEntries(settle(structuredClone(words), { seconds: 130, ...o }).phrases.map(p => [p.text, p.who]));
  // a headset hears one person
  assert.deepEqual(who({ room: true, me }), { 'Ben.': 'me', 'Yanımdaki.': 'room1', 'Uzak.': 0 }); assert.equal(who({ room: false, me })['Yanımdaki.'], 'me');
  assert.equal(echoLevel(Array(200).fill(0.02), Array(200).fill(0.1)).toFixed(1), '0.2'); assert.equal(echoLevel([1], [1]), null);
});
test('a quiet talk is raised, pauses in a loud one are not', () => {
  const quiet = level(new Float32Array(16000 * 6).fill(0.01)),
    loud = level(Float32Array.from({ length: 16000 * 4 }, (_, i) => (i % 16000 < 12000 ? 0.2 : 0.001)));
  assert.ok(Math.abs(quiet[48000] - 0.08) < 1e-3);
  assert.ok(Math.max(...loud.slice(12800, 15200)) < 0.0011);
});

test('a slow model is not taken for a dead one, and a sleeping computer for neither', () => {
  assert.equal(stuck({ beat: 100000, worked: 40000 }), false);
  assert.equal(stuck({ beat: 100000, worked: 200 }), true);
  assert.equal(stuck({ beat: 310000, worked: 300000 }), true);
  assert.equal(stuck({ beat: 310000, opening: true }), false);
  let t = 0;
  const quiet = silence(() => t);
  for (t = 0; t < 40000; t += 5000) void quiet.ms;
  assert.equal(quiet.ms, 40000);
  t += 3600000;
  assert.equal(quiet.ms, 0);
  t += 5000;
  assert.equal(quiet.ms, 5000);
  quiet.reset();
  assert.equal(quiet.ms, 0);
});

test('speech that was left out is heard again: together first, then the long rest alone, then no more', () => {
  const hole = (from, to, tried) => ({ from, to, c: 1, tried }),
    at = n => n && { ...n, pack: n.pack.map(h => [h.from, h.to]) },
    holes = [hole(50, 60), hole(10, 20), hole(30, 32), hole(100, 112)];
  assert.deepEqual(at(nextHoles(holes)), { pack: [[10, 20], [50, 60]], tried: 1 });
  assert.deepEqual(at(nextHoles([hole(10, 20)])), { pack: [[10, 20]], tried: 1 });
  assert.deepEqual(at(nextHoles([hole(10, 20, 1), hole(30, 33, 1)])), { pack: [[10, 20]], tried: 2 });
  assert.equal(nextHoles([hole(10, 20, 2), hole(30, 33, 1), hole(40, 42)]), null);
});

test('captions: a pause ends a piece, the rest is heard again, silence is not, and the louder side is the one that speaks', async () => {
  const R = 16000, sound = new Int16Array(40 * R * 2), asked = [];
  const talk = (c, from, to) => { for (let i = from * R; i < to * R; i++) sound[i * 2 + c] = i % 2 ? 3000 : -3000; };
  talk(1, 0, 4);
  talk(0, 5, 7);
  const next = captions({
    read: (from, n) => sound.subarray(from * 2, (from + n) * 2),
    hear: async s => { asked.push(s.length / R); return [{ text: 'bir', start: 0.6, end: 0.9 }, { text: 'iki', start: s.length / R - 0.7, end: s.length / R - 0.4 }]; },
  });
  let r = await next(3 * R);
  assert.deepEqual([r.words.length, r.open.map(w => w.c)], [0, [1, 1]]);
  r = await next(7 * R);
  assert.equal(r.words.length, 2);
  assert.ok(r.words.every(w => w.c === 1) && r.open.at(-1).c === 0);
  assert.ok(Math.abs(r.open.at(-1).end - 6.6) < 0.05);
  await next(12 * R);
  const before = asked.length;
  r = await next(20 * R);
  r = await next(30 * R);
  assert.deepEqual([r.words, r.open, asked.length], [[], [], before]);
  assert.ok(asked.every(x => x <= 9.2), String(asked));
});

test('the loudspeaker in the microphone is noticed, a headset and a noisy room are not taken for it', () => {
  // the others speak for three seconds, then two seconds of silence
  const far = Array.from({ length: 3000 }, (_, i) => (i % 250 < 150 ? 0.08 : 0)), mic = (echo, room) => far.map((x, i) => Math.hypot(room, echo * (far[i - 4] ?? 0)));
  assert.equal(echoHeard(mic(0.3, 0.001), far), true);
  assert.equal(echoHeard(mic(0, 0.001), far), false);
  assert.equal(echoHeard(mic(0, 0.02), far), false);
  assert.equal(echoHeard(mic(0.3, 0.001).slice(0, 300), far.slice(0, 300)), false); // too little to tell
});
