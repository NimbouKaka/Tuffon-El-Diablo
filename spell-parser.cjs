// ============================================================
// spell-parser.cjs — Camada 3: reconhecimento e extração de
// blocos de magias (D&D 2014/2024, PT-BR e EN) a partir de
// linhas/parágrafos limpos de múltiplas páginas.
// Módulo CommonJS puro, sem Electron ou DOM.
// ============================================================

// Tabela de configuração centralizada no topo para calibração
// fácil a partir do diagnóstico real do livro do usuário.
const SPELL_PARSER_CONFIG = {
  minConfidence: 0.85,
  labels: {
    castingTime: [
      'tempo de conjuração',
      'tempo de conjuracao',
      'casting time',
    ],
    range: [
      'alcance',
      'range',
    ],
    components: [
      'componentes',
      'components',
    ],
    duration: [
      'duração',
      'duracao',
      'duration',
    ],
    higherLevels: [
      'em níveis superiores',
      'em niveis superiores',
      'usando um espaço de magia de nível superior',
      'usando um espaco de magia de nivel superior',
      'at higher levels',
      'using a higher-level spell slot',
    ],
  },
  cantripKeywords: ['truque', 'cantrip'],
  ritualKeywords: ['ritual'],
  schools: [
    'abjuração', 'abjuracao', 'abjuration',
    'adivinhação', 'adivinhacao', 'divination',
    'conjuração', 'conjuracao', 'conjuration',
    'encantamento', 'enchantment',
    'evocação', 'evocacao', 'evocation',
    'ilusão', 'ilusao', 'illusion',
    'necromancia', 'necromancy',
    'transmutação', 'transmutacao', 'transmutation',
  ],
};

function foldText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildLabelMatchers() {
  const coreKeys = ['castingTime', 'range', 'components', 'duration'];
  const allEntries = [];
  for (const key of coreKeys) {
    for (const alias of SPELL_PARSER_CONFIG.labels[key]) {
      allEntries.push({ key, alias });
    }
  }
  // Ordena do mais longo para o mais curto para evitar casamento parcial
  allEntries.sort((a, b) => b.alias.length - a.alias.length);
  return { coreKeys, allEntries };
}

const LABEL_MATCHERS = buildLabelMatchers();

function foldWithIndexMap(str) {
  const nfc = String(str || '').normalize('NFC');
  let folded = '';
  const map = [];
  for (let i = 0; i < nfc.length; i++) {
    const base = nfc[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (let j = 0; j < base.length; j++) {
      folded += base[j];
      map.push(i);
    }
  }
  return { nfc, folded, map };
}

function matchStatLabelAtStart(lineText) {
  const trimmed = String(lineText || '').trim();
  if (!trimmed) return null;
  const { nfc, folded, map } = foldWithIndexMap(trimmed);
  const foldedLower = folded.toLowerCase();

  for (const { key, alias } of LABEL_MATCHERS.allEntries) {
    const foldedAlias = foldText(alias);
    if (!foldedLower.startsWith(foldedAlias)) continue;
    const rawEnd = foldedAlias.length < map.length ? map[foldedAlias.length] : nfc.length;
    const after = nfc.slice(rawEnd).trimStart();
    if (after.startsWith(':') || after.startsWith('.')) {
      const value = after.slice(1).trim();
      return { key, value };
    }
  }
  return null;
}

function splitInlineStatLabels(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];

  const aliases = LABEL_MATCHERS.allEntries.map(e => escapeRegex(foldText(e.alias)));
  const rx = new RegExp(`(?:^|\\s)(${aliases.join('|')})\\s*:`, 'gi');

  const { nfc, folded, map } = foldWithIndexMap(raw);
  const matches = [];
  let m;
  while ((m = rx.exec(folded)) !== null) {
    const foldedStart = m[0].startsWith(' ') || m[0].startsWith('\t') ? m.index + 1 : m.index;
    matches.push(map[foldedStart] ?? 0);
  }

  if (matches.length <= 1) {
    return [nfc];
  }

  const parts = [];
  if (matches[0] > 0) {
    const prefix = nfc.slice(0, matches[0]).trim();
    if (prefix) parts.push(prefix);
  }
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i];
    const end = i + 1 < matches.length ? matches[i + 1] : nfc.length;
    const slice = nfc.slice(start, end).trim();
    if (slice) parts.push(slice);
  }
  return parts.length > 0 ? parts : [nfc];
}

