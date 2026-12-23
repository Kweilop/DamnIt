const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('damnit', {
  save: o => ipcRenderer.invoke('save', o),
  open: o => ipcRenderer.invoke('open', o),
  autosave: d => ipcRenderer.invoke('autosave', d),
  readAutosave: () => ipcRenderer.invoke('autosave-read'),
  clearAutosave: () => ipcRenderer.invoke('autosave-clear'),
  dirty: d => ipcRenderer.send('dirty', d),
  title: t => ipcRenderer.send('title', t),
  quit: () => ipcRenderer.send('quit'),
  onSaveAndQuit: f => ipcRenderer.on('save-and-quit', () => f()),
});
