// Secure bridge between renderer and main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nebula', {
  getApiBase: () => ipcRenderer.invoke('app:getApiBase'),
  openDirectory: () => ipcRenderer.invoke('dialog:openDirectory')
});
