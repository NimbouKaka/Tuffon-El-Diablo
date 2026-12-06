// ============================================================
// state-utils.js — Utilitários puros de persistência/estado.
// Sem referências a DOM (document/window) ou Electron.
// ============================================================

import { migrateState } from './migrations.js';

/**
 * Converte um nome de personagem em um nome de arquivo seguro (sem acentos,
 * espaços ou pontuação). Preserva exatamente a lógica histórica de persistence.js.
 */
export function slugForFilename(text) {
  return (text || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'ficha';
}

/**
 * Cria versão com debounce de `fn`. Aceita timers injetáveis para testes
 * unitários determinísticos (mock timers ou stubs).
 */
export function debounce(fn, delay, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let t;
  return (...args) => {
    clearTimer(t);
    t = setTimer(() => fn(...args), delay);
  };
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeRefPageValue(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 && value <= 99999 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999 ? parsed : null;
  }
  return null;
}

export function normalizeRefPages(raw) {
  if (!isPlainObject(raw)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!key || typeof key !== 'string') continue;
    const page = sanitizeRefPageValue(val);
    if (page !== null) clean[key] = page;
  }
  return clean;
}

/**
 * Valida e normaliza um estado carregado ou importado:
 * - Rejeita null, undefined, primitivos e arrays (retorna null).
 * - Aceita fichas legadas (ex.: v1 sem schemaVersion) e executa migrateState().
 * - Garante tipos padrão para campos de coleção sem sobrescrever valores válidos.
 */
export function normalizeState(rawState) {
  if (!isPlainObject(rawState)) return null;

  const cloned = structuredClone(rawState);
  const migrated = migrateState(cloned);
  if (!isPlainObject(migrated)) return null;

  if (!isPlainObject(migrated.fields)) migrated.fields = {};
  if (!Array.isArray(migrated.customRefEntries)) migrated.customRefEntries = [];
  if (!Array.isArray(migrated.removedEntryKeys)) migrated.removedEntryKeys = [];
  if (!isPlainObject(migrated.refOrder)) migrated.refOrder = {};
  if (!Array.isArray(migrated.refGroupOrder)) migrated.refGroupOrder = [];
  if (!Array.isArray(migrated.removedGroupIds)) migrated.removedGroupIds = [];
  migrated.refPages = normalizeRefPages(migrated.refPages);

  return migrated;
}
