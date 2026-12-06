// ============================================================
// book-layout.cjs — Camada 2: reconstrução de leitura e
// layout de página (duas colunas por calha, largura total,
// cabeçalhos/rodapés, texto rotacionado, versalete, hifens,
// recuos de parágrafo e normalização Unicode).
// Módulo CommonJS puro, sem Electron ou DOM.
// ============================================================

// Prefixos compostos que NÃO devem perder o hífen no fim de linha.
// Lista pequena e editável conforme calibração no diagnóstico.
const DEFAULT_HYPHEN_EXCEPTIONS = new Set([
  'ex',
  'vice',
  'pré',
  'pós',
  'pró',
  'recém',
  'além',
  'aquém',
]);

const EDGE_MARGIN_RATIO = 0.07;
const EXTENDED_EDGE_RATIO = 0.12;

const HEADER_FOOTER_REGEXES = [
  /^\d{1,4}$/,
  /^\d{1,4}\s*\|\s*CAP[ÍI]TULO\s+\d+(?:\s*\|\s*.*)?$/i,
  /^CAP[ÍI]TULO\s+\d+(?:\s*\|\s*.*)?$/i,
  /^\d{1,4}\s*\|\s*CHAPTER\s+\d+(?:\s*\|\s*.*)?$/i,
  /^CHAPTER\s+\d+(?:\s*\|\s*.*)?$/i,
];

const INLINE_RUNNING_HEADER_REGEXES = [
  /^\d{1,4}\s*\|\s*CAP[ÍI]TULO\s+\d+\s*\|.*$/i,
  /^CAP[ÍI]TULO\s+\d+\s*\|.*(?:\|\s*\d{1,4})?$/i,
  /^\d{1,4}\s*\|\s*CHAPTER\s+\d+\s*\|.*$/i,
  /^CHAPTER\s+\d+\s*\|.*(?:\|\s*\d{1,4})?$/i,
];

const LIGATURE_MAP = {
  '\uFB00': 'ff',
  '\uFB01': 'fi',
  '\uFB02': 'fl',
  '\uFB03': 'ffi',
  '\uFB04': 'ffl',
  '\uFB05': 'st',
  '\uFB06': 'st',
};

/**
 * Normaliza texto para exibição: aplica NFC, expande ligaduras tipográficas,
 * troca espaços não separáveis por espaços comuns e remove caracteres invisíveis,
 * preservando aspas tipográficas e travessões originais.
 */
function normalizeDisplayText(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .replace(/[\uFB00-\uFB06]/g, ch => LIGATURE_MAP[ch] || ch)
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B\uFEFF]/g, '');
}

/**
 * Normaliza texto para comparação/busca: além da normalização de exibição,
 * simplifica aspas tipográficas para ASCII.
 */
