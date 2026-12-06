// ============================================================
// book-extract.cjs — Camada 1: extração bruta de itens de
// texto do PDF via pdfjs-dist (build legacy para Node).
// Sem lógica de layout, colunas ou parsing de magias.
// ============================================================

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let pdfjsLibPromise = null;

function resolvePdfJsDir() {
  const pkgJsonPath = require.resolve('pdfjs-dist/package.json');
  let dir = path.dirname(pkgJsonPath);
  if (dir.includes(`app.asar${path.sep}`)) {
    const unpackedDir = dir.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    if (fs.existsSync(unpackedDir)) {
      dir = unpackedDir;
    }
  }
  return dir;
}

async function getPdfJsLib() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = (async () => {
      const pdfjsDir = resolvePdfJsDir();
      const pdfMjsPath = path.join(pdfjsDir, 'legacy', 'build', 'pdf.mjs');
      const workerMjsPath = path.join(pdfjsDir, 'legacy', 'build', 'pdf.worker.mjs');
      const lib = await import(pathToFileURL(pdfMjsPath).href);
      if (lib.GlobalWorkerOptions) {
        lib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerMjsPath).href;
      }
      return { lib, pdfjsDir };
    })();
  }
  return pdfjsLibPromise;
}

/**
 * Abre um PDF em memória (sem cache em disco) e devolve uma interface para
 * ler páginas sob demanda e liberar recursos ao final.
 */
async function openPdfDocument(filePath) {
  const { lib, pdfjsDir } = await getPdfJsLib();
  const buffer = await fs.promises.readFile(filePath);
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  const cMapUrl = pathToFileURL(path.join(pdfjsDir, 'cmaps') + path.sep).href;
  const standardFontDataUrl = pathToFileURL(path.join(pdfjsDir, 'standard_fonts') + path.sep).href;

  const loadingTask = lib.getDocument({
    data,
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    if (typeof loadingTask.destroy === 'function') {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignora erro de limpeza ao falhar a abertura do documento
      }
    }
    throw err;
  }

  let destroyCalled = false;
  let destroyPromise = null;

  return {
    numPages: doc.numPages,
    async getPageItems(pageNumber) {
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.numPages) {
        throw new RangeError(`Página fora do intervalo (1..${doc.numPages}): ${pageNumber}`);
      }
      const page = await doc.getPage(pageNumber);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const viewBox = Array.isArray(viewport.viewBox) && viewport.viewBox.length >= 2
          ? viewport.viewBox
          : [0, 0, viewport.width, viewport.height];
        const offsetX = viewBox[0] || 0;
        const offsetY = viewBox[1] || 0;

        const textContent = await page.getTextContent({ includeMarkedContent: false });
        const items = [];
        for (const raw of textContent.items || []) {
          if (typeof raw.str !== 'string') continue;
          const tr = Array.isArray(raw.transform) && raw.transform.length === 6
            ? [...raw.transform]
            : [1, 0, 0, 1, 0, 0];
          const fontSize = Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || raw.height || 0;
          items.push({
            str: raw.str,
            x: tr[4] - offsetX,
            y: tr[5] - offsetY,
            w: typeof raw.width === 'number' ? raw.width : 0,
            h: typeof raw.height === 'number' ? raw.height : fontSize,
            fontSize,
            fontName: raw.fontName || '',
            transform: tr,
          });
        }

        return {
          pageNumber,
          width: viewport.width,
          height: viewport.height,
          items,
          styles: textContent.styles || {},
        };
      } finally {
        if (typeof page.cleanup === 'function') {
          page.cleanup();
        }
      }
    },
    async destroy() {
      if (destroyCalled) {
        try {
          if (destroyPromise) await destroyPromise;
        } catch {
          // Ignora falhas em chamadas subsequentes (idempotente)
        }
        return;
      }
      destroyCalled = true;
      if (typeof loadingTask.destroy === 'function') {
        destroyPromise = loadingTask.destroy();
        await destroyPromise;
      }
    },
  };
}

module.exports = {
  openPdfDocument,
};