function matchHigherLevelsAtStart(lineText) {
  const trimmed = String(lineText || '').trim();
  if (!trimmed) return null;
  const { nfc, folded, map } = foldWithIndexMap(trimmed);
  const foldedLower = folded.toLowerCase();
  for (const alias of SPELL_PARSER_CONFIG.labels.higherLevels) {
    const foldedAlias = foldText(alias);
    if (!foldedLower.startsWith(foldedAlias)) continue;
    const rawEnd = foldedAlias.length < map.length ? map[foldedAlias.length] : nfc.length;
    const rest = nfc.slice(rawEnd).trimStart();
    if (rest === '' || rest.startsWith('.') || rest.startsWith(':')) {
      return rest.replace(/^[.:]\s*/, '').trim();
    }
  }
  return null;
}

function normalizeSchoolName(rawSchool) {
  const trimmed = String(rawSchool || '').trim().replace(/[.,;]+$/, '');
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function findKnownSchool(text) {
  const folded = foldText(text);
  for (const school of SPELL_PARSER_CONFIG.schools) {
    const fSchool = foldText(school);
    const rx = new RegExp(`\\b${escapeRegex(fSchool)}\\b`, 'i');
    const match = rx.exec(folded);
    if (match) {
      // Recupera o trecho equivalente com acentuação se existir no dicionário
      const idx = match.index;
      const originalSlice = text.normalize('NFC').slice(idx, idx + school.length);
      return normalizeSchoolName(originalSlice || school);
    }
  }
  return '';
}

/**
 * Interpreta a linha de nível e escola da magia em PT-BR ou EN (2014 e 2024),
 * suportando truques sem número de nível, lista de classes entre parênteses e marcação (ritual).
 */
function parseLevelAndSchool(lineText) {
  const raw = String(lineText || '').trim();
  if (!raw) return null;

  // Extrai conteúdo entre parênteses (ex.: classes e/ou ritual)
  let ritual = false;
  const classGroups = [];
  const withoutParens = raw.replace(/\(([^)]+)\)/g, (_full, inner) => {
    const parts = inner.split(',').map(p => p.trim()).filter(Boolean);
    const keptParts = [];
    for (const part of parts) {
      if (SPELL_PARSER_CONFIG.ritualKeywords.includes(foldText(part))) {
        ritual = true;
      } else {
        keptParts.push(part);
      }
    }
    if (keptParts.length > 0) {
      classGroups.push(keptParts.join(', '));
    }
    return ' ';
  }).replace(/\s{2,}/g, ' ').trim();

  const folded = foldText(withoutParens);
  if (/\britual\b/.test(folded)) {
    ritual = true;
  }

  let level = null;
  const isCantrip = SPELL_PARSER_CONFIG.cantripKeywords.some(kw =>
    new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(folded)
  );
  if (isCantrip) {
    level = 0;
  } else {
    const ptMatch = folded.match(/\b([1-9])\s*[º°o]?\s*(?:circulo|nivel)\b/) ||
      folded.match(/\bnivel\s+([1-9])\b/);
    const enMatch = folded.match(/\b([1-9])(?:st|nd|rd|th)[-\s]*level\b/) ||
      folded.match(/\blevel\s+([1-9])\b/);
    const match = ptMatch || enMatch;
    if (match) {
      level = Number(match[1]);
    }
  }

  // Para escola, verifica primeiro fora dos parênteses (ex.: "Truque de Evocação (Mago)")
  // e depois dentro de parênteses caso seja formato "Cantrip (Evocation)"
  let school = findKnownSchool(withoutParens);
  if (!school && classGroups.length > 0) {
    for (const grp of classGroups) {
      const candidate = findKnownSchool(grp);
      if (candidate) {
        school = candidate;
        break;
      }
    }
  }

  if (level === null && !school) {
    return null;
  }

  // Se algum grupo entre parênteses era na verdade só a escola ("Truque (Evocação)"), não o trata como classe
  const classes = classGroups
    .filter(grp => foldText(grp) !== foldText(school))
    .join(', ');

  return {
    level,
    school,
    classes,
    ritual,
    raw,
  };
}

