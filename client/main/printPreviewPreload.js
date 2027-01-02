const { contextBridge, ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const printBtn = document.getElementById('sf-print-btn');
  const closeBtn = document.getElementById('sf-close-btn');

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      ipcRenderer.send('print-preview:print');
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      ipcRenderer.send('print-preview:close');
    });
  }
});

contextBridge.exposeInMainWorld('printPreview', {
  print: () => ipcRenderer.send('print-preview:print'),
  close: () => ipcRenderer.send('print-preview:close'),
});
