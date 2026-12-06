import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateState, SCHEMA_VERSION } from '../migrations.js';

test('migrateState - entradas nulas, indefinidas e vazias', () => {
  assert.equal(migrateState(null), null);
  assert.equal(migrateState(undefined), undefined);
  assert.equal(migrateState('string'), 'string');

  const empty = {};
  const migrated = migrateState(empty);
  assert.equal(migrated.schemaVersion, SCHEMA_VERSION);
  assert.equal(migrated.fields.foodToday, '2');
  assert.equal(migrated.fields.waterToday, '2');
  assert.equal(migrated.fields.hungerDaysWithoutFood, '0');
  assert.deepEqual(migrated.refOrder, {});
  assert.deepEqual(migrated.refGroupOrder, []);
  assert.deepEqual(migrated.removedGroupIds, []);
  assert.deepEqual(migrated.refPages, {});
});

test('migrateState - ficha v1 sem schemaVersion migra sequencialmente até v5', () => {
  const legacyState = {
    fields: {
      name: 'Guerreiro Antigo',
      level: '5',
    },
    abilities: [16, 12, 14, 10, 10, 8],
    spells: [['Bola de Fogo', '3º', 'Evocação', '']],
  };

  const migrated = migrateState(legacyState);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(migrated.fields.name, 'Guerreiro Antigo');
  assert.equal(migrated.fields.level, '5');
  assert.deepEqual(migrated.abilities, [16, 12, 14, 10, 10, 8]);
  assert.deepEqual(migrated.spells, [['Bola de Fogo', '3º', 'Evocação', '']]);
  assert.equal(migrated.fields.foodToday, '2');
  assert.equal(migrated.fields.waterToday, '2');
  assert.equal(migrated.fields.hungerDaysWithoutFood, '0');
  assert.deepEqual(migrated.refOrder, {});
  assert.deepEqual(migrated.refGroupOrder, []);
  assert.deepEqual(migrated.removedGroupIds, []);
  assert.deepEqual(migrated.refPages, {});
});

test('migrateState - ficha v2 migra até v5 preservando dados existentes', () => {
  const v2State = {
    schemaVersion: 2,
    fields: {
      name: 'Sobrevivente',
      foodToday: '1',
      waterToday: '0',
      hungerDaysWithoutFood: '3',
    },
  };

  const migrated = migrateState(v2State);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(migrated.fields.foodToday, '1');
  assert.equal(migrated.fields.waterToday, '0');
  assert.equal(migrated.fields.hungerDaysWithoutFood, '3');
  assert.deepEqual(migrated.refOrder, {});
  assert.deepEqual(migrated.refGroupOrder, []);
  assert.deepEqual(migrated.removedGroupIds, []);
  assert.deepEqual(migrated.refPages, {});
});

test('migrateState - ficha v3 migra para v5 preservando refOrder existente', () => {
  const v3State = {
    schemaVersion: 3,
    fields: { name: 'Bardo v3' },
    refOrder: {
      condicoes: ['condicoes::Caído', 'condicoes::Agarrado'],
    },
  };

  const migrated = migrateState(v3State);
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(migrated.refOrder, {
    condicoes: ['condicoes::Caído', 'condicoes::Agarrado'],
  });
  assert.deepEqual(migrated.refGroupOrder, []);
  assert.deepEqual(migrated.removedGroupIds, []);
  assert.deepEqual(migrated.refPages, {});
});

test('migrateState - ficha v4 migra para v5 garantindo refPages sem apagar dados', () => {
  const v4State = {
    schemaVersion: 4,
    fields: { name: 'Clérigo v4' },
    refOrder: { condicoes: ['condicoes::Agarrado'] },
    refGroupOrder: ['condicoes'],
    removedGroupIds: [],
  };

  const migrated = migrateState(v4State);
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(migrated.refOrder, { condicoes: ['condicoes::Agarrado'] });
  assert.deepEqual(migrated.refGroupOrder, ['condicoes']);
  assert.deepEqual(migrated.refPages, {});
});

test('migrateState - ficha já na versão v5 não é sobrescrita (idempotente)', () => {
  const v5State = {
    schemaVersion: 5,
    fields: {
      name: 'Mago Atual',
      foodToday: '1',
    },
    refOrder: {
      condicoes: ['condicoes::Caído', 'condicoes::Agarrado'],
    },
    refGroupOrder: ['magias-custom', 'condicoes'],
    removedGroupIds: ['algum-bloco'],
    refPages: {
      'condicoes::Agarrado': 291,
    },
  };

  const migrated = migrateState(v5State);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(migrated.fields.name, 'Mago Atual');
  assert.equal(migrated.fields.foodToday, '1');
  assert.deepEqual(migrated.refOrder, {
    condicoes: ['condicoes::Caído', 'condicoes::Agarrado'],
  });
  assert.deepEqual(migrated.refGroupOrder, ['magias-custom', 'condicoes']);
  assert.deepEqual(migrated.removedGroupIds, ['algum-bloco']);
  assert.deepEqual(migrated.refPages, {
    'condicoes::Agarrado': 291,
  });
});