function normalizeForSearch(text) {
  return normalizeDisplayText(text)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function isRotatedTransform(transform) {
  if (!Array.isArray(transform) || transform.length < 4) return false;
  const [a, b, c, d] = transform;
  const scaleX = Math.max(Math.abs(a), 1);
  const scaleY = Math.max(Math.abs(d), 1);
  if (Math.abs(b) > 0.05 * scaleX) return true;
  if (Math.abs(c) > 0.05 * scaleY) return true;
  if (Math.abs(a) < 0.01 && Math.abs(b) > 0.01) return true;
  return false;
}

function normalizeInputItem(raw, pageHeight, yOrigin) {
  if (!raw || typeof raw !== 'object') return null;
  const rawStr = typeof raw.str === 'string' ? raw.str : '';
  const str = normalizeDisplayText(rawStr);
  const tr = Array.isArray(raw.transform) && raw.transform.length >= 6
    ? raw.transform
    : [raw.fontSize || 10, 0, 0, raw.fontSize || 10, raw.x || 0, raw.y || 0];

  const x = typeof raw.x === 'number' ? raw.x : (tr[4] || 0);
  const rawY = typeof raw.y === 'number' ? raw.y : (tr[5] || 0);
  const y = yOrigin === 'top' ? (pageHeight - rawY) : rawY;
  const w = typeof raw.w === 'number' ? raw.w : (typeof raw.width === 'number' ? raw.width : 0);
  const h = typeof raw.h === 'number' ? raw.h : (typeof raw.height === 'number' ? raw.height : 0);
  const fontSize = typeof raw.fontSize === 'number' && raw.fontSize > 0
    ? raw.fontSize
    : (Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || h || 10);

  return {
    str,
    x,
    y,
    w,
    h: h || fontSize,
    fontSize,
    fontName: typeof raw.fontName === 'string' ? raw.fontName : '',
    transform: tr,
  };
}

function extractPrintedPageFromEdgeLine(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const exact = trimmed.match(/^(\d{1,4})$/);
  if (exact) return Number(exact[1]);
  const leading = trimmed.match(/^(\d{1,4})\s*\|\s*(?:CAP[ÍI]TULO|CHAPTER)\b/i);
  if (leading) return Number(leading[1]);
  const trailing = trimmed.match(/\b(?:CAP[ÍI]TULO|CHAPTER)\b.*\|\s*(\d{1,4})$/i);
  if (trailing) return Number(trailing[1]);
  return null;
}

function matchesHeaderFooterText(text, repeatedEdgeTexts) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  for (const rx of HEADER_FOOTER_REGEXES) {
    if (rx.test(trimmed)) {
      return /^\d{1,4}$/.test(trimmed) ? 'numero_pagina' : 'cabecalho_rodape';
    }
  }
  if (repeatedEdgeTexts && repeatedEdgeTexts.has(trimmed.toLowerCase())) {
    return 'repetido_entre_paginas';
  }
  return null;
}

function groupItemsByBaseline(items) {
  const sorted = [...items].sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const groups = [];
  for (const item of sorted) {
    let target = null;
    for (let i = groups.length - 1; i >= 0 && i >= groups.length - 6; i--) {
      const g = groups[i];
      const tol = Math.max(2, Math.min(item.fontSize || 10, g.maxFontSize || 10) * 0.35);
      if (Math.abs(item.y - g.baselineY) <= tol) {
        target = g;
        break;
      }
    }
    if (!target) {
      groups.push({
        baselineY: item.y,
        maxFontSize: item.fontSize || 10,
        items: [item],
      });
    } else {
      target.items.push(item);
      if ((item.fontSize || 10) > target.maxFontSize) {
        target.maxFontSize = item.fontSize;
      }
    }
  }
  for (const g of groups) {
    g.items.sort((a, b) => a.x - b.x);
  }
  return groups;
}

function computeTypicalSpaceWidth(items) {
  const spaceWidths = [];
  for (const it of items) {
    const fs = it.fontSize || 10;
    if (it.str === ' ' && it.w >= fs * 0.18 && it.w < fs * 1.2) {
      spaceWidths.push(it.w);
    }
  }
  if (spaceWidths.length > 0) {
    spaceWidths.sort((a, b) => a - b);
    return spaceWidths[Math.floor(spaceWidths.length / 2)];
  }
  return null;
}

