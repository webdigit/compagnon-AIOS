const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aios', Object.freeze({
  initialTheme: process.argv.includes('--aios-theme=light') ? 'light' : 'dark',
  saveTheme: theme => ipcRenderer.invoke('aios:save-theme', theme),
  saveTool: tool => ipcRenderer.invoke('aios:save-tool', tool),
  snapshot: forceRelease => ipcRenderer.invoke('aios:snapshot', forceRelease === true),
  chooseDirectory: () => ipcRenderer.invoke('aios:choose-directory'),
  saveRoots: roots => ipcRenderer.invoke('aios:save-roots', roots),
  openClaude: directory => ipcRenderer.invoke('aios:open-claude', directory),
  updateCompanion: directory => ipcRenderer.invoke('aios:open-claude', directory, 'update'),
  previewDecision: (directory, key, revision) => ipcRenderer.invoke('aios:preview-decision', directory, key, revision),
  acceptDecision: (directory, key, revision) => ipcRenderer.invoke('aios:accept-decision', directory, key, revision),
  terminalState: id => ipcRenderer.invoke('aios:terminal-state', id),
  terminalInput: (id, data) => ipcRenderer.invoke('aios:terminal-input', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.invoke('aios:terminal-resize', id, cols, rows),
  terminalStop: id => ipcRenderer.invoke('aios:terminal-stop', id),
  onTerminalEvent: callback => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('aios:terminal-event', listener);
    return () => ipcRenderer.removeListener('aios:terminal-event', listener);
  }
}));
