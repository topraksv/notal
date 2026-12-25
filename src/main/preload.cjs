const { contextBridge, ipcRenderer, webUtils } = require('electron');

const HEARD = [
  'state', 'visible', 'progress', 'live', 'spoken', 'listen', 'level', 'go', 'release', 'sound', 'menu', 'ask', 'ask:name',
  'rec:start', 'rec:stop', 'rec:switch', 'rec:blind',
];
const send = channel => data => ipcRenderer.send(channel, data);
const tell = channel => () => ipcRenderer.send(channel);
const ask = channel => data => ipcRenderer.invoke(channel, data);

contextBridge.exposeInMainWorld('api', {
  on: (channel, fn) => { if (HEARD.includes(channel)) ipcRenderer.on(channel, (_, data) => fn(data)); },
  ready: tell('ready'),
  battery: send('battery'),

  // settings
  set: send('settings'),
  pickFolder: tell('folder:pick'),
  openFolder: tell('folder:open'),
  forgetVoices: tell('voices:forget'),
  claude: id => ipcRenderer.invoke('claude', { id }),
  claudeConnect: ask('claude:connect'),
  claudeLook: ask('claude:look'),

  // one recording
  texts: ask('texts'),
  change: ask('change'),
  undo: id => ipcRenderer.invoke('undo', { id }),
  again: ask('again'),
  remove: id => ipcRenderer.invoke('delete', { id }),
  draft: ask('draft'),
  retry: send('retry'),
  rename: send('rename'),
  show: send('show'),
  copy: send('copy'),

  // the question before a recording, and the menu at the notification area
  ask: tell('ask:open'),
  answer: send('ask:answer'),
  resize: send('ask:height'),
  menu: send('menu:do'),
  menuHeight: send('menu:height'),
  level: send('level'),

  // the running recording
  source: ask('rec:source'),
  started: send('rec:started'),
  chunk: send('rec:chunk'),
  sound: send('rec:sound'),
  mic: send('mic'),
  warn: send('rec:warn'),
  strain: tell('rec:strain'),
  pictureEnded: send('rec:ended'),
  stop: tell('stop'),
  finished: send('rec:finished'),

  // a file from elsewhere, and the sound of a recording
  addBegin: (file, seconds) => ipcRenderer.invoke('import:begin', { file: webUtils.getPathForFile(file), seconds, ended: file.lastModified }),
  addSound: ask('import:sound'),
  addEnd: ask('import:end'),
  readSound: ask('sound:read'),
  writeSound: ask('sound:write'),
  soundDone: send('sound:done'),
  soundProgress: send('sound:progress'),
});