function joinSegmentItems(items, typicalSpaceWidth) {
  const nonEmpty = items.filter(it => it.str.trim() !== '');
  if (nonEmpty.length === 0) {
    return { text: '', x: 0, xEnd: 0, y: 0, fontSize: 10, isBold: false, hasSmallCapsSignature: false };
  }

  let text = nonEmpty[0].str;
  let totalChars = 0;
  let weightedSize = 0;
  let boldChars = 0;
  const distinctUpperSizes = new Set();

  const accum = (it) => {
    const len = it.str.trim().length;
    totalChars += len;
    weightedSize += (it.fontSize || 10) * len;
    if (/bold|heavy|black|demi|semibold/i.test(it.fontName)) {
      boldChars += len;
    }
    const trimmed = it.str.trim();
    if (trimmed && trimmed === trimmed.toUpperCase() && /[A-ZÀ-Ý]/.test(trimmed)) {
      distinctUpperSizes.add(Math.round((it.fontSize || 10) * 2) / 2);
    }
  };
  accum(nonEmpty[0]);

  for (let i = 1; i < nonEmpty.length; i++) {
    const prev = nonEmpty[i - 1];
    const curr = nonEmpty[i];
    accum(curr);

    const gap = curr.x - (prev.x + prev.w);
    const minFs = Math.min(prev.fontSize || 10, curr.fontSize || 10);
    const spaceThreshold = typicalSpaceWidth
      ? Math.max(typicalSpaceWidth * 0.8, minFs * 0.25)
      : Math.max(0.8, minFs * 0.25);

    const isSmallCapsInitialSpace =
      /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]\s+$/.test(prev.str) &&
      curr.fontSize < prev.fontSize * 0.92 &&
      /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(curr.str.trim()) &&
      gap < spaceThreshold;

    if (isSmallCapsInitialSpace) {
      text = text.replace(/\s+$/, '') + curr.str.replace(/^\s+/, '');
    } else if (/\s$/.test(text) || /^\s/.test(curr.str)) {
      text += curr.str;
    } else if (gap < spaceThreshold) {
      text += curr.str;
    } else {
      text += ' ' + curr.str;
    }
  }

  const clean = text.replace(/\s{2,}/g, ' ').trim();
  const first = nonEmpty[0];
  const last = nonEmpty[nonEmpty.length - 1];
  return {
    text: clean,
    x: first.x,
    xEnd: Math.max(last.x + last.w, first.x + first.w),
    y: first.y,
    fontSize: totalChars > 0 ? weightedSize / totalChars : (first.fontSize || 10),
    isBold: totalChars > 0 && boldChars / totalChars >= 0.6,
    hasSmallCapsSignature: distinctUpperSizes.size >= 2,
  };
}

function splitBaselineIntoSegments(items, pageWidth, typicalSpaceWidth) {
  const nonEmpty = items.filter(it => it.str.trim() !== '');
  if (nonEmpty.length === 0) return [];
  const segments = [];
  let current = [nonEmpty[0]];

  for (let i = 1; i < nonEmpty.length; i++) {
    const prev = nonEmpty[i - 1];
    const curr = nonEmpty[i];
    const gap = curr.x - (prev.x + prev.w);
    const maxFs = Math.max(prev.fontSize || 10, curr.fontSize || 10);
    const splitThreshold = Math.max(12, maxFs * 1.8, pageWidth * 0.025);
    if (gap > splitThreshold) {
      segments.push(current);
      current = [curr];
    } else {
      current.push(curr);
    }
  }
  segments.push(current);
  return segments.map(seg => joinSegmentItems(seg, typicalSpaceWidth));
}

function computeBodyFontSize(items) {
  const counts = new Map();
  for (const it of items) {
    const len = it.str.trim().length;
    if (len === 0) continue;
    const bucket = Math.round((it.fontSize || 10) * 2) / 2;
    counts.set(bucket, (counts.get(bucket) || 0) + len);
  }
  let bestSize = 10;
  let bestCount = -1;
  for (const [size, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestSize = size;
    }
  }
  return bestSize;
}

