// ============================================================
// book-utils.cjs — Lógica pura para vinculação e abertura do
// livro de regras em PDF (páginas, deslocamento, URL e extensão).
// CommonJS puro, sem referências a DOM ou Electron.
// ============================================================

const path = require('path');

/**
 * Normaliza e valida um número de página (inteiro entre 1 e 99999).
 * Retorna o inteiro válido ou `null` para entradas inválidas.
 */
function sanitizePage(valor) {
  if (typeof valor === 'number') {
    return Number.isInteger(valor) && valor >= 1 && valor <= 99999 ? valor : null;
  }
  if (typeof valor === 'string') {
    const trimmed = valor.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999 ? parsed : null;
  }
  return null;
}

/**
 * Normaliza e valida o deslocamento de páginas (inteiro entre -999 e 999).
 * Retorna `0` como padrão quando o valor é ausente ou inválido.
 */
function sanitizeOffset(valor) {
  if (typeof valor === 'number') {
    if (!Number.isInteger(valor) || valor < -999 || valor > 999) return 0;
    return valor === 0 ? 0 : valor;
  }
  if (typeof valor === 'string') {
    const trimmed = valor.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) return 0;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < -999 || parsed > 999) return 0;
    return parsed === 0 ? 0 : parsed;
  }
  return 0;
}

/**
 * Calcula a página final no arquivo PDF somando o deslocamento à página
 * impressa do livro, garantindo resultado inteiro >= 1.
 */
function computePdfPage(impressa, offset) {
  const page = sanitizePage(impressa);
  const safeOffset = sanitizeOffset(offset);
  if (page === null) return 1;
  return Math.max(1, page + safeOffset);
}

/**
 * Monta a URL file:// do PDF com fragmento `#page=N` e parâmetro de cache
 * opcional (`?t=...`) antes do `#` para forçar recarregamento quando a
 * janela já está aberta no mesmo arquivo.
 */
function buildPdfUrl(fileUrl, page, nonce) {
  const base = String(fileUrl || '').split('#')[0];
  const safePage = (typeof page === 'number' && Number.isInteger(page) && page >= 1)
    ? page
    : (sanitizePage(page) ?? 1);

  if (nonce !== undefined && nonce !== null && String(nonce) !== '') {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}t=${encodeURIComponent(String(nonce))}#page=${safePage}`;
  }
  return `${base}#page=${safePage}`;
}

/**
 * Verifica se o caminho informado termina com extensão `.pdf`
 * (sem diferenciar maiúsculas/minúsculas).
 */
function isPdfPath(caminho) {
  if (typeof caminho !== 'string') return false;
  const trimmed = caminho.trim();
  if (!trimmed) return false;
  const base = trimmed.split(/[/\\]/).pop();
  if (!base) return false;
  return path.posix.extname(base).toLowerCase() === '.pdf';
}

module.exports = {
  sanitizePage,
  sanitizeOffset,
  computePdfPage,
  buildPdfUrl,
  isPdfPath,
};
