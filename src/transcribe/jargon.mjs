// What the speech model reads before it listens. It takes over the spelling, the language and the style of this text, so the words of the meeting stand in
// it the way
// people say them. A bare list is not enough: with "Claude" in a list the model still wrote "Cloud", with "Claude'a sorarım" it wrote "Claude" in every
// place that was tried.
const SAID = {
  tr: { 'use case': 'Üç tane use case var.', Copilot: 'Copilot da yapıyor bunu.', GitHub: "GitHub'a pushladım.", Claude: "Tamam, Claude'a sorarım." },
  en: { 'use case': 'We have three use cases.', Copilot: 'Copilot can do that.', GitHub: 'I pushed it to GitHub.', Claude: "Okay, I'll ask Claude." },
};
const PLAIN = { tr: ['Evet, öyle yapalım.', 'Tamam, ben bakarım.'], en: ["Yes, let's do that.", "Okay, I'll take care of it."] };

// names: the words of the settings and of this meeting. full: a sentence, the list, the other sentences. short: the sentences alone, for a window in which
// the model lost itself in the list.
export function hintOf(names, language) {
  const said = Object.entries(SAID[language] ?? SAID.tr).filter(([name]) => names.includes(name)).map(([, text]) => text),
    [first, last] = PLAIN[language] ?? PLAIN.tr,
    sentences = [first, ...(said.length ? said : [last])];
  return { sentences, short: sentences.join(' '), full: list => [first, ...(list ? [`${list}.`] : []), ...sentences.slice(1)].join(' ') };
}

// In Turkish talk "cloud" and "Claude" sound the same, and a model that expects one never writes the other. The word beside it tells.
const AFTER = /(?<!\p{L})Claude(?=\s+(?:ortam|sunucu|servis|altyapı|mimari|sağlayıcı|tabanlı|maliyet|geçiş|depolama|environment|server|provider|migration|connector|storage|native|infrastructure|hosting|flow))/giu;
const BEFORE = /(?<=(?<!\p{L})(?:azure|aws|google|oracle|ibm|hibrit|private|public|hybrid|multi)[\s-]+)Claude(?!\p{L})/giu;
const MOVED = /(?<!\p{L})Claude(?=['’](?:a|da|dan)\s+(?:taşı|barın|migrate|host|yedekle))/giu; // "cloud'a taşıdık"
export const tellApart = text => text.replace(AFTER, 'cloud').replace(BEFORE, 'cloud').replace(MOVED, 'cloud');