function detectColumnsAndGutter(baselineSegments, pageWidth) {
  // Conta linhas com 3+ segmentos separados (forte indicador de tabela)
  const multiCellRows = baselineSegments.filter(segs => segs.length >= 3).length;
  if (multiCellRows >= 3 && multiCellRows >= baselineSegments.length * 0.25) {
    return { columns: 1, gutterX: null, gutterStart: null, gutterEnd: null };
  }

  // Coleta segmentos que NÃO atravessam o centro da página
  const narrowSegs = [];
  for (const segs of baselineSegments) {
    for (const seg of segs) {
      const crossesCenter = seg.x < pageWidth * 0.42 && seg.xEnd > pageWidth * 0.58 && (seg.xEnd - seg.x) > pageWidth * 0.35;
      if (!crossesCenter && seg.text) {
        narrowSegs.push(seg);
      }
    }
  }

  if (narrowSegs.length < 4) {
    return { columns: 1, gutterX: null, gutterStart: null, gutterEnd: null };
  }

  const numBins = 120;
  const binWidth = pageWidth / numBins;
  const bins = new Array(numBins).fill(0);

  for (const seg of narrowSegs) {
    const startBin = Math.max(0, Math.floor(seg.x / binWidth));
    const endBin = Math.min(numBins - 1, Math.floor(seg.xEnd / binWidth));
    for (let b = startBin; b <= endBin; b++) {
      bins[b] += 1;
    }
  }

  const minSearchBin = Math.floor(numBins * 0.35);
  const maxSearchBin = Math.ceil(numBins * 0.65);

  let bestGap = null;
  let runStart = -1;
  for (let b = minSearchBin; b <= maxSearchBin; b++) {
    if (bins[b] === 0) {
      if (runStart === -1) runStart = b;
    } else if (runStart !== -1) {
      const gapWidth = (b - runStart) * binWidth;
      if (!bestGap || gapWidth > bestGap.width) {
        bestGap = { startBin: runStart, endBin: b - 1, width: gapWidth };
      }
      runStart = -1;
    }
  }
  if (runStart !== -1) {
    const gapWidth = (maxSearchBin + 1 - runStart) * binWidth;
    if (!bestGap || gapWidth > bestGap.width) {
      bestGap = { startBin: runStart, endBin: maxSearchBin, width: gapWidth };
    }
  }

  const minGutterWidth = Math.max(8, pageWidth * 0.015);
  if (!bestGap || bestGap.width < minGutterWidth) {
    return { columns: 1, gutterX: null, gutterStart: null, gutterEnd: null };
  }

  const gutterStart = bestGap.startBin * binWidth;
  const gutterEnd = (bestGap.endBin + 1) * binWidth;
  const gutterX = (gutterStart + gutterEnd) / 2;

  // Confirma que há conteúdo relevante nos dois lados da calha
  const leftCount = narrowSegs.filter(s => s.xEnd <= gutterX + 2).length;
  const rightCount = narrowSegs.filter(s => s.x >= gutterX - 2).length;
  if (leftCount < 2 || rightCount < 2) {
    return { columns: 1, gutterX: null, gutterStart: null, gutterEnd: null };
  }

  // Verifica se não há uma segunda calha importante (tabela de 3+ colunas)
  const checkSecondaryGutter = (fromFrac, toFrac) => {
    const a = Math.floor(numBins * fromFrac);
    const b = Math.ceil(numBins * toFrac);
    let maxEmpty = 0;
    let cur = 0;
    for (let i = a; i <= b; i++) {
      if (bins[i] === 0) {
        cur += 1;
        if (cur > maxEmpty) maxEmpty = cur;
      } else {
        cur = 0;
      }
    }
    return maxEmpty * binWidth >= minGutterWidth;
  };

  if (
    (checkSecondaryGutter(0.18, 0.34) && narrowSegs.some(s => s.xEnd < pageWidth * 0.22)) &&
    (checkSecondaryGutter(0.66, 0.82) && narrowSegs.some(s => s.x > pageWidth * 0.78))
  ) {
    return { columns: 1, gutterX: null, gutterStart: null, gutterEnd: null };
  }

  return { columns: 2, gutterX, gutterStart, gutterEnd };
}

