// ============================================================
// migrations.js — Versionamento e migração do estado da ficha.
// Módulo puro em JavaScript, sem referências ao DOM ou Electron.
// ============================================================

export const SCHEMA_VERSION = 5;

export const MIGRATIONS = {
  // v1 (fichas sem schemaVersion explícito) -> v2:
  // Garante campos do sistema de Fome & Sede caso ausentes.
  1: (state) => {
    state.fields = state.fields || {};
    if (state.fields.foodToday === undefined) state.fields.foodToday = '2';
    if (state.fields.waterToday === undefined) state.fields.waterToday = '2';
    if (state.fields.hungerDaysWithoutFood === undefined) state.fields.hungerDaysWithoutFood = '0';
    return state;
  },
  // v2 -> v3: introduz o campo refOrder para ordenação de entradas do Compêndio.
  2: (state) => {
    if (!state.refOrder || typeof state.refOrder !== 'object' || Array.isArray(state.refOrder)) {
      state.refOrder = {};
    }
    return state;
  },
  // v3 -> v4: introduz ordenação e exclusão de seções inteiras do Compêndio.
  3: (state) => {
    if (!Array.isArray(state.refGroupOrder)) {
      state.refGroupOrder = [];
    }
    if (!Array.isArray(state.removedGroupIds)) {
      state.removedGroupIds = [];
    }
    return state;
  },
  // v4 -> v5: introduz mapeamento de páginas do livro por entrada do Compêndio.
  4: (state) => {
    if (!state.refPages || typeof state.refPages !== 'object' || Array.isArray(state.refPages)) {
      state.refPages = {};
    }
    return state;
  },
};

/**
 * Aplica, em sequência, todas as migrações necessárias para levar `state`
 * até a versão mais recente (SCHEMA_VERSION).
 * Preserva campos existentes e não lança erro com entradas inválidas.
 */
export function migrateState(state) {
  if (!state || typeof state !== 'object') return state;
  let version = state.schemaVersion || 1;
  while (version < SCHEMA_VERSION) {
    const migrate = MIGRATIONS[version];
    if (!migrate) break;
    state = migrate(state);
    version += 1;
  }
  state.schemaVersion = SCHEMA_VERSION;
  return state;
}
