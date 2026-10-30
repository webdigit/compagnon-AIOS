const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aios', Object.freeze({ snapshot: () => ipcRenderer.invoke('aios:snapshot') }));
