const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aios', Object.freeze({
  snapshot: forceRelease => ipcRenderer.invoke('aios:snapshot', forceRelease === true),
  chooseDirectory: () => ipcRenderer.invoke('aios:choose-directory'),
  saveRoots: roots => ipcRenderer.invoke('aios:save-roots', roots),
  openClaude: directory => ipcRenderer.invoke('aios:open-claude', directory),
  updateCompanion: directory => ipcRenderer.invoke('aios:open-claude', directory, 'update')
}));
