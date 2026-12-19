const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aios', Object.freeze({
  initialTheme: process.argv.includes('--aios-theme=light') ? 'light' : 'dark',
  saveTheme: theme => ipcRenderer.invoke('aios:save-theme', theme),
  saveTool: tool => ipcRenderer.invoke('aios:save-tool', tool),
  snapshot: forceRelease => ipcRenderer.invoke('aios:snapshot', forceRelease === true),
  chooseDirectory: () => ipcRenderer.invoke('aios:choose-directory'),
  saveRoots: roots => ipcRenderer.invoke('aios:save-roots', roots),
  renameAgent: (directory, name) => ipcRenderer.invoke('aios:rename-agent', directory, name),
  openClaude: directory => ipcRenderer.invoke('aios:open-claude', directory),
  createCompanion: (root, folderName, displayName) => ipcRenderer.invoke('aios:create-companion', root, folderName, displayName),
  startNewCompanion: (directory, version) => ipcRenderer.invoke('aios:open-claude', directory, 'create', version),
  updateCompanion: directory => ipcRenderer.invoke('aios:open-claude', directory, 'update'),
  changeDelegation: (directory, change) => ipcRenderer.invoke('aios:open-claude', directory, 'delegation', change),
  openTeamChannel: (directory, members) => ipcRenderer.invoke('aios:open-claude', directory, 'team-channel', { members }),
  openMemberChannel: (directory, coordinator) => ipcRenderer.invoke('aios:open-claude', directory, 'member-channel', { coordinator }),
  copyInstructions: (directory, kind) => ipcRenderer.invoke('aios:copy-instructions', directory, kind),
  prepareAgentDeletion: directory => ipcRenderer.invoke('aios:delete-agent', 'prepare', directory),
  deleteAgent: (directory, token, folder, code) => ipcRenderer.invoke('aios:delete-agent', 'confirm', directory, token, folder, code),
  setPilotMaintenance: (pilot, members, status, kind) => ipcRenderer.invoke('aios:pilot-maintenance', pilot, members, status, kind),
  previewDecision: (directory, key, revision) => ipcRenderer.invoke('aios:preview-decision', directory, key, revision),
  acceptDecision: (directory, key, revision) => ipcRenderer.invoke('aios:accept-decision', directory, key, revision),
  previewDecisionTransmission: (directory, key, revision) => ipcRenderer.invoke('aios:preview-decision-transmission', directory, key, revision),
  transmitDecision: (directory, key, revision) => ipcRenderer.invoke('aios:transmit-decision', directory, key, revision),
  transmitDecisions: (directory, items) => ipcRenderer.invoke('aios:transmit-decisions', directory, items),
  prepareDecisionReply: (directory, key, revision) => ipcRenderer.invoke('aios:prepare-decision-reply', directory, key, revision),
  sendTransmission: (kind, sessionId, directory, ref) => ipcRenderer.invoke('aios:send-transmission', kind, sessionId, directory, ref),
  terminalState: id => ipcRenderer.invoke('aios:terminal-state', id),
  previewHealthRepair: (directory, id) => ipcRenderer.invoke('aios:health-repair', 'preview', directory, id),
  recordDoctorAgreement: (directory, text) => ipcRenderer.invoke('aios:doctor-agreement', directory, text),
  startHealthRepair: (directory, id, revision) => ipcRenderer.invoke('aios:health-repair', 'start', directory, id, revision),
  copyHealthRepair: (directory, id, revision) => ipcRenderer.invoke('aios:health-repair', 'copy', directory, id, revision),
  previewMistakeProposal: (directory, sourceId) => ipcRenderer.invoke('aios:mistake-proposal', 'preview', directory, sourceId),
  startMistakeProposal: (directory, sourceId, revision) => ipcRenderer.invoke('aios:mistake-proposal', 'start', directory, sourceId, revision),
  copyMistakeProposal: (directory, sourceId, revision) => ipcRenderer.invoke('aios:mistake-proposal', 'copy', directory, sourceId, revision),
  terminalInput: (id, data) => ipcRenderer.invoke('aios:terminal-input', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.invoke('aios:terminal-resize', id, cols, rows),
  terminalStop: id => ipcRenderer.invoke('aios:terminal-stop', id),
  onTerminalEvent: callback => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('aios:terminal-event', listener);
    return () => ipcRenderer.removeListener('aios:terminal-event', listener);
  }
}));
