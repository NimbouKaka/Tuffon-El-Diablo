// ============================================================
// ref-utils.js — Utilitários puros para o Compêndio de Classes e
// Magias (slug, normalização de busca, chaves de entrada e
// aplicação de remoções/ordem sobre listas de IDs).
// Sem referências a DOM (document/window) ou Electron.
// ============================================================

import { applySavedOrder } from './ref-order.js';

/**
 * Gera um identificador slug amigável a partir do nome da categoria.
 */
export function slugify(text, nowFn = Date.now) {
  return (text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || `grupo-${nowFn()}`;
}

/**
 * Remove acentuação e converte para minúsculas para comparação de busca.
 */
export function normalizeSearchText(str) {
  return (str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Verifica se o texto (nome/tag/descrição) de uma entrada corresponde à consulta.
 */
export function matchesSearchQuery(entryText, query) {
  const q = normalizeSearchText((query || '').trim());
  if (!q) return true;
  return normalizeSearchText(entryText).includes(q);
}

/**
 * Gera chave estável para uma entrada estática com base no ID da seção e no título
 * (mantendo o formato exato usado em fichas salvas para preservar removedEntryKeys/refOrder).
 */
export function buildStaticEntryKey(blockId, title, dupIdx = 0, fallbackIdx = 0) {
  const cleanTitle = (title || '').trim();
  if (cleanTitle) {
    return `${blockId}::${cleanTitle}${dupIdx > 0 ? `#${dupIdx}` : ''}`;
  }
  return `${blockId}::idx${fallbackIdx}`;
}

/**
 * Filtra uma lista de IDs removendo os que constam em `removedIds`.
 */
export function filterActiveIds(ids, removedIds) {
  if (!Array.isArray(ids)) return [];
  if (!Array.isArray(removedIds) || removedIds.length === 0) return [...ids];
  const removedSet = new Set(removedIds);
  return ids.filter(id => !removedSet.has(id));
}

/**
 * Aplica exclusões e ordenação salva sobre uma lista de IDs (seções ou entradas).
 */
export function applyOrderAndRemovals(currentIds, { removedIds = [], savedOrder = [] } = {}) {
  const active = filterActiveIds(currentIds, removedIds);
  return applySavedOrder(active, savedOrder);
}

/**
 * Filtra entradas personalizadas removendo as pertencentes ao grupo excluído.
 */
export function filterEntriesOutsideGroup(entries, groupName, groupId) {
  if (!Array.isArray(entries)) return [];
  return entries.filter(
    e => e && e.group !== groupName && slugify(e.group) !== groupId
  );
}
