// ============================================================
// ref-order.js — Lógica pura de ordenação para seções e entradas
// do Compêndio de Classes e Magias.
// Sem referências a DOM (document/window) ou Electron.
// ============================================================

/**
 * Move o elemento com `id` dentro de `list` por `delta` posições (-1 = subir, +1 = descer).
 * Retorna um novo array sem mutar `list`.
 * Se `list` for inválida, `id` não existir, `delta` não for inteiro diferente de 0,
 * ou a posição destino sair dos limites [0, list.length - 1], retorna cópia inalterada.
 */
export function moveItem(list, id, delta) {
  if (!Array.isArray(list)) return [];
  const copy = [...list];
  if (!Number.isInteger(delta) || delta === 0) return copy;

  const index = copy.indexOf(id);
  if (index === -1) return copy;

  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= copy.length) return copy;

  const [item] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, item);
  return copy;
}

/**
 * Ordena `currentIds` seguindo a ordem definida em `savedOrder`.
 * - IDs em `savedOrder` que não existem em `currentIds` são ignorados.
 * - Duplicatas em `savedOrder` são ignoradas (vale a primeira ocorrência).
 * - IDs presentes em `currentIds` mas ausentes de `savedOrder` vão para o final,
 *   na sua ordem relativa original.
 */
export function applySavedOrder(currentIds, savedOrder) {
  if (!Array.isArray(currentIds) || currentIds.length === 0) return [];
  const uniqueCurrent = [];
  const remaining = new Set();
  for (const id of currentIds) {
    if (!remaining.has(id)) {
      remaining.add(id);
      uniqueCurrent.push(id);
    }
  }

  if (!Array.isArray(savedOrder) || savedOrder.length === 0) {
    return uniqueCurrent;
  }

  const ordered = [];
  for (const id of savedOrder) {
    if (remaining.has(id)) {
      ordered.push(id);
      remaining.delete(id);
    }
  }

  for (const id of uniqueCurrent) {
    if (remaining.has(id)) {
      ordered.push(id);
    }
  }

  return ordered;
}
