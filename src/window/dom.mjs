// The few things every page does with its elements.
export const $ = id => document.getElementById(id);

export const make = (tag, props = {}, ...kids) => {
  const { data, role, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  if (role) e.setAttribute('role', role);
  if (data) Object.assign(e.dataset, data);
  e.append(...kids.filter(k => k !== null && k !== undefined));
  return e;
};

// Only when it changed: a screen reader reads a status again whenever it is written.
export const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };

const SVG = 'http://www.w3.org/2000/svg';
export const svg = (name, set = {}) => {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(set)) e.setAttribute(k, v);
  return e;
};
// A label is an element, so that the button can centre it by its letters.
export const button = (text, onclick, more = '') => make('button', { type: 'button', className: `k-button ${more}`, onclick }, make('span', { textContent: text }));

// How far something is, 0 to 1, for the eye and for a screen reader. label: the id of the text that says what it is.
export const share = (e, value) => { e.style.setProperty('--k-value', value); e.ariaValueNow = Math.round(value * 100); };
export const meter = (value, id = '', label = '') => {
  const e = make('i', { className: 'k-progress', id, role: 'progressbar' });
  if (label) e.setAttribute('aria-labelledby', label);
  share(e, value);
  return e;
};
export const icon = name => { const e = svg('svg'); e.append(svg('use', { href: `#i-${name}` })); return e; };

// What all three windows wear from the settings. The scheme is not here: the main process and paint() decide it.
export const wear = ({ lang, motion, palette, flat }) => {
  const root = document.documentElement;
  root.lang = lang;
  root.dataset.palette = palette;
  root.toggleAttribute('data-still', !motion);
  root.toggleAttribute('data-flat', flat);
};
