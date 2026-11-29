const { app, BrowserWindow, ipcMain, protocol, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// ---------- Autoupdate (electron-updater) ----------
// Só é útil em builds empacotados e publicadas (ver "build.publish" em
// package.json); em desenvolvimento (`npm start`) fica sem efeito. O require
// é protegido por try/catch para o app continuar funcionando mesmo que o
// pacote não esteja instalado (ex.: builds antigas geradas antes desta função
// existir, ou node_modules removido para reduzir o tamanho do repositório).
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (err) {
  console.warn('electron-updater não disponível; autoupdate desativado.', err.message);
}

function initAutoUpdate() {
  if (!autoUpdater || !app.isPackaged) return;

  // O feed de publish (package.json -> build.publish) só é válido depois que
  // "owner" for trocado do placeholder para o usuário/organização real do
  // GitHub. Sem essa checagem, todo boot do app empacotado tentava consultar
  // um repositório inexistente e falhava silenciosamente (só no console).
  const owner = require('./package.json').build?.publish?.[0]?.owner;
  if (!owner || owner === 'SEU-USUARIO-GITHUB') {
    console.warn('Autoupdate desativado: configure "build.publish[0].owner" no package.json com o usuário/organização real do GitHub.');
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.checkForUpdatesAndNotify().catch(err => {
    console.warn('Falha ao verificar atualizações:', err);
  });
}

// ---------- Protocolo customizado para servir a UI (necessário para ES modules) ----------
// index.html usa <script type="module" src="app.js">, e o Chromium bloqueia
// por CORS o carregamento de módulos ES a partir de file:// ("Cross origin
// requests are only supported for protocol schemes: http, https, ..."). Por
// isso registramos um esquema próprio ("app://"), marcado como privilegiado
// (standard + secure + com CORS habilitado), e servimos os arquivos estáticos
// do projeto através dele em vez de win.loadFile (que usaria file://).
const APP_SCHEME = 'app';
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, (request) => {
    const requestUrl = new URL(request.url);
    // app://app-files/index.html -> /index.html -> <projeto>/index.html
    const relativePath = decodeURIComponent(requestUrl.pathname);
    const filePath = path.normalize(path.join(__dirname, relativePath));

    // Nunca servir nada fora da pasta do projeto (evita path traversal via "..").
    // Comparamos com "__dirname + separador" (não só __dirname) para não deixar
    // passar uma pasta irmã cujo nome comece com o mesmo prefixo (ex.: um
    // diretório "<pasta-do-app>-evil" também "começaria com" __dirname).
    if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

// ---------- Persistência em arquivo (userData/characters/*.json) ----------
function charactersDir() {
  return path.join(app.getPath('userData'), 'characters');
}

function ensureCharactersDir() {
  const dir = charactersDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

// Sanitiza o nome do personagem antes de usá-lo como nome de arquivo.
// Impede path traversal (ex.: "../../algo") e caracteres inválidos.
function sanitizeCharacterName(name) {
  const raw = path.basename(String(name || '').trim());
  const slug = raw
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80);
  return slug || 'ficha';
}

function characterFilePath(name) {
  return path.join(ensureCharactersDir(), `${sanitizeCharacterName(name)}.json`);
}

// ---------- Backup automático em pasta escolhida pelo usuário ----------
// Hoje a ficha só é salva em userData/characters/*.json; se o app for
// desinstalado/reinstalado (ou o perfil do usuário for limpo), a ficha some.
// Permitir escolher uma pasta (ex.: uma pasta sincronizada do Dropbox/Drive)
// evita essa perda: a cada character:save bem-sucedido, também copiamos o
// JSON para lá, além do arquivo principal.
function settingsFilePath() {
  return path.join(app.getPath('userData'), 'app-settings.json');
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFilePath(), 'utf-8'));
  } catch {
    return {};
  }
}

function writeSettings(settings) {
  try {
    fs.writeFileSync(settingsFilePath(), JSON.stringify(settings, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Não foi possível salvar as configurações do app:', err);
  }
}

function getBackupFolder() {
  return readSettings().backupFolder || null;
}

function copyToBackupFolderIfConfigured(name, contents) {
  const folder = getBackupFolder();
  if (!folder) return;
  try {
    if (!fs.existsSync(folder)) return; // pasta pode ter sido movida/desconectada (ex.: Drive offline)
    const dest = path.join(folder, `${sanitizeCharacterName(name)}.json`);
    fs.writeFileSync(dest, contents, 'utf-8');
  } catch (err) {
    // Falha na cópia de backup não deve impedir o salvamento principal.
    console.warn('Falha ao copiar backup para a pasta escolhida:', err);
  }
}

// Expõe a MESMA função de sanitização usada para nomear arquivos, para que o
// renderer (persistence.js) possa guardar em CHARACTER_SLUG exatamente o slug
// que vai parar no disco — em vez de guardar o nome "cru" digitado pelo
// usuário. Antes disso, um nome com acentos/espaços (ex.: "João Ataíde")
// ficava salvo em arquivo como "Joao_Ataide.json", mas o <select> de
// personagens comparava o nome cru com a lista de arquivos (já sanitizados)
// e nunca batiam — criando uma entrada duplicada/fantasma no seletor.
ipcMain.handle('character:slug', (_event, name) => sanitizeCharacterName(name));

// Escreve o arquivo de forma "atômica": grava num arquivo temporário e só
// substitui o definitivo com um rename (operação atômica no mesmo volume).
// Isso evita que uma queda de energia/crash no meio da escrita deixe o JSON
// truncado/corrompido. Também mantém uma cópia .bak da versão anterior antes
// de sobrescrever, para permitir recuperação (ver character:load) caso a
// gravação nova esteja ruim por algum outro motivo.
function writeFileAtomic(filePath, contents) {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmpPath, contents, 'utf-8');
  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch (err) {
      console.warn('Não foi possível criar backup antes de salvar:', err);
    }
  }
  fs.renameSync(tmpPath, filePath);
}

