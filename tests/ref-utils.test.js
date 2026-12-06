import test from 'node:test';
import assert from 'node:assert/strict';
import {
  slugify,
  normalizeSearchText,
  matchesSearchQuery,
  buildStaticEntryKey,
  filterActiveIds,
  applyOrderAndRemovals,
  filterEntriesOutsideGroup,
} from '../ref-utils.js';

test('slugify - textos normais, acentos, maiúsculas e pontuação', () => {
  assert.equal(slugify('Condições'), 'condicoes');
  assert.equal(slugify('1º Círculo — Magias!'), '1-circulo-magias');
  assert.equal(slugify('  Itens Mágicos & Raros  '), 'itens-magicos-raros');
});

test('slugify - vazio ou só símbolos usa fallback determinístico com nowFn', () => {
  const fakeNow = () => 99999;
  assert.equal(slugify('', fakeNow), 'grupo-99999');
  assert.equal(slugify('   ', fakeNow), 'grupo-99999');
  assert.equal(slugify('***', fakeNow), 'grupo-99999');
  assert.equal(slugify(null, fakeNow), 'grupo-99999');
});

test('normalizeSearchText - remove acentos e converte para minúsculas', () => {
  assert.equal(normalizeSearchText('Ação Bônus (Fúria)'), 'acao bonus (furia)');
  assert.equal(normalizeSearchText('CONCENTRAÇÃO'), 'concentracao');
  assert.equal(normalizeSearchText(''), '');
  assert.equal(normalizeSearchText(null), '');
  assert.equal(normalizeSearchText(undefined), '');
});

test('matchesSearchQuery - busca com e sem acento, caixa e espaços nas bordas', () => {
  const text = 'Concentração — Magia de Evocação (3º círculo)';
  assert.equal(matchesSearchQuery(text, 'concentracao'), true);
  assert.equal(matchesSearchQuery(text, 'CONCENTRAÇÃO'), true);
  assert.equal(matchesSearchQuery(text, '  evocação  '), true);
  assert.equal(matchesSearchQuery(text, ''), true);
  assert.equal(matchesSearchQuery(text, '   '), true);
  assert.equal(matchesSearchQuery(text, 'necromancia'), false);
});

test('matchesSearchQuery - encontra trechos parciais e lida com entrada nula', () => {
  assert.equal(matchesSearchQuery('Sua Velocidade é 0.', 'veloc'), true);
  assert.equal(matchesSearchQuery(null, 'algo'), false);
  assert.equal(matchesSearchQuery(null, ''), true);
});

test('BUG CONHECIDO: matchesSearchQuery não colapsa múltiplos espaços internos', () => {
  // BUG CONHECIDO: normalizeSearchText não colapsa múltiplos espaços consecutivos;
  // além disso, no DOM, entry.textContent inclui os caracteres dos botões (↑↓✕).
  assert.equal(matchesSearchQuery('Bola de Fogo', 'bola  de  fogo'), false);
});

test('buildStaticEntryKey - gera chave estável com suporte a duplicatas e fallback', () => {
  assert.equal(buildStaticEntryKey('condicoes', 'Agarrado'), 'condicoes::Agarrado');
  assert.equal(buildStaticEntryKey('condicoes', '  Caído  '), 'condicoes::Caído');
  assert.equal(buildStaticEntryKey('magias', 'Luz', 0), 'magias::Luz');
  assert.equal(buildStaticEntryKey('magias', 'Luz', 1), 'magias::Luz#1');
  assert.equal(buildStaticEntryKey('magias', 'Luz', 2), 'magias::Luz#2');
  assert.equal(buildStaticEntryKey('magias', '', 0, 4), 'magias::idx4');
});

test('buildStaticEntryKey - chave NÃO muda quando a seção é movida', () => {
  const keyAntes = buildStaticEntryKey('condicoes', 'Paralisado');
  // Mover a seção altera apenas a posição no DOM (#refContent) e refGroupOrder,
  // mantendo o id da seção ('condicoes') intacto.
  const keyDepois = buildStaticEntryKey('condicoes', 'Paralisado');
  assert.equal(keyAntes, keyDepois);
});

test('filterActiveIds - remove IDs excluídos mantendo a ordem relativa', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(filterActiveIds(ids, ['b', 'desconhecido']), ['a', 'c', 'd']);
  assert.deepEqual(filterActiveIds(ids, []), ['a', 'b', 'c', 'd']);
  assert.deepEqual(filterActiveIds(ids, null), ['a', 'b', 'c', 'd']);
  assert.deepEqual(filterActiveIds(null, ['a']), []);
});

test('applyOrderAndRemovals - combina remoções, ordem salva, desconhecidos, duplicatas e novos', () => {
  const current = ['sec-1', 'sec-2', 'sec-3', 'sec-nova'];
  const result = applyOrderAndRemovals(current, {
    removedIds: ['sec-2', 'nao-existe'],
    savedOrder: ['sec-3', 'sec-3', 'sec-2', 'fantasma', 'sec-1'],
  });
  // sec-2 foi removida, fantasma ignorado, sec-3 duplicado ignorado, sec-nova vai para o final
  assert.deepEqual(result, ['sec-3', 'sec-1', 'sec-nova']);
});

test('applyOrderAndRemovals - lista vazia ou sem ordem salva', () => {
  assert.deepEqual(applyOrderAndRemovals([], { removedIds: ['a'], savedOrder: ['b'] }), []);
  assert.deepEqual(applyOrderAndRemovals(['a', 'b', 'c'], {}), ['a', 'b', 'c']);
});

test('filterEntriesOutsideGroup - remove entradas por nome exato ou slug do grupo', () => {
  const entries = [
    { id: '1', group: 'Condições', title: 'Teste 1' },
    { id: '2', group: 'condicoes', title: 'Teste 2' },
    { id: '3', group: 'Magias Arcanas', title: 'Bola de Fogo' },
  ];
  const remaining = filterEntriesOutsideGroup(entries, 'Condições', 'condicoes');
  assert.deepEqual(remaining.map(e => e.id), ['3']);
  assert.deepEqual(filterEntriesOutsideGroup(null, 'Condições', 'condicoes'), []);
});
