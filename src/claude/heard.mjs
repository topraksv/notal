// Whether a corrected sentence is one that was said. Two speech models heard the meeting; Claude may choose between them and repair a word, not write.
// So the whole sentence has to sound like one of the two, and every word of it like the word that stands in its place there. Used by the extension, which
// tells Claude what was refused, and by the app, which trusts no file.
export const words = s => String(s ?? '').toLocaleLowerCase('tr').replaceAll('i̇', 'i').replace(/n['’]t(?!\p{L})/gu, 'n not').match(/[\p{L}\p{N}]+/gu) ?? [];
// letters that speech recognition mixes up count as one; h, y and ğ are often swallowed
const SAME = { v: 'w', ı: 'i', u: 'i', ü: 'i', a: 'e', o: 'ö', b: 'p', d: 't', j: 'c', ç: 'c', ş: 's', z: 's', q: 'k', g: 'k', y: '', h: '', ğ: '' };
const sound = word => word.replace(/\p{L}/gu, l => SAME[l] ?? l);

const NUMBER = [
  /^(\d+)/, /^(sıfır|iki|üç|beş|altı|yedi|sekiz|dokuz|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|milyon|milyar|yarım)/, /^(bin)(?:i|e|in|de|den|er|lerce|lik|inci.*)?$/, /^(dör[td])/, /^(buçu[kğ])/,
  /^(bir)(?:i|ine|ini|inde|inden|inci.*)$/, /^(on)(?:unc.*|ar)?$/,
  /^(zero|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand|million|half)$/,
];
const numberOf = w => NUMBER.map(r => r.exec(w)?.[1].replace(/d$/, 't').replace(/ğ$/, 'k')).find(Boolean) ?? '';
const NOT = /^(?:değil.*|yok.*|hayır|not?|never|cannot)$|m[ae](?:d[ıi]|d[ae]n$|m[ıi]ş|m$|m[ae][kl]|z|y[ıiae]|s[ıi]n)|m[ıiuü]yor|\p{L}{3}s[ıiuü]z/u;
const numbers = list => list.map(numberOf).filter(Boolean).sort().join(' '), denied = list => list.filter(w => NOT.test(w)).length;

// Lays the letters of two word lists over each other.
// -> { apart: letters to change in all, words: for every word of a { cost: letters to change in it, at: the words of b in its place }, left: for every word
// of b the share of its letters that has nothing in a }
function lay(a, b) {
  const letters = list => list.flatMap((w, i) => [...sound(w)].map(l => [l, i])), x = letters(a), y = letters(b), wide = y.length + 1;
  const d = new Uint16Array((x.length + 1) * wide);
  for (let i = 0; i <= x.length; i++) for (let j = 0; j <= y.length; j++) {
    const k = i * wide + j;
    d[k] = !i ? j : !j ? i : Math.min(d[k - wide - 1] + (x[i - 1][0] === y[j - 1][0] ? 0 : 1), d[k - wide] + 1, d[k - 1] + 1);
  }
  const own = a.map(() => ({ cost: 0, at: new Set() })), free = b.map(w => [...sound(w)].length), size = [...free];
  let last = -1; // the word of a that the letter after this one belongs to
  for (let i = x.length, j = y.length; i || j;) {
    const k = i * wide + j, same = i && j && x[i - 1][0] === y[j - 1][0];
    if (i && j && d[k] === d[k - wide - 1] + (same ? 0 : 1)) {
      last = x[--i][1];
      const at = y[--j][1];
      if (same) { own[last].at.add(at); free[at]--; } else { own[last].cost++; free[at] -= 0.5; }
    } else if (i && d[k] === d[k - wide] + 1) own[last = x[--i][1]].cost++;
    else { j--; if (i && x[i - 1][1] === last) own[last].cost++; } // a letter left out within a word
  }
  return { apart: d.at(-1), words: own, left: free.map((n, i) => (size[i] ? n / size[i] : 0)) };
}

const NEAR = 0.2, WORD = 0.35, NAME = 0.6; // how far the sentence, a word of it and a listed name may be from what was heard, as a share of their letters
const long = list => list.reduce((n, w) => n + sound(w).length, 0);

// line: { text, first, other, hand } as src/main/corrections.mjs makes it. What was heard is its first wording, so that corrections of corrections do not drift
// away. terms: names the user has listed. Returns null, or why it is refused.
export function refused(text, { text: old, first = old, other = '', hand = false }, terms = '') {
  if (hand) return 'the user wrote this line';
  if (text.length > 2 * Math.max(first.length, other.length) + 20) return 'it does not sound like what was heard';
  const now = words(text), heard = [first, other].map(words).filter(l => l.length);
  if (!now.length) return 'a line cannot be emptied';
  const laid = heard.map(l => lay(now, l));
  if (!heard.some((l, i) => laid[i].apart <= Math.max(NEAR * Math.max(long(now), long(l)), 1))) return 'it does not sound like what was heard';
  if (!heard.some(l => numbers(l) === numbers(now))) return 'neither model heard this number';
  if (!heard.some(l => denied(l) === denied(now))) return 'it turns a yes into a no, or a no into a yes';
  const names = new Set(words(terms));
  const strange = now.find((w, k) => !heard.some((l, i) => {
    const { cost, at } = laid[i].words[k], there = [...at].map(n => l[n]), size = sound(w).length;
    return there.includes(w) || (cost <= Math.max((names.has(w) ? NAME : WORD) * size, 1) && (there.length || !size)
      && numberOf(w) === numberOf(there.find(numberOf) ?? '') && NOT.test(w) === there.some(t => NOT.test(t)));
  }));
  if (strange) return `nobody heard "${strange}" there`;
  // a word that both have heard does not disappear
  const [own, second] = heard, both = second ? lay(second, own).left : null;
  const gone = own?.find((w, k) => sound(w).length > 3 && laid[0].left[k] > 0.6 && !now.includes(w) && !(both?.[k] > 0.4));
  return gone ? `"${gone}" is missing, and it was heard` : null;
}
