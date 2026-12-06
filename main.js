const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const {
  sanitizePage,
  sanitizeOffset,
  computePdfPage,
  buildPdfUrl,
  isPdfPath,
} = require('./book-utils.cjs');
const { openPdfDocument } = require('./book-extract.cjs');
const { extractPageLayout, findRepeatedEdgeTexts } = require('./book-layout.cjs');
const { parseSpellBlocks } = require('./spell-parser.cjs');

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

// ---------- Livro de regras em PDF (caminho salvo apenas no processo principal) ----------
let bookWindow = null;
let currentBookFileUrl = null;

function validatePdfFile(filePath) {
  if (!filePath || typeof filePath !== 'string' || !isPdfPath(filePath)) {
    return { ok: false, error: 'O arquivo selecionado precisa ter extensão .pdf.' };
  }
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return { ok: false, error: 'O caminho vinculado não é um arquivo válido.' };
    }
    fs.accessSync(filePath, fs.constants.R_OK);
    return { ok: true };
  } catch {
    return { ok: false, error: 'O arquivo PDF vinculado não foi encontrado ou não pode ser lido.' };
  }
}

function isValidOffsetInput(val) {
  if (typeof val === 'number') {
    return Number.isInteger(val) && val >= -999 && val <= 999;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) return false;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= -999 && parsed <= 999;
  }
  return false;
}

function getBookInfo() {
  const settings = readSettings();
  const offset = sanitizeOffset(settings.bookPageOffset);
  const rawPath = typeof settings.bookPdfPath === 'string' && settings.bookPdfPath.trim()
    ? settings.bookPdfPath
    : null;

  if (!rawPath) {
    return { linked: false, fileName: null, offset };
  }

  const fileName = path.basename(rawPath);
  const check = validatePdfFile(rawPath);
  if (!check.ok) {
    return {
      linked: false,
      fileName,
      offset,
      warning: `O arquivo PDF vinculado (${fileName}) não foi encontrado ou não pode ser lido. Vincule-o novamente.`,
    };
  }

  return { linked: true, fileName, offset };
}

ipcMain.handle('book:getInfo', () => getBookInfo());

ipcMain.handle('book:choose', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Escolher livro em PDF',
    properties: ['openFile'],
    filters: [{ name: 'Arquivos PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePaths || !filePaths[0]) {
    return { ok: false, canceled: true, ...getBookInfo() };
  }

  const chosenPath = filePaths[0];
  const check = validatePdfFile(chosenPath);
  if (!check.ok) {
    return { ok: false, error: check.error, ...getBookInfo() };
  }

  const settings = readSettings();
  settings.bookPdfPath = chosenPath;
  if (settings.bookPageOffset === undefined) {
    settings.bookPageOffset = 0;
  }
  writeSettings(settings);
  return { ok: true, ...getBookInfo() };
});

ipcMain.handle('book:clear', () => {
  const settings = readSettings();
  delete settings.bookPdfPath;
  writeSettings(settings);
  return { ok: true, ...getBookInfo() };
});

ipcMain.handle('book:setOffset', (_event, offsetValue) => {
  if (!isValidOffsetInput(offsetValue)) {
    return {
      ok: false,
      error: 'O deslocamento de páginas deve ser um inteiro entre -999 e 999.',
      ...getBookInfo(),
    };
  }
  const settings = readSettings();
  settings.bookPageOffset = sanitizeOffset(offsetValue);
  writeSettings(settings);
  return { ok: true, ...getBookInfo() };
});

