import test from 'node:test';
import assert from 'node:assert/strict';
import { slugForFilename, debounce, normalizeState } from '../state-utils.js';
import { migrateState } from '../migrations.js';

test('slugForFilename - nomes normais e com acentos/símbolos', () => {
  assert.equal(slugForFilename('Tufo El Diablo'), 'Tufo_El_Diablo');
  assert.equal(slugForFilename('João Ataíde (Mago!)'), 'Joao_Ataide_Mago');
  assert.equal(slugForFilename('  Kaelen-Vex_02  '), 'Kaelen-Vex_02');
});

test('slugForFilename - vazios, null, undefined e só símbolos caem em "ficha"', () => {
  assert.equal(slugForFilename(''), 'ficha');
  assert.equal(slugForFilename('   '), 'ficha');
  assert.equal(slugForFilename('!!!@@@'), 'ficha');
  assert.equal(slugForFilename('___'), 'ficha');
  assert.equal(slugForFilename(null), 'ficha');
  assert.equal(slugForFilename(undefined), 'ficha');
});

test('normalizeState - rejeita null, undefined, primitivos e arrays', () => {
  assert.equal(normalizeState(null), null);
  assert.equal(normalizeState(undefined), null);
  assert.equal(normalizeState('string'), null);
  assert.equal(normalizeState(123), null);
  assert.equal(normalizeState(true), null);
  assert.equal(normalizeState([]), null);
  assert.equal(normalizeState([{ fields: {} }]), null);
});

test('BUG CONHECIDO: migrateState() aceita arrays diretamente como object', () => {
  // BUG CONHECIDO: em migrations.js, `typeof [] === 'object'`, então migrateState([])
  // não rejeita arrays e anexa propriedades ao array. normalizeState() protege contra isso.
  const arr = [];
  const res = migrateState(arr);
  assert.equal(Array.isArray(res), true);
  assert.equal(res.schemaVersion, 5);
});

test('normalizeState - aceita ficha legada v1 sem schemaVersion e preenche padrões', () => {
  const v1 = {
    fields: { name: 'Thorin', level: '4' },
    abilities: [16, 10, 16, 8, 12, 10],
  };
  const norm = normalizeState(v1);
  assert.equal(norm.schemaVersion, 5);
  assert.equal(norm.fields.name, 'Thorin');
  assert.equal(norm.fields.level, '4');
  assert.equal(norm.fields.foodToday, '2');
  assert.equal(norm.fields.waterToday, '2');
  assert.equal(norm.fields.hungerDaysWithoutFood, '0');
  assert.deepEqual(norm.customRefEntries, []);
  assert.deepEqual(norm.removedEntryKeys, []);
  assert.deepEqual(norm.refOrder, {});
  assert.deepEqual(norm.refGroupOrder, []);
  assert.deepEqual(norm.removedGroupIds, []);
  assert.deepEqual(norm.refPages, {});
  // Não muta o objeto original
  assert.equal(v1.schemaVersion, undefined);
});

test('normalizeState - ficha v2 e atual não sobrescrevem dados existentes', () => {
  const v2 = {
    schemaVersion: 2,
    fields: { name: 'Lyra', foodToday: '1' },
    customRefEntries: [{ id: 'c1', group: 'Magias', title: 'Luz', description: '...' }],
    removedEntryKeys: ['condicoes::Surdo'],
  };
  const norm = normalizeState(v2);
  assert.equal(norm.schemaVersion, 5);
  assert.equal(norm.fields.foodToday, '1');
  assert.equal(norm.customRefEntries.length, 1);
  assert.deepEqual(norm.removedEntryKeys, ['condicoes::Surdo']);
  assert.deepEqual(norm.refOrder, {});
  assert.deepEqual(norm.refGroupOrder, []);
  assert.deepEqual(norm.removedGroupIds, []);
  assert.deepEqual(norm.refPages, {});
});

test('normalizeState - corrige tipos corrompidos de coleções sem apagar o restante', () => {
  const corrupted = {
    schemaVersion: 5,
    fields: 'nao-objeto',
    customRefEntries: 'nao-array',
    removedEntryKeys: 42,
    refOrder: ['array-errado'],
    refGroupOrder: { obj: true },
    removedGroupIds: null,
    refPages: ['nao-objeto'],
  };
  const norm = normalizeState(corrupted);
  assert.deepEqual(norm.fields, {});
  assert.deepEqual(norm.customRefEntries, []);
  assert.deepEqual(norm.removedEntryKeys, []);
  assert.deepEqual(norm.refOrder, {});
  assert.deepEqual(norm.refGroupOrder, []);
  assert.deepEqual(norm.removedGroupIds, []);
  assert.deepEqual(norm.refPages, {});
});

test('normalizeState - preserva refPages válidas e descarta páginas inválidas (0, negativa, texto, decimal)', () => {
  const state = {
    schemaVersion: 5,
    refPages: {
      'condicoes::Agarrado': 291,
      'c123': '45',
      'zero': 0,
      'negativa': -12,
      'texto': 'página dez',
      'decimal': 14.5,
      'decimalStr': '14.5',
      'nula': null,
      'acimaLimite': 100000,
      'booleano': true,
    },
  };
  const norm = normalizeState(state);
  assert.deepEqual(norm.refPages, {
    'condicoes::Agarrado': 291,
    'c123': 45,
  });
});

test('normalizeState - preserva campos extras e arrays legados da ficha (ex.: spells, weapons, abilities)', () => {
  const legacy = {
    schemaVersion: 1,
    abilities: [18, 14, 14, 10, 12, 8],
    weapons: [['Espada Longa', '+6', '1d8+4 cortante', '', 'Sap']],
    spells: [['Luz', 'Truque', 'Evocação', '']],
  };
  const norm = normalizeState(legacy);
  assert.deepEqual(norm.abilities, [18, 14, 14, 10, 12, 8]);
  assert.deepEqual(norm.weapons, [['Espada Longa', '+6', '1d8+4 cortante', '', 'Sap']]);
  assert.deepEqual(norm.spells, [['Luz', 'Truque', 'Evocação', '']]);
});

test('debounce - dispara apenas uma vez após múltiplas chamadas (mock timers)', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  let lastArg = null;
  const debounced = debounce((val) => {
    calls += 1;
    lastArg = val;
  }, 1200);

  debounced('a');
  t.mock.timers.tick(500);
  debounced('b');
  t.mock.timers.tick(500);
  debounced('c');
  t.mock.timers.tick(1199);

  assert.equal(calls, 0);
  t.mock.timers.tick(1);
  assert.equal(calls, 1);
  assert.equal(lastArg, 'c');
});

test('debounce - permite novo disparo em rajada subsequente após o intervalo', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const received = [];
  const debounced = debounce((val) => received.push(val), 300);

  debounced(1);
  debounced(2);
  t.mock.timers.tick(300);
  assert.deepEqual(received, [2]);

  debounced(3);
  t.mock.timers.tick(300);
  assert.deepEqual(received, [2, 3]);
});

test('debounce - aceita timers injetados manualmente', () => {
  let scheduled = null;
  let cleared = 0;
  let nextId = 1;
  let count = 0;

  const debounced = debounce(() => { count += 1; }, 500, {
    setTimer: (cb) => {
      scheduled = cb;
      return nextId++;
    },
    clearTimer: (id) => {
      if (id) cleared += 1;
    },
  });

  debounced();
  debounced();
  assert.equal(cleared, 1);
  assert.equal(count, 0);
  scheduled();
  assert.equal(count, 1);
});