function buildInputLines(pages) {
  if (!Array.isArray(pages)) return [];
  const out = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pageObj = pages[pIdx];
    if (!pageObj || typeof pageObj !== 'object') continue;
    const pageNumber = Number.isInteger(pageObj.pageNumber)
      ? pageObj.pageNumber
      : (Number.isInteger(pageObj.pdfPage) ? pageObj.pdfPage : pIdx + 1);
    const printedPage = Number.isInteger(pageObj.printedPage) ? pageObj.printedPage : null;

    let rawLines = [];
    if (Array.isArray(pageObj.lines) && pageObj.lines.length > 0) {
      rawLines = pageObj.lines.map(l => {
        if (typeof l === 'string') return { text: l, isHeading: false, startsParagraph: false };
        return {
          text: String(l?.text || ''),
          isHeading: Boolean(l?.isHeading),
          startsParagraph: Boolean(l?.startsParagraph),
        };
      });
    } else if (Array.isArray(pageObj.paragraphs) && pageObj.paragraphs.length > 0) {
      rawLines = pageObj.paragraphs.map(p => {
        if (typeof p === 'string') return { text: p, isHeading: false, startsParagraph: true };
        return {
          text: String(p?.text || ''),
          isHeading: Boolean(p?.isHeading),
          startsParagraph: true,
        };
      });
    } else if (typeof pageObj.text === 'string' && pageObj.text.trim()) {
      rawLines = pageObj.text.split(/\r?\n/).map((line, idx, arr) => ({
        text: line,
        isHeading: false,
        startsParagraph: idx === 0 || arr[idx - 1].trim() === '',
      }));
    }

    for (const item of rawLines) {
      const trimmed = item.text.trim();
      if (!trimmed) continue;
      const expanded = splitInlineStatLabels(trimmed);
      expanded.forEach((part, subIdx) => {
        out.push({
          text: part,
          isHeading: subIdx === 0 ? item.isHeading : false,
          startsParagraph: subIdx === 0 ? item.startsParagraph : true,
          pageNumber,
          printedPage,
        });
      });
    }
  }

  return out;
}

function isLikelyStatContinuation(lineText) {
  const trimmed = lineText.trim();
  if (!trimmed) return false;
  if (matchStatLabelAtStart(trimmed) || matchHigherLevelsAtStart(trimmed) !== null) return false;
  if (parseLevelAndSchool(trimmed)) return false;
  return /^[a-zà-ÿ0-9(,]/.test(trimmed) || /\)$/.test(trimmed);
}

function extractComponentsAndMaterial(rawValue) {
  const text = String(rawValue || '').trim();
  const matMatch = text.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (matMatch) {
    return {
      full: text,
      material: matMatch[2].trim(),
    };
  }
  return {
    full: text,
    material: '',
  };
}

function looksLikeValidSpellName(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (/^\d+$/.test(trimmed)) return false;
  if (matchStatLabelAtStart(trimmed)) return false;
  if (matchHigherLevelsAtStart(trimmed) !== null) return false;
  if (parseLevelAndSchool(trimmed)) return false;
  if (/[.;!?]\s*$/.test(trimmed) && trimmed.length > 40) return false;
  return true;
}