function classifyIsHeading(seg, bodyFontSize) {
  if (!seg || !seg.text) return false;
  const text = seg.text.trim();
  if (!text) return false;
  if (seg.fontSize >= bodyFontSize * 1.15 && seg.fontSize >= bodyFontSize + 1) {
    return true;
  }
  if (seg.hasSmallCapsSignature && text.length <= 80) {
    return true;
  }
  const hasLetters = /[A-ZÀ-Ýa-zà-ÿ]/.test(text);
  const isAllUpper = hasLetters && text === text.toUpperCase() && !/[a-zà-ÿ]/.test(text);
  if (isAllUpper && text.length <= 80 && !/\.\s*$/.test(text)) {
    return true;
  }
  if (seg.isBold && text.length <= 70 && !/[.;,]\s*$/.test(text)) {
    return true;
  }
  return false;
}

function computeColumnLeftMargin(lines) {
  const bodyXs = lines
    .filter(l => !l.isHeading && l.text.length >= 10)
    .map(l => l.x);
  const pool = bodyXs.length > 0 ? bodyXs : lines.map(l => l.x);
  if (pool.length === 0) return 0;

  // Agrupa X dentro de 3pt e pega o menor cluster com presença relevante
  const sorted = [...pool].sort((a, b) => a - b);
  const clusters = [];
  for (const x of sorted) {
    const last = clusters[clusters.length - 1];
    if (!last || Math.abs(x - last.anchor) > 3) {
      clusters.push({ anchor: x, values: [x] });
    } else {
      last.values.push(x);
    }
  }
  const minRequired = Math.max(1, Math.floor(pool.length * 0.15));
  const qualifying = clusters.find(c => c.values.length >= minRequired) || clusters[0];
  return qualifying.values[0];
}

function estimateLineSpacing(lines, bodyFontSize) {
  const deltas = [];
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const curr = lines[i];
    if (prev.column === curr.column && prev.y > curr.y) {
      const d = prev.y - curr.y;
      if (d > bodyFontSize * 0.6 && d < bodyFontSize * 2.5) {
        deltas.push(d);
      }
    }
  }
  if (deltas.length === 0) return bodyFontSize * 1.25;
  deltas.sort((a, b) => a - b);
  return deltas[Math.floor(deltas.length / 2)];
}

function resolveEndLineHyphens(lines, hyphenExceptions) {
  const cloned = lines.map(l => ({ ...l }));
  let hyphensJoined = 0;

  for (let i = 0; i < cloned.length - 1; i++) {
    const curr = cloned[i];
    if (!curr.text) continue;

    // Encontra a próxima linha não vazia
    let j = i + 1;
    while (j < cloned.length && !cloned[j].text) j++;
    if (j >= cloned.length) break;

    const next = cloned[j];
    const hyphenMatch = curr.text.match(/([A-Za-zÀ-ÿ]+)[-\u00AD]$/);
    if (!hyphenMatch) continue;

    const prefix = hyphenMatch[1];
    const nextMatch = next.text.match(/^(\S+)([\s\S]*)$/);
    if (!nextMatch) continue;

    const firstToken = nextMatch[1];
    const rest = nextMatch[2].trimStart();
    const startsLower = /^\p{Ll}/u.test(firstToken);

    if (startsLower && !hyphenExceptions.has(prefix.toLowerCase())) {
      curr.text = curr.text.slice(0, -1) + firstToken;
      next.text = rest;
      hyphensJoined += 1;
    } else if (/^[\p{Lu}0-9]/u.test(firstToken) || hyphenExceptions.has(prefix.toLowerCase())) {
      // Mantém o hífen entre prefixo e palavra/número seguinte sem espaço
      curr.text = curr.text + firstToken;
      next.text = rest;
    }
  }

  return {
    resolvedLines: cloned.filter(l => l.text !== ''),
    hyphensJoined,
  };
}

