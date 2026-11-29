import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abilityMod,
  formatMod,
  proficiencyForLevel,
  averageHitDie,
  computeHitPointsMax,
  computeHitDiceSummary,
  recoverHitDice,
  computeAC,
  computePassivePerception,
  computeExhaustionEffects,
  computeMulticlassSpellSlots,
  computeCarryingCapacity,
  computeInventoryWeight,
  computeFoodSurvival,
  computeWaterSurvival,
} from '../rules-engine.js';

test('abilityMod & formatMod', () => {
  assert.equal(abilityMod(10), 0);
  assert.equal(abilityMod(11), 0);
  assert.equal(abilityMod(12), 1);
  assert.equal(abilityMod(8), -1);
  assert.equal(abilityMod(20), 5);
  assert.equal(abilityMod('14'), 2);

  assert.equal(formatMod(0), '+0');
  assert.equal(formatMod(3), '+3');
  assert.equal(formatMod(-2), '-2');
});

test('proficiencyForLevel', () => {
  assert.equal(proficiencyForLevel(1), 2);
  assert.equal(proficiencyForLevel(4), 2);
  assert.equal(proficiencyForLevel(5), 3);
  assert.equal(proficiencyForLevel(8), 3);
  assert.equal(proficiencyForLevel(9), 4);
  assert.equal(proficiencyForLevel(12), 4);
  assert.equal(proficiencyForLevel(13), 5);
  assert.equal(proficiencyForLevel(16), 5);
  assert.equal(proficiencyForLevel(17), 6);
  assert.equal(proficiencyForLevel(20), 6);
});

test('averageHitDie', () => {
  assert.equal(averageHitDie(6), 4);
  assert.equal(averageHitDie(8), 5);
  assert.equal(averageHitDie(10), 6);
  assert.equal(averageHitDie(12), 7);
});

test('computeHitPointsMax - monoclasse e multiclasse', () => {
  // Nível 1 Mago (d6) com CON +2: 6 + 2 = 8
  const mago1 = [{ level: 1, hitDie: 6 }];
  assert.equal(computeHitPointsMax(mago1, 2), 8);

  // Nível 3 Mago (d6) com CON +2: (6 + 2) + 2 * (4 + 2) = 8 + 12 = 20
  const mago3 = [{ level: 3, hitDie: 6 }];
  assert.equal(computeHitPointsMax(mago3, 2), 20);

  // Multiclasse: Nível 3 Guerreiro (d10) + Nível 2 Mago (d6) com CON +1:
  // 1º nível: Guerreiro d10 cheio + 1 = 11
  // Níveis 2 e 3 Guerreiro: 2 * (6 + 1) = 14
  // Níveis 1 e 2 Mago (multiclasse): 2 * (4 + 1) = 10
  // Total = 11 + 14 + 10 = 35
  const multi = [
    { level: 3, hitDie: 10 },
    { level: 2, hitDie: 6 },
  ];
  assert.equal(computeHitPointsMax(multi, 1), 35);
});

test('computeHitDiceSummary & recoverHitDice', () => {
  const classes = [
    { level: 3, hitDie: 8 },
    { level: 2, hitDie: 6 },
  ];
  const summary = computeHitDiceSummary(classes);
  assert.equal(summary.total, 5);
  assert.equal(summary.breakdown, '3d8 + 2d6');

  // Recupera metade arredondada para cima: ceil(5 / 2) = 3
  // Gastou 4 -> recupera 3 -> restam 1 gasto
  assert.equal(recoverHitDice(5, 4), 1);
  // Gastou 2 -> recupera 3 -> restam 0 gastos
  assert.equal(recoverHitDice(5, 2), 0);
  // Gastou 0 -> 0
  assert.equal(recoverHitDice(5, 0), 0);
});

test('computeAC para diferentes tipos de armadura', () => {
  // Sem armadura: 10 + DES(3) = 13
  assert.equal(computeAC('none', 3), 13);

  // Armadura leve (couro batido 12) + DES(3) = 15
  assert.equal(computeAC('light', 3, { armorBase: 12 }), 15);

  // Armadura média (peitoral 14) + DES(3) limitando em 2 = 16
  assert.equal(computeAC('medium', 3, { armorBase: 14 }), 16);

  // Armadura pesada (placas 18) + DES(3) ignorada = 18
  assert.equal(computeAC('heavy', 3, { armorBase: 18 }), 18);

  // Armadura pesada (18) + escudo (2) + extra (1) = 21
  assert.equal(computeAC('heavy', 0, { armorBase: 18, shieldBonus: 2, acExtra: 1 }), 21);

  // Defesa sem armadura: 10 + DES(3) + CON/SAB(2) = 15
  assert.equal(computeAC('unarmored-defense', 3, { secondaryMod: 2 }), 15);
});