ipcMain.handle('character:save', (_event, name, data) => {
  try {
    const filePath = characterFilePath(name);
    const contents = JSON.stringify(data, null, 2);
    writeFileAtomic(filePath, contents);
    copyToBackupFolderIfConfigured(name, contents);
    return { ok: true };
  } catch (err) {
    console.error('Erro ao salvar ficha:', err);
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle('character:load', (_event, name) => {
  const filePath = characterFilePath(name);
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Erro ao carregar ficha (arquivo principal falhou, tentando backup):', err);
    // Se o arquivo principal estiver corrompido (ex.: gravação interrompida
    // em uma versão antiga sem escrita atômica), tenta recuperar do .bak
    // mais recente em vez de simplesmente perder a ficha do jogador.
    try {
      const backupPath = `${filePath}.bak`;
      if (fs.existsSync(backupPath)) {
        return JSON.parse(fs.readFileSync(backupPath, 'utf-8'));
      }
    } catch (backupErr) {
      console.error('Backup também não pôde ser lido:', backupErr);
    }
    return null;
  }
});

ipcMain.handle('character:list', () => {
  try {
    const dir = ensureCharactersDir();
    return fs.readdirSync(dir)
      .filter(f => f.endsWith('.json'))
      .map(f => f.replace(/\.json$/, ''));
  } catch (err) {
    console.error('Erro ao listar fichas:', err);
    return [];
  }
});

ipcMain.handle('character:delete', (_event, name) => {
  try {
    const filePath = characterFilePath(name);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    const backupPath = `${filePath}.bak`;
    if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
    return { ok: true };
  } catch (err) {
    console.error('Erro ao remover ficha:', err);
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle('backup:getFolder', () => getBackupFolder());

ipcMain.handle('backup:chooseFolder', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Escolher pasta de backup automático',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled || !filePaths[0]) return getBackupFolder();
  const settings = readSettings();
  settings.backupFolder = filePaths[0];
  writeSettings(settings);
  return filePaths[0];
});

ipcMain.handle('backup:clearFolder', () => {
  const settings = readSettings();
  delete settings.backupFolder;
  writeSettings(settings);
  return null;
});

// ---------- Exportar ficha em PDF ----------
// Usa a própria função de impressão do Electron (webContents.printToPDF),
// como sugerido no relatório — sem depender de nenhuma lib externa.
ipcMain.handle('character:exportPdf', async (event, suggestedName) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exportar ficha em PDF',
    defaultPath: `${sanitizeCharacterName(suggestedName || 'ficha')}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  try {
    const pdfData = await win.webContents.printToPDF({
      printBackground: true,
      landscape: false,
      pageSize: 'A4',
    });
    fs.writeFileSync(filePath, pdfData);
    return { ok: true, filePath };
  } catch (err) {
    console.error('Erro ao exportar PDF:', err);
    return { ok: false, error: String(err) };
  }
});

// ---------- Janela principal ----------
// Guarda as janelas que já tiveram o fechamento confirmado pelo renderer
// (ou que não tinham dados pendentes), para deixar o close() seguinte
// passar direto sem reabrir o diálogo de confirmação.
const windowsConfirmedToClose = new Set();

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      spellcheck: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Sem confirmação, fechar a janela com autosave desligado e "Alterações
  // pendentes" na tela perde os dados sem aviso algum. Em vez de confiar no
  // beforeunload nativo (que em Electron não mostra diálogo algum sozinho),
  // interceptamos o fechamento e perguntamos ao renderer se há alterações
  // não salvas; se houver, ele mostra nosso próprio modal de confirmação
  // (customConfirm) antes de deixarmos a janela fechar de verdade.
  win.on('close', (event) => {
    if (windowsConfirmedToClose.has(win)) return;
    event.preventDefault();
    win.webContents.send('app:request-close');
  });

  win.loadURL(`${APP_SCHEME}://app-files/index.html`);
  return win;
}

ipcMain.on('app:confirm-close', (event, shouldClose) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  if (shouldClose) {
    windowsConfirmedToClose.add(win);
    win.close();
  }
  // Se shouldClose for false, não fazemos nada: a janela permanece aberta.
});

app.whenReady().then(() => {
  registerAppProtocol();
  createWindow();
  initAutoUpdate();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