function joinLinesToParagraphs(bodyLines) {
  if (bodyLines.length === 0) return '';
  const paragraphs = [];
  let current = '';

  for (let i = 0; i < bodyLines.length; i++) {
    const l = bodyLines[i];
    const txt = l.text.trim();
    if (!txt) continue;
    if (!current) {
      current = txt;
    } else if (l.startsParagraph) {
      paragraphs.push(current);
      current = txt;
    } else {
      current += ` ${txt}`;
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs.join('\n\n').trim();
}

function formatLevelSchoolDisplay(levelSchool) {
  if (!levelSchool) return '';
  if (levelSchool.raw) return levelSchool.raw;
  const lvl = levelSchool.level === 0 ? 'Truque' : `${levelSchool.level}º círculo`;
  return levelSchool.school ? `${lvl} · ${levelSchool.school}` : lvl;
}

/**
 * Analisa linhas/parágrafos de várias páginas e devolve os blocos de magia
 * reconhecidos e os candidatos duvidosos/não reconhecidos.
 */
function parseSpellBlocks(pages, options = {}) {
  const minConfidence = typeof options.minConfidence === 'number'
    ? options.minConfidence
    : SPELL_PARSER_CONFIG.minConfidence;

  if (!Array.isArray(pages) || pages.length === 0) {
    return { blocks: [], unrecognized: [] };
  }

  const lines = buildInputLines(pages);
  if (lines.length === 0) {
    return { blocks: [], unrecognized: [] };
  }

  // Passo 1: identifica cada linha que inicia com um rótulo de magia
  const labelPositions = [];
  for (let i = 0; i < lines.length; i++) {
    const matched = matchStatLabelAtStart(lines[i].text);
    if (matched) {
      labelPositions.push({ index: i, key: matched.key, value: matched.value });
    }
  }

  if (labelPositions.length === 0) {
    return { blocks: [], unrecognized: [] };
  }

  // Passo 2: agrupa rótulos em clusters pertencentes ao mesmo bloco de magia
  const clusters = [];
  let currentCluster = null;

  for (const pos of labelPositions) {
    if (
      !currentCluster ||
      (pos.index - currentCluster.lastIndex > 6) ||
      currentCluster.seenKeys.has(pos.key)
    ) {
      if (currentCluster) clusters.push(currentCluster);
      currentCluster = {
        firstIndex: pos.index,
        lastIndex: pos.index,
        seenKeys: new Set([pos.key]),
        entries: [pos],
      };
    } else {
      currentCluster.lastIndex = pos.index;
      currentCluster.seenKeys.add(pos.key);
      currentCluster.entries.push(pos);
    }
  }
  if (currentCluster) clusters.push(currentCluster);

  // Passo 3: para cada cluster, determina início do cabeçalho (nome + nível/escola)
  const resolvedHeaders = [];
  let minAllowedHeaderIndex = 0;

  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const cluster = clusters[cIdx];

    if (cluster.seenKeys.size === 1) {
      // Rótulo isolado sem outros rótulos próximos -> suspeito / não reconhecido
      resolvedHeaders.push({
        cluster,
        isolated: true,
        headerStartIndex: cluster.firstIndex,
        name: '',
        levelSchool: null,
        statsEndIndex: cluster.lastIndex,
      });
      minAllowedHeaderIndex = cluster.lastIndex + 1;
      continue;
    }

    let levelSchool = null;
    let levelSchoolIndex = -1;
    let name = '';
    let nameIndex = -1;

    // Procura até 4 linhas acima do primeiro rótulo
    const searchFrom = Math.max(minAllowedHeaderIndex, cluster.firstIndex - 4);
    for (let idx = cluster.firstIndex - 1; idx >= searchFrom; idx--) {
      const candidateText = lines[idx].text.trim();
      if (!levelSchool) {
        const parsedLS = parseLevelAndSchool(candidateText);
        if (parsedLS) {
          levelSchool = parsedLS;
          levelSchoolIndex = idx;
          continue;
        }
      }
      if (!name && looksLikeValidSpellName(candidateText)) {
        name = candidateText;
        nameIndex = idx;
        break;
      }
    }

    // Se havia nome na linha logo acima de levelSchool, mas apareceu antes de checar levelSchool:
    if (levelSchoolIndex > searchFrom && !name) {
      const candidateText = lines[levelSchoolIndex - 1].text.trim();
      if (looksLikeValidSpellName(candidateText)) {
        name = candidateText;
        nameIndex = levelSchoolIndex - 1;
      }
    }

    const headerStartIndex = [nameIndex, levelSchoolIndex, cluster.firstIndex]
      .filter(i => i >= 0)
      .reduce((min, v) => Math.min(min, v), cluster.firstIndex);

    resolvedHeaders.push({
      cluster,
      isolated: false,
      headerStartIndex,
      name,
      levelSchool,
      statsEndIndex: cluster.lastIndex,
    });

    minAllowedHeaderIndex = cluster.lastIndex + 1;
  }

  // Passo 4: extrai campos e corpo até o início do próximo bloco
  const blocks = [];
  const unrecognized = [];

  for (let hIdx = 0; hIdx < resolvedHeaders.length; hIdx++) {
    const item = resolvedHeaders[hIdx];
    const originLine = lines[item.headerStartIndex] || lines[item.cluster.firstIndex];
    const originPage = originLine.pageNumber;
    const nextHeaderStart = hIdx + 1 < resolvedHeaders.length
      ? resolvedHeaders[hIdx + 1].headerStartIndex
      : lines.length;

    if (item.isolated) {
      unrecognized.push({
        page: originPage,
        name: '',
        reason: 'Rótulo isolado sem bloco completo de magia',
        confidence: 0.15,
        rawText: lines[item.cluster.firstIndex].text,
      });
      continue;
    }

    // Extrai valores dos rótulos dentro do intervalo [firstIndex .. lastIndex]
    // aceitando continuação de linha (ex.: componentes materiais que quebram linha)
    const stats = {
      castingTime: '',
      range: '',
      components: '',
      material: '',
      duration: '',
    };

    let activeKey = null;
    let bodyStartIndex = item.cluster.lastIndex + 1;

    for (let i = item.cluster.firstIndex; i < nextHeaderStart; i++) {
      const text = lines[i].text.trim();
      const matched = matchStatLabelAtStart(text);
      if (matched) {
        activeKey = matched.key;
        stats[activeKey] = matched.value;
        bodyStartIndex = i + 1;
        continue;
      }
      if (i <= item.cluster.lastIndex && activeKey) {
        stats[activeKey] = `${stats[activeKey]} ${text}`.trim();
        bodyStartIndex = i + 1;
        continue;
      }
      // Logo após o último rótulo, verifica continuação de parênteses abertos (ex.: material)
      if (
        activeKey === 'components' &&
        /\([^)]*$/.test(stats.components) &&
        isLikelyStatContinuation(text)
      ) {
        stats.components = `${stats.components} ${text}`.trim();
        bodyStartIndex = i + 1;
        continue;
      }
      break;
    }

    if (stats.components) {
      const compParsed = extractComponentsAndMaterial(stats.components);
      stats.components = compParsed.full;
      stats.material = compParsed.material;
    }

    // Separa corpo principal e seção "Em Níveis Superiores"
    const descLines = [];
    const higherLines = [];
    let inHigherLevels = false;

    for (let i = bodyStartIndex; i < nextHeaderStart; i++) {
      const lineObj = lines[i];
      const higherStart = matchHigherLevelsAtStart(lineObj.text);
      if (higherStart !== null) {
        inHigherLevels = true;
        if (higherStart) {
          higherLines.push({ ...lineObj, text: higherStart, startsParagraph: true });
        }
        continue;
      }
      if (inHigherLevels) {
        higherLines.push(lineObj);
      } else {
        descLines.push(lineObj);
      }
    }

    const description = joinLinesToParagraphs(descLines);
    const higherLevels = joinLinesToParagraphs(higherLines);

    // Cálculo de confiança
    const coreCount = ['castingTime', 'range', 'components', 'duration']
      .filter(k => Boolean(stats[k])).length;

    let confidence = 0;
    if (coreCount === 4) confidence += 0.35;
    else if (coreCount === 3) confidence += 0.15;
    else confidence += 0.05;

    if (item.name) confidence += 0.20;
    if (item.levelSchool && item.levelSchool.level !== null && item.levelSchool.school) {
      confidence += 0.20;
    } else if (item.levelSchool) {
      confidence += 0.10;
    }

    if (description.length >= 12) confidence += 0.25;
    else if (description.length > 0) confidence += 0.05;

    confidence = Math.round(confidence * 100) / 100;

    const block = {
      name: item.name,
      level: item.levelSchool ? item.levelSchool.level : null,
      school: item.levelSchool ? item.levelSchool.school : '',
      classes: item.levelSchool ? item.levelSchool.classes : '',
      ritual: item.levelSchool ? item.levelSchool.ritual : false,
      levelSchoolRaw: formatLevelSchoolDisplay(item.levelSchool),
      castingTime: stats.castingTime,
      range: stats.range,
      components: stats.components,
      material: stats.material,
      duration: stats.duration,
      text: description,
      higherLevels,
      page: originPage,
      confidence,
    };

    if (confidence >= minConfidence && coreCount === 4 && item.name && description.length >= 12) {
      blocks.push(block);
    } else {
      const reasons = [];
      if (coreCount < 4) reasons.push(`rótulos incompletos (${coreCount}/4)`);
      if (!item.name) reasons.push('nome não identificado');
      if (!item.levelSchool || item.levelSchool.level === null || !item.levelSchool.school) {
        reasons.push('nível/escola ausente ou ambíguo');
      }
      if (description.length < 12) reasons.push('texto ausente ou cortado');

      const rawSlice = lines
        .slice(item.headerStartIndex, Math.min(nextHeaderStart, item.headerStartIndex + 12))
        .map(l => l.text)
        .join('\n');

      unrecognized.push({
        page: originPage,
        name: item.name || '',
        reason: reasons.join('; ') || 'baixa confiança',
        confidence,
        rawText: rawSlice,
        partial: block,
      });
    }
  }

  return { blocks, unrecognized };
}

module.exports = {
  SPELL_PARSER_CONFIG,
  parseLevelAndSchool,
  parseSpellBlocks,
};