test('computePassivePerception', () => {
  // 10 + SAB(2) + Prof(0) = 12
  assert.equal(computePassivePerception(2, 0, 2), 12);
  // 10 + SAB(3) + Proficiente(1 * 3) + extra(5) = 21
  assert.equal(computePassivePerception(3, 1, 3, 5), 21);
  // 10 + SAB(3) + Especialização(2 * 3) = 19
  assert.equal(computePassivePerception(3, 2, 3, 0), 19);
});

test('computeExhaustionEffects (regras 2024)', () => {
  const n0 = computeExhaustionEffects(0, 9);
  assert.equal(n0.penalty, 0);
  assert.equal(n0.effectiveSpeed, 9);
  assert.equal(n0.isDead, false);

  const n1 = computeExhaustionEffects(1, 9);
  assert.equal(n1.penalty, -2);
  assert.equal(n1.effectiveSpeed, 7.5);
  assert.equal(n1.isDead, false);

  const n3 = computeExhaustionEffects(3, 9);
  assert.equal(n3.penalty, -6);
  assert.equal(n3.effectiveSpeed, 4.5);
  assert.equal(n3.isDead, false);

  // Nível 6 = Morte e velocidade 0
  const n6 = computeExhaustionEffects(6, 9);
  assert.equal(n6.penalty, -12);
  assert.equal(n6.effectiveSpeed, 0);
  assert.equal(n6.isDead, true);

  // Clamp: não passa de 6
  const n10 = computeExhaustionEffects(10, 9);
  assert.equal(n10.exLevel, 6);

  // Penalidade de força insuficiente na armadura (-3m)
  const nArmor = computeExhaustionEffects(1, 9, 10, 15);
  assert.equal(nArmor.armorStrPenalty, 3);
  assert.equal(nArmor.effectiveSpeed, 4.5); // 9 - 1.5 - 3 = 4.5
});

