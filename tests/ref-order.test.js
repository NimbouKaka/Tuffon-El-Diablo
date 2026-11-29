import test from 'node:test';
import assert from 'node:assert/strict';
import { moveItem, applySavedOrder } from '../ref-order.js';

test('moveItem - mover no meio da lista (subir e descer)', () => {
  const original = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItem(original, 'b', -1), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moveItem(original, 'b', 1), ['a', 'c', 'b', 'd']);
  // Garante imutabilidade da lista original
  assert.deepEqual(original, ['a', 'b', 'c', 'd']);
});

test('moveItem - mover no início e no fim não tem efeito', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(list, 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'c', 1), ['a', 'b', 'c']);
});

test('moveItem - delta inválido, id inexistente e lista vazia/inválida', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(list, 'b', 0), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'b', 1.5), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'b', NaN), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'b', '1'), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'b', null), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'z', 1), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'a', 5), ['a', 'b', 'c']);
  assert.deepEqual(moveItem(list, 'c', -5), ['a', 'b', 'c']);
  assert.deepEqual(moveItem([], 'a', 1), []);
  assert.deepEqual(moveItem(null, 'a', 1), []);
});

test('applySavedOrder - ordena conforme salvo e ignora desconhecidos', () => {
  const current = ['a', 'b', 'c'];
  const saved = ['c', 'inexistente', 'a', 'outro-desconhecido', 'b'];
  assert.deepEqual(applySavedOrder(current, saved), ['c', 'a', 'b']);
});

test('applySavedOrder - ids novos ausentes do salvo vão para o final', () => {
  const current = ['a', 'b', 'c', 'd', 'e'];
  const saved = ['c', 'a'];
  assert.deepEqual(applySavedOrder(current, saved), ['c', 'a', 'b', 'd', 'e']);
});

test('applySavedOrder - ignora duplicatas no salvo', () => {
  const current = ['a', 'b', 'c'];
  const saved = ['b', 'b', 'a', 'b', 'c'];
  assert.deepEqual(applySavedOrder(current, saved), ['b', 'a', 'c']);
});

test('applySavedOrder - lista vazia e ordem salva vazia/nula', () => {
  assert.deepEqual(applySavedOrder([], ['a', 'b']), []);
  assert.deepEqual(applySavedOrder(null, ['a']), []);
  assert.deepEqual(applySavedOrder(['a', 'b', 'c'], []), ['a', 'b', 'c']);
  assert.deepEqual(applySavedOrder(['a', 'b', 'c'], null), ['a', 'b', 'c']);
});