ipcMain.handle('book:open', async (_event, page) => {
  const safePage = sanitizePage(page);
  if (safePage === null) {
    return {
      ok: false,
      mode: 'window',
      error: 'Número de página inválido (informe um inteiro entre 1 e 99999).',
    };
  }

  const settings = readSettings();
  const bookPath = typeof settings.bookPdfPath === 'string' && settings.bookPdfPath.trim()
    ? settings.bookPdfPath
    : null;
  if (!bookPath) {
    return {
      ok: false,
      mode: 'window',
      error: 'Nenhum arquivo PDF está vinculado. Escolha um PDF no painel "Livro (PDF)".',
    };
  }

  const check = validatePdfFile(bookPath);
  if (!check.ok) {
    return { ok: false, mode: 'window', error: check.error };
  }

  const offset = sanitizeOffset(settings.bookPageOffset);
  const pdfPage = computePdfPage(safePage, offset);
  const fileUrl = pathToFileURL(bookPath).toString();
  const reusing = Boolean(bookWindow && !bookWindow.isDestroyed());

  if (!reusing) {
    bookWindow = new BrowserWindow({
      width: 1100,
      height: 850,
      autoHideMenuBar: true,
      title: `${path.basename(bookPath)} — p. ${pdfPage}`,
      icon: path.join(__dirname, 'icon.ico'),
      webPreferences: {
        spellcheck: false,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    bookWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    bookWindow.webContents.on('will-navigate', (navEvent, targetUrl) => {
      if (
        !currentBookFileUrl ||
        (targetUrl !== currentBookFileUrl &&
          !targetUrl.startsWith(`${currentBookFileUrl}?`) &&
          !targetUrl.startsWith(`${currentBookFileUrl}#`))
      ) {
        navEvent.preventDefault();
      }
    });

    bookWindow.on('closed', () => {
      bookWindow = null;
      currentBookFileUrl = null;
    });
  } else {
    if (bookWindow.isMinimized()) bookWindow.restore();
    bookWindow.focus();
  }

  currentBookFileUrl = fileUrl;
  bookWindow.setTitle(`${path.basename(bookPath)} — p. ${pdfPage}`);
  const targetUrl = buildPdfUrl(fileUrl, pdfPage, reusing ? Date.now() : undefined);

  try {
    await bookWindow.loadURL(targetUrl);
    return { ok: true, mode: 'window' };
  } catch (err) {
    if (err && err.code === 'ERR_ABORTED') {
      return { ok: true, mode: 'window' };
    }
    console.warn('Falha no visualizador embutido de PDF, abrindo no leitor externo:', err);
    if (bookWindow && !bookWindow.isDestroyed()) {
      bookWindow.destroy();
    }
    bookWindow = null;
    currentBookFileUrl = null;

    const openErr = await shell.openPath(bookPath);
    if (!openErr) {
      return { ok: true, mode: 'external' };
    }
    return {
      ok: false,
      mode: 'external',
      error: `Não foi possível abrir o PDF (${openErr}).`,
    };
  }
});

// ---------- Diagnóstico e importação assistida de magias do PDF ----------
const MAX_SCAN_PAGES = 400;
let activeScanToken = null;

function getValidatedLinkedBook() {
  const settings = readSettings();
  const bookPath = typeof settings.bookPdfPath === 'string' && settings.bookPdfPath.trim()
    ? settings.bookPdfPath
    : null;
  if (!bookPath) {
    return {
      ok: false,
      error: 'Nenhum arquivo PDF está vinculado. Escolha um PDF no painel "Livro (PDF)".',
    };
  }
  const check = validatePdfFile(bookPath);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  return {
    ok: true,
    bookPath,
    offset: sanitizeOffset(settings.bookPageOffset),
  };
}

ipcMain.handle('book:previewPage', async (_event, rawPdfPage) => {
  const pdfPage = sanitizePage(rawPdfPage);
  if (pdfPage === null) {
    return {
      ok: false,
      error: 'Número de página do PDF inválido (informe um inteiro entre 1 e 99999).',
    };
  }

  const linked = getValidatedLinkedBook();
  if (!linked.ok) return { ok: false, error: linked.error };

  let doc = null;
  try {
    doc = await openPdfDocument(linked.bookPath);
    if (pdfPage > doc.numPages) {
      return {
        ok: false,
        error: `A página ${pdfPage} excede o total de páginas do PDF (${doc.numPages}).`,
      };
    }

    // Coleta páginas vizinhas (quando existirem) para detectar cabeçalhos/rodapés repetidos
    const samplePages = [];
    for (const p of [pdfPage - 1, pdfPage, pdfPage + 1]) {
      if (p >= 1 && p <= doc.numPages) {
        samplePages.push(await doc.getPageItems(p));
      }
    }

    const repeatedEdgeTexts = findRepeatedEdgeTexts(
      samplePages.map(p => p.items),
      samplePages.map(p => ({ width: p.width, height: p.height })),
      2
    );

    const targetRaw = samplePages.find(p => p.pageNumber === pdfPage);
    const layout = extractPageLayout(
      targetRaw.items,
      { width: targetRaw.width, height: targetRaw.height },
      { repeatedEdgeTexts }
    );

    return {
      ok: true,
      pdfPage,
      numPages: doc.numPages,
      offset: linked.offset,
      temTexto: layout.hasText,
      textoLimpo: layout.cleanText,
      descartados: layout.discarded,
      colunas: layout.columns,
      hifensUnidos: layout.hyphensJoined,
      detectedPrintedPage: layout.detectedPrintedPage,
      detectedPrintedMatchesPdf:
        linked.offset !== 0 &&
        layout.detectedPrintedPage !== null &&
        layout.detectedPrintedPage === pdfPage,
    };
  } catch (err) {
    console.warn('Erro ao inspecionar página do PDF:', err);
    return {
      ok: false,
      error: 'Não foi possível ler o texto desta página do PDF.',
    };
  } finally {
    if (doc) {
      await doc.destroy().catch((destroyErr) => {
        console.warn('Falha ao liberar documento PDF:', destroyErr?.message || String(destroyErr));
      });
    }
  }
});

ipcMain.handle('book:cancelScan', () => {
  if (activeScanToken) {
    activeScanToken.canceled = true;
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle('book:scanSpells', async (event, range = {}) => {
  const fromPage = sanitizePage(range?.fromPage);
  const toPage = sanitizePage(range?.toPage);
  if (fromPage === null || toPage === null) {
    return {
      ok: false,
      error: 'Informe páginas iniciais e finais válidas (inteiros entre 1 e 99999).',
      blocos: [],
      naoReconhecidos: [],
      paginasSemTexto: [],
    };
  }
  if (fromPage > toPage) {
    return {
      ok: false,
      error: 'A página inicial deve ser menor ou igual à página final.',
      blocos: [],
      naoReconhecidos: [],
      paginasSemTexto: [],
    };
  }
  const totalRequested = toPage - fromPage + 1;
  if (totalRequested > MAX_SCAN_PAGES) {
    return {
      ok: false,
      error: `O intervalo máximo permitido por varredura é de ${MAX_SCAN_PAGES} páginas.`,
      blocos: [],
      naoReconhecidos: [],
      paginasSemTexto: [],
    };
  }

  const linked = getValidatedLinkedBook();
  if (!linked.ok) {
    return {
      ok: false,
      error: linked.error,
      blocos: [],
      naoReconhecidos: [],
      paginasSemTexto: [],
    };
  }

  if (activeScanToken) {
    activeScanToken.canceled = true;
  }
  const scanToken = { canceled: false };
  activeScanToken = scanToken;

  let doc = null;
  try {
    doc = await openPdfDocument(linked.bookPath);
    if (fromPage > doc.numPages) {
      return {
        ok: false,
        error: `A página inicial (${fromPage}) excede o total do PDF (${doc.numPages}).`,
        blocos: [],
        naoReconhecidos: [],
        paginasSemTexto: [],
      };
    }

    const effectiveTo = Math.min(toPage, doc.numPages);
    const total = effectiveTo - fromPage + 1;
    const rawPages = [];

    for (let p = fromPage; p <= effectiveTo; p++) {
      if (scanToken.canceled) {
        return {
          ok: false,
          canceled: true,
          blocos: [],
          naoReconhecidos: [],
          paginasSemTexto: [],
        };
      }
      const raw = await doc.getPageItems(p);
      rawPages.push(raw);
      if (!event.sender.isDestroyed()) {
        event.sender.send('book:scanProgress', {
          current: p - fromPage + 1,
          total,
          pdfPage: p,
          phase: 'extracting',
        });
      }
    }

    if (scanToken.canceled) {
      return {
        ok: false,
        canceled: true,
        blocos: [],
        naoReconhecidos: [],
        paginasSemTexto: [],
      };
    }

    const repeatedEdgeTexts = findRepeatedEdgeTexts(
      rawPages.map(p => p.items),
      rawPages.map(p => ({ width: p.width, height: p.height })),
      Math.min(2, rawPages.length)
    );

    const paginasSemTexto = [];
    const analyzedPages = [];
    let detectedPrintedMatchesPdf = false;

    for (const raw of rawPages) {
      const layout = extractPageLayout(
        raw.items,
        { width: raw.width, height: raw.height },
        { repeatedEdgeTexts }
      );
      if (!layout.hasText) {
        paginasSemTexto.push(raw.pageNumber);
        continue;
      }
      if (
        linked.offset !== 0 &&
        layout.detectedPrintedPage !== null &&
        layout.detectedPrintedPage === raw.pageNumber
      ) {
        detectedPrintedMatchesPdf = true;
      }
      analyzedPages.push({
        pageNumber: raw.pageNumber,
        printedPage: layout.detectedPrintedPage,
        lines: layout.lines,
        paragraphs: layout.paragraphs,
      });
    }

    if (!event.sender.isDestroyed()) {
      event.sender.send('book:scanProgress', {
        current: total,
        total,
        pdfPage: effectiveTo,
        phase: 'parsing',
      });
    }

    const parsed = parseSpellBlocks(analyzedPages);

    return {
      ok: true,
      numPages: doc.numPages,
      offset: linked.offset,
      fromPage,
      toPage: effectiveTo,
      blocos: parsed.blocks,
      naoReconhecidos: parsed.unrecognized,
      paginasSemTexto,
      detectedPrintedMatchesPdf,
    };
  } catch (err) {
    console.warn('Erro ao varrer magias do PDF:', err);
    return {
      ok: false,
      error: 'Falha ao analisar as páginas selecionadas do PDF.',
      blocos: [],
      naoReconhecidos: [],
      paginasSemTexto: [],
    };
  } finally {
    if (activeScanToken === scanToken) {
      activeScanToken = null;
    }
    if (doc) {
      await doc.destroy().catch((destroyErr) => {
        console.warn('Falha ao liberar documento PDF:', destroyErr?.message || String(destroyErr));
      });
    }
  }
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