test('computeMulticlassSpellSlots', () => {
  // Conjurador completo: Mago 5
  const mago5 = computeMulticlassSpellSlots([{ className: 'Mago', subclassName: '', level: 5 }]);
  assert.equal(mago5.casterLevel, 5);
  assert.deepEqual(mago5.slots, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(mago5.pact, null);

  // Meio conjurador: Paladino 4 -> 4/2 = nível 2
  const pala4 = computeMulticlassSpellSlots([{ className: 'Paladino', subclassName: '', level: 4 }]);
  assert.equal(pala4.casterLevel, 2);
  assert.deepEqual(pala4.slots, [3, 0, 0, 0, 0, 0, 0, 0, 0]);

  // Artífice 3 -> ceil(3/2) = nível 2
  const art3 = computeMulticlassSpellSlots([{ className: 'Artífice', subclassName: '', level: 3 }]);
  assert.equal(art3.casterLevel, 2);
  assert.deepEqual(art3.slots, [3, 0, 0, 0, 0, 0, 0, 0, 0]);

  // Terço de conjurador: Guerreiro Cavaleiro Arcano 6 -> floor(6/3) = nível 2
  const knight6 = computeMulticlassSpellSlots([
    { className: 'Guerreiro', subclassName: 'Cavaleiro Arcano', level: 6 },
  ]);
  assert.equal(knight6.casterLevel, 2);
  assert.deepEqual(knight6.slots, [3, 0, 0, 0, 0, 0, 0, 0, 0]);

  // Multiclasse Mago 3 + Clérigo 2 = 5
  const multi = computeMulticlassSpellSlots([
    { className: 'Mago', subclassName: '', level: 3 },
    { className: 'Clérigo', subclassName: '', level: 2 },
  ]);
  assert.equal(multi.casterLevel, 5);
  assert.deepEqual(multi.slots, [4, 3, 2, 0, 0, 0, 0, 0, 0]);

  // Bruxo 5 (Magia de Pacto independente)
  const bruxo5 = computeMulticlassSpellSlots([{ className: 'Bruxo', subclassName: '', level: 5 }]);
  assert.equal(bruxo5.casterLevel, 0);
  assert.deepEqual(bruxo5.slots, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bruxo5.pact, { level: 5, slots: 2, slotLevel: 3 });
});

test('Capacidade de Carga e Peso do Inventário', () => {
  assert.equal(computeCarryingCapacity(10), 75);
  assert.equal(computeCarryingCapacity(16), 120);

  const items = [
    { qty: 2, weight: 3.5 },
    { qty: 1, weight: 5 },
    { qty: 10, weight: 0.1 },
  ];
  assert.equal(computeInventoryWeight(items), 13);
});

test('Sobrevivência Fome (comida: regras 5e clássicas) e Sede (simplificação do app)', () => {
  // CON +2 -> tolerância = 3 + 2 = 5 dias
  const dia1 = computeFoodSurvival({ foodLevel: 2, currentDaysWithout: 2, conMod: 2 });
  assert.equal(dia1.newDaysWithout, 0);
  assert.equal(dia1.exhaustionAdded, 0);

  // Dia sem comida (0) partindo de 0 -> 1 dia acumulado (abaixo de 5), sem exaustão
  const diaSemComida = computeFoodSurvival({ foodLevel: 0, currentDaysWithout: 0, conMod: 2 });
  assert.equal(diaSemComida.newDaysWithout, 1);
  assert.equal(diaSemComida.exhaustionAdded, 0);

  // Meia ração (1) partindo de 0 -> 0.5 dia acumulado (abaixo de 5), sem exaustão
  const diaMeiaRacao = computeFoodSurvival({ foodLevel: 1, currentDaysWithout: 0, conMod: 2 });
  assert.equal(diaMeiaRacao.newDaysWithout, 0.5);
  assert.equal(diaMeiaRacao.exhaustionAdded, 0);

  // Casos de borda (CON 0 -> tolerância = 3):
  // 1) 3 -> 3.5 (meia ração após 3 dias): ainda 0 níveis de exaustão
  const borda3Para35 = computeFoodSurvival({ foodLevel: 1, currentDaysWithout: 3, conMod: 0 });
  assert.equal(borda3Para35.newDaysWithout, 3.5);
  assert.equal(borda3Para35.exhaustionAdded, 0);

  // 2) 3.5 -> 4 (segunda meia ração completa o 4º dia inteiro): 1 nível de exaustão
  const borda35Para4 = computeFoodSurvival({ foodLevel: 1, currentDaysWithout: 3.5, conMod: 0 });
  assert.equal(borda35Para4.newDaysWithout, 4);
  assert.equal(borda35Para4.exhaustionAdded, 1);

  // 3) 3 -> 4 direto (nenhuma comida): 1 nível de exaustão
  const borda3Para4 = computeFoodSurvival({ foodLevel: 0, currentDaysWithout: 3, conMod: 0 });
  assert.equal(borda3Para4.newDaysWithout, 4);
  assert.equal(borda3Para4.exhaustionAdded, 1);

  // 4) Tolerância mínima 1 com CON negativo (ex: CON -4 -> max(1, 3 - 4) = 1)
  const conNegativoDia1 = computeFoodSurvival({ foodLevel: 0, currentDaysWithout: 0, conMod: -4 });
  assert.equal(conNegativoDia1.toleratedDays, 1);
  assert.equal(conNegativoDia1.newDaysWithout, 1);
  assert.equal(conNegativoDia1.exhaustionAdded, 0);

  const conNegativoDia2 = computeFoodSurvival({ foodLevel: 0, currentDaysWithout: 1, conMod: -4 });
  assert.equal(conNegativoDia2.newDaysWithout, 2);
  assert.equal(conNegativoDia2.exhaustionAdded, 1);

  // 5) Ração completa zera a contagem mesmo após ultrapassar o limite
  const zerar = computeFoodSurvival({ foodLevel: 2, currentDaysWithout: 4.5, conMod: 0 });
  assert.equal(zerar.newDaysWithout, 0);
  assert.equal(zerar.exhaustionAdded, 0);

  // Água (simplificação do app)
  assert.equal(computeWaterSurvival({ waterLevel: 2 }).exhaustionAdded, 0);
  assert.equal(computeWaterSurvival({ waterLevel: 1 }).exhaustionAdded, 1);
  assert.equal(computeWaterSurvival({ waterLevel: 0 }).exhaustionAdded, 1);
});