function buildParagraphs(orderedLines, bodyFontSize, hyphenExceptions) {
  if (orderedLines.length === 0) {
    return { lines: [], paragraphs: [], hyphensJoined: 0 };
  }

  const leftMargins = {
    0: computeColumnLeftMargin(orderedLines.filter(l => l.column === 0)),
    1: computeColumnLeftMargin(orderedLines.filter(l => l.column === 1)),
    2: computeColumnLeftMargin(orderedLines.filter(l => l.column === 2)),
  };
  const lineSpacing = estimateLineSpacing(orderedLines, bodyFontSize);
  const indentThreshold = Math.max(4, bodyFontSize * 0.4);

  // Marca inícios de parágrafo antes de recolher hifens para preservar geometria original
  const withBreaks = orderedLines.map((line, i) => {
    const prev = i > 0 ? orderedLines[i - 1] : null;
    const colMargin = leftMargins[line.column] ?? 0;
    const isIndented = !line.isFullWidth && !line.isHeading && (line.x - colMargin) >= indentThreshold;
    const prevEndsWithHyphen = prev ? /[A-Za-zÀ-ÿ][-\u00AD]$/.test(prev.text) : false;
    const prevEndsSentence = prev ? /[.!?:"”»]\s*$/.test(prev.text) : false;

    let startsParagraph = false;
    if (!prev) {
      startsParagraph = true;
    } else if (line.isHeading || prev.isHeading) {
      startsParagraph = true;
    } else if (line.isFullWidth !== prev.isFullWidth) {
      startsParagraph = true;
    } else if (line.column !== prev.column) {
      if (isIndented || (prevEndsSentence && !prevEndsWithHyphen)) {
        startsParagraph = true;
      }
    } else {
      const verticalGap = prev.y - line.y;
      if (isIndented || verticalGap > lineSpacing * 1.45) {
        startsParagraph = true;
      }
    }
    return { ...line, startsParagraph };
  });

  const { resolvedLines, hyphensJoined } = resolveEndLineHyphens(withBreaks, hyphenExceptions);

  const paragraphs = [];
  let current = null;

  for (const line of resolvedLines) {
    if (!current || line.startsParagraph) {
      if (current) paragraphs.push(current);
      current = {
        text: line.text,
        isHeading: line.isHeading,
        column: line.column,
        isFullWidth: line.isFullWidth,
        fontSize: line.fontSize,
      };
    } else {
      current.text = `${current.text} ${line.text}`;
    }
  }

  if (current) paragraphs.push(current);

  return { lines: resolvedLines, paragraphs, hyphensJoined };
}

/**
 * Analisa os itens brutos de uma página e devolve linhas, parágrafos,
 * texto limpo, itens descartados e metadados de layout.
 */
function extractPageLayout(rawItems, pageDimensions, options) {
  const dims = pageDimensions && typeof pageDimensions === 'object' ? pageDimensions : {};
  const opts = options && typeof options === 'object' ? options : {};
  const pageWidth = Number(dims.width) > 0 ? Number(dims.width) : 600;
  const pageHeight = Number(dims.height) > 0 ? Number(dims.height) : 800;
  const yOrigin = opts.yOrigin === 'top' ? 'top' : 'bottom';
  const repeatedEdgeTexts = opts.repeatedEdgeTexts instanceof Set
    ? opts.repeatedEdgeTexts
    : null;
  const hyphenExceptions = opts.hyphenExceptions instanceof Set
    ? opts.hyphenExceptions
    : DEFAULT_HYPHEN_EXCEPTIONS;

  const discarded = [];
  let detectedPrintedPage = null;

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      hasText: false,
      columns: 0,
      gutterX: null,
      bodyFontSize: 0,
      lines: [],
      paragraphs: [],
      cleanText: '',
      discarded,
      hyphensJoined: 0,
      lineCount: 0,
      detectedPrintedPage,
    };
  }

  const normalized = [];
  for (const raw of rawItems) {
    const item = normalizeInputItem(raw, pageHeight, yOrigin);
    if (!item || !item.str) continue;
    if (item.str.trim() === '' && item.w <= 0) continue;

    if (isRotatedTransform(item.transform)) {
      if (item.str.trim()) {
        discarded.push({
          text: item.str.trim(),
          reason: 'texto_rotacionado',
          x: Math.round(item.x),
          y: Math.round(item.y),
        });
      }
      continue;
    }

    const topCut = pageHeight * (1 - EDGE_MARGIN_RATIO);
    const bottomCut = pageHeight * EDGE_MARGIN_RATIO;
    if (item.y >= topCut || item.y <= bottomCut) {
      const txt = item.str.trim();
      if (txt) {
        const foundNum = extractPrintedPageFromEdgeLine(txt);
        if (foundNum !== null && detectedPrintedPage === null) {
          detectedPrintedPage = foundNum;
        }
        discarded.push({
          text: txt,
          reason: item.y >= topCut ? 'margem_superior' : 'margem_inferior',
          x: Math.round(item.x),
          y: Math.round(item.y),
        });
      }
      continue;
    }

    normalized.push(item);
  }

  // Agrupa por linha de base antes de verificar cabeçalhos/rodapés na faixa estendida (12%)
  const typicalSpaceWidth = computeTypicalSpaceWidth(normalized);
  const rawBaselines = groupItemsByBaseline(normalized);
  const keptBaselines = [];

  for (const base of rawBaselines) {
    const fullRow = joinSegmentItems(base.items, typicalSpaceWidth);
    const rowText = fullRow.text;
    if (!rowText) continue;

    const inExtendedEdge = base.baselineY >= pageHeight * (1 - EXTENDED_EDGE_RATIO) ||
      base.baselineY <= pageHeight * EXTENDED_EDGE_RATIO;

    if (inExtendedEdge) {
      const edgeReason = matchesHeaderFooterText(rowText, repeatedEdgeTexts);
      if (edgeReason) {
        const foundNum = extractPrintedPageFromEdgeLine(rowText);
        if (foundNum !== null && detectedPrintedPage === null) {
          detectedPrintedPage = foundNum;
        }
        discarded.push({
          text: rowText,
          reason: edgeReason,
          x: Math.round(fullRow.x),
          y: Math.round(base.baselineY),
        });
        continue;
      }
    } else if (INLINE_RUNNING_HEADER_REGEXES.some(rx => rx.test(rowText))) {
      const foundNum = extractPrintedPageFromEdgeLine(rowText);
      if (foundNum !== null && detectedPrintedPage === null) {
        detectedPrintedPage = foundNum;
      }
      discarded.push({
        text: rowText,
        reason: 'cabecalho_rodape',
        x: Math.round(fullRow.x),
        y: Math.round(base.baselineY),
      });
      continue;
    }

    keptBaselines.push(base);
  }

  const keptItems = keptBaselines.flatMap(b => b.items).filter(it => it.str.trim() !== '');
  if (keptItems.length === 0) {
    return {
      hasText: false,
      columns: 0,
      gutterX: null,
      bodyFontSize: 0,
      lines: [],
      paragraphs: [],
      cleanText: '',
      discarded,
      hyphensJoined: 0,
      lineCount: 0,
      detectedPrintedPage,
    };
  }

  const bodyFontSize = computeBodyFontSize(keptItems);
  const baselineSegments = keptBaselines.map(b =>
    splitBaselineIntoSegments(b.items, pageWidth, typicalSpaceWidth)
  );

  const { columns, gutterX, gutterStart, gutterEnd } = detectColumnsAndGutter(baselineSegments, pageWidth);

  let orderedLines = [];
  if (columns === 1) {
    for (const segs of baselineSegments) {
      for (const seg of segs) {
        if (!seg.text) continue;
        orderedLines.push({
          text: seg.text,
          x: seg.x,
          y: seg.y,
          fontSize: seg.fontSize,
          isHeading: classifyIsHeading(seg, bodyFontSize),
          column: 0,
          isFullWidth: false,
        });
      }
    }
  } else {
    // Separa segmentos em largura total vs coluna esquerda / direita
    const fullWidthLines = [];
    const columnSegments = [];

    for (const segs of baselineSegments) {
      for (const seg of segs) {
        if (!seg.text) continue;
        const crossesGutter = seg.x < gutterStart && seg.xEnd > gutterEnd;
        const isHeading = classifyIsHeading(seg, bodyFontSize);
        if (crossesGutter) {
          fullWidthLines.push({
            text: seg.text,
            x: seg.x,
            y: seg.y,
            fontSize: seg.fontSize,
            isHeading,
            column: 0,
            isFullWidth: true,
          });
        } else {
          const centerX = (seg.x + seg.xEnd) / 2;
          const col = centerX < gutterX ? 1 : 2;
          columnSegments.push({
            text: seg.text,
            x: seg.x,
            y: seg.y,
            fontSize: seg.fontSize,
            isHeading,
            column: col,
            isFullWidth: false,
          });
        }
      }
    }

    // Ordena blocos de largura total de cima para baixo e intercala bandas das duas colunas
    fullWidthLines.sort((a, b) => b.y - a.y);
    let upperBound = Infinity;

    for (const fw of fullWidthLines) {
      const bandItems = columnSegments.filter(s => s.y < upperBound && s.y > fw.y);
      const left = bandItems.filter(s => s.column === 1).sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const right = bandItems.filter(s => s.column === 2).sort((a, b) => (b.y - a.y) || (a.x - b.x));
      orderedLines.push(...left, ...right, fw);
      upperBound = fw.y;
    }

    const tailItems = columnSegments.filter(s => s.y < upperBound);
    const tailLeft = tailItems.filter(s => s.column === 1).sort((a, b) => (b.y - a.y) || (a.x - b.x));
    const tailRight = tailItems.filter(s => s.column === 2).sort((a, b) => (b.y - a.y) || (a.x - b.x));
    orderedLines.push(...tailLeft, ...tailRight);
  }

  const { lines: finalLines, paragraphs, hyphensJoined } = buildParagraphs(orderedLines, bodyFontSize, hyphenExceptions);
  const cleanText = paragraphs.map(p => p.text).join('\n\n');

  return {
    hasText: true,
    columns,
    gutterX,
    bodyFontSize,
    lines: finalLines,
    paragraphs,
    cleanText,
    discarded,
    hyphensJoined,
    lineCount: finalLines.length,
    detectedPrintedPage,
  };
}

