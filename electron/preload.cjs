const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPdf', {
  onOpenPdf: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('open-pdf-file', handler);
    return () => ipcRenderer.removeListener('open-pdf-file', handler);
  },
  signalReady: () => {
    ipcRenderer.send('renderer-ready');
  },
});
