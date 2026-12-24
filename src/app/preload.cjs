const { contextBridge, ipcRenderer, webUtils } = require('electron');
const send = channel => data => ipcRenderer.send(channel, data);
contextBridge.exposeInMainWorld('api', {
  on: (channel, fn) => { if (['state', 'visible', 'progress', 'ask', 'ask:name', 'rec:start', 'rec:stop', 'rec:switch', 'menu', 'level', 'listen', 'go', 'live', 'sound', 'release', 'rec:blind'].includes(channel)) ipcRenderer.on(channel, (_, data) => fn(data)); },
  ready: send('ready'), set: send('settings'), pickFolder: () => ipcRenderer.send('folder:pick'), openFolder: () => ipcRenderer.send('folder:open'),
  texts: id => ipcRenderer.invoke('texts', id), show: send('show'), copy: send('copy'), retry: send('retry'), rename: send('rename'), change: what => ipcRenderer.invoke('change', what), undo: id => ipcRenderer.invoke('undo', { id }), again: what => ipcRenderer.invoke('again', what), draft: what => ipcRenderer.invoke('draft', what), claude: id => ipcRenderer.invoke('claude', { id }), claudeConnect: () => ipcRenderer.invoke('claude:connect'), claudeLook: () => ipcRenderer.invoke('claude:look'), forgetVoices: () => ipcRenderer.send('voices:forget'),
  ask: () => ipcRenderer.send('ask:open'), answer: send('ask:answer'), resize: send('ask:height'), stop: () => ipcRenderer.send('stop'),
  source: kind => ipcRenderer.invoke('rec:source', kind), chunk: send('rec:chunk'), sound: send('rec:sound'),
  mic: send('mic'), level: send('level'), menu: send('menu:do'), menuHeight: send('menu:height'),
  addBegin: (file, seconds) => ipcRenderer.invoke('import:begin', { file: webUtils.getPathForFile(file), seconds, ended: file.lastModified }), addSound: data => ipcRenderer.invoke('import:sound', data), addEnd: failed => ipcRenderer.invoke('import:end', failed),
  readSound: range => ipcRenderer.invoke('sound:read', range), writeSound: piece => ipcRenderer.invoke('sound:write', piece), soundDone: send('sound:done'), soundProgress: send('sound:progress'),
  strain: () => ipcRenderer.send('rec:strain'), pictureEnded: send('rec:ended'), battery: send('battery'),
  started: send('rec:started'), finished: send('rec:finished'), warn: send('rec:warn'),
});