/**
 * Coleta textos nas faixas de borda (12%) que se repetem em múltiplas páginas
 * para descartá-los automaticamente como cabeçalhos/rodapés recorrentes.
 */
function findRepeatedEdgeTexts(pagesItems, pageDimensionsList = [], minOccurrences = 2) {
  const counts = new Map();
  for (let i = 0; i < pagesItems.length; i++) {
    const rawItems = pagesItems[i] || [];
    const dim = pageDimensionsList[i] || { width: 600, height: 800 };
    const H = dim.height || 800;
    const edgeItems = rawItems
      .filter(it => it && typeof it.str === 'string' && !isRotatedTransform(it.transform))
      .filter(it => it.y >= H * (1 - EXTENDED_EDGE_RATIO) || it.y <= H * EXTENDED_EDGE_RATIO)
      .map(it => ({
        ...it,
        str: normalizeDisplayText(it.str),
        w: it.w ?? it.width ?? 0,
        fontSize: it.fontSize || 10,
      }));
    const baselines = groupItemsByBaseline(edgeItems);
    const seenOnPage = new Set();
    for (const b of baselines) {
      const joined = joinSegmentItems(b.items, null).text.trim().toLowerCase();
      if (joined && !seenOnPage.has(joined)) {
        seenOnPage.add(joined);
        counts.set(joined, (counts.get(joined) || 0) + 1);
      }
    }
  }
  const repeated = new Set();
  for (const [text, count] of counts.entries()) {
    if (count >= minOccurrences) repeated.add(text);
  }
  return repeated;
}

module.exports = {
  DEFAULT_HYPHEN_EXCEPTIONS,
  normalizeDisplayText,
  normalizeForSearch,
  isRotatedTransform,
  extractPageLayout,
  findRepeatedEdgeTexts,
};
