// preload.js
// Ponte segura entre o processo de renderização (script.js) e o processo
// principal (main.js). Com contextIsolation habilitado, o renderer NÃO tem
// acesso direto a `fs`, `ipcRenderer` etc. — só ao que expomos aqui.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  saveCharacter: (name, data) => ipcRenderer.invoke('character:save', name, data),
  loadCharacter: (name) => ipcRenderer.invoke('character:load', name),
  listCharacters: () => ipcRenderer.invoke('character:list'),
  deleteCharacter: (name) => ipcRenderer.invoke('character:delete', name),
  // Devolve o mesmo "slug" de nome de arquivo que o processo principal usa
  // para salvar/carregar/excluir uma ficha (acentos e espaços removidos).
  // Usado por persistence.js para que CHARACTER_SLUG no renderer sempre
  // corresponda exatamente ao nome do arquivo em disco.
  slugForCharacter: (name) => ipcRenderer.invoke('character:slug', name),
  // Confirmação de saída com dados não salvos: o processo principal pede
  // confirmação antes de fechar de fato a janela (ver main.js "close").
  onRequestClose: (callback) => ipcRenderer.on('app:request-close', callback),
  confirmClose: (shouldClose) => ipcRenderer.send('app:confirm-close', shouldClose),
  // Exportar PDF (impressão nativa do Electron, sem lib externa).
  exportCharacterPdf: (name) => ipcRenderer.invoke('character:exportPdf', name),
  // Backup automático em pasta escolhida pelo usuário.
  getBackupFolder: () => ipcRenderer.invoke('backup:getFolder'),
  chooseBackupFolder: () => ipcRenderer.invoke('backup:chooseFolder'),
  clearBackupFolder: () => ipcRenderer.invoke('backup:clearFolder'),
  // Livro de regras em PDF (caminho permanece isolado no processo principal).
  getBookInfo: () => ipcRenderer.invoke('book:getInfo'),
  chooseBookPdf: () => ipcRenderer.invoke('book:choose'),
  clearBookPdf: () => ipcRenderer.invoke('book:clear'),
  setBookOffset: (offset) => ipcRenderer.invoke('book:setOffset', offset),
  openBookPage: (page) => ipcRenderer.invoke('book:open', page),
  previewBookPage: (pdfPage) => ipcRenderer.invoke('book:previewPage', pdfPage),
  scanBookSpells: (range) => ipcRenderer.invoke('book:scanSpells', range),
  cancelBookScan: () => ipcRenderer.invoke('book:cancelScan'),
  onBookScanProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('book:scanProgress', listener);
    return () => ipcRenderer.removeListener('book:scanProgress', listener);
  },
});
