// ============================================================
// rules-engine.js — Funções puras de regras e cálculos de D&D
// (5e e regras 2024 / 5.5e).
// Módulo 100% agnóstico de ambiente (Node.js e Navegador):
// NENHUMA referência ao DOM (document, window, etc.).
// ============================================================

// ---------- Modificadores de atributo ----------
export function abilityMod(score) {
  const s = parseInt(score, 10);
  if (Number.isNaN(s)) return 0;
  return Math.floor((s - 10) / 2);
}

export function formatMod(mod) {
  const m = parseInt(mod, 10) || 0;
  return m >= 0 ? `+${m}` : `${m}`;
}

export const ABILITY_INDEX = { FOR: 0, DES: 1, CON: 2, INT: 3, SAB: 4, CAR: 5 };
export const ABILITIES = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];

export const SKILLS = [
  { id: 'acrobacia', name: 'Acrobacia', ability: 1 },
  { id: 'arcanismo', name: 'Arcanismo', ability: 3 },
  { id: 'atletismo', name: 'Atletismo', ability: 0 },
  { id: 'atuacao', name: 'Atuação', ability: 5 },
  { id: 'enganacao', name: 'Enganação', ability: 5 },
  { id: 'furtividade', name: 'Furtividade', ability: 1 },
  { id: 'historia', name: 'História', ability: 3 },
  { id: 'intimidacao', name: 'Intimidação', ability: 5 },
  { id: 'intuicao', name: 'Intuição', ability: 4 },
  { id: 'investigacao', name: 'Investigação', ability: 3 },
  { id: 'lidarAnimais', name: 'Lidar com Animais', ability: 4 },
  { id: 'medicina', name: 'Medicina', ability: 4 },
  { id: 'natureza', name: 'Natureza', ability: 3 },
  { id: 'percepcao', name: 'Percepção', ability: 4 },
  { id: 'persuasao', name: 'Persuasão', ability: 5 },
  { id: 'prestidigitacao', name: 'Prestidigitação', ability: 1 },
  { id: 'religiao', name: 'Religião', ability: 3 },
  { id: 'sobrevivencia', name: 'Sobrevivência', ability: 4 },
];

export const ARMOR_CATALOG = {
  light: [
    { value: 'acolchoada', label: 'Acolchoada', ac: 11, stealth: true },
    { value: 'couro', label: 'Couro', ac: 11, stealth: false },
    { value: 'couro-batido', label: 'Couro Batido', ac: 12, stealth: false },
  ],
  medium: [
    { value: 'gibao-peles', label: 'Gibão de Peles', ac: 12, stealth: false },
    { value: 'cota-malha-parcial', label: 'Cota de Malha Parcial', ac: 13, stealth: false },
    { value: 'loriga-escamas', label: 'Loriga de Escamas', ac: 14, stealth: true },
    { value: 'couraca-peitoral', label: 'Couraça Peitoral', ac: 14, stealth: false },
    { value: 'placas-parcial', label: 'Placas Parcial', ac: 15, stealth: true },
  ],
  heavy: [
    { value: 'cota-aneis', label: 'Cota de Anéis', ac: 14, stealth: true, str: 0 },
    { value: 'cota-malha', label: 'Cota de Malha', ac: 16, stealth: true, str: 13 },
    { value: 'armadura-talas', label: 'Armadura de Talas', ac: 17, stealth: true, str: 15 },
    { value: 'placas', label: 'Placas', ac: 18, stealth: true, str: 15 },
  ],
};

export const PROF_BY_LEVEL = [
  { max: 4, prof: 2 },
  { max: 8, prof: 3 },
  { max: 12, prof: 4 },
  { max: 16, prof: 5 },
  { max: 20, prof: 6 },
];

export function proficiencyForLevel(level) {
  const lvl = parseInt(level, 10) || 1;
  const entry = PROF_BY_LEVEL.find(e => lvl <= e.max);
  return entry ? entry.prof : 6;
}

export function averageHitDie(dieSize) {
  const die = parseInt(dieSize, 10) || 8;
  return Math.floor(die / 2) + 1;
}

/**
 * Calcula os Pontos de Vida Máximos a partir da lista de classes e do mod de CON.
 * classesList: Array<{ level: number, hitDie: number }>
 * Regra: Nível 1 geral usa o dado cheio; níveis subsequentes usam média arredondada para cima.
 */
export function computeHitPointsMax(classesList, conMod = 0) {
  if (!Array.isArray(classesList) || classesList.length === 0) return 1;
  const con = parseInt(conMod, 10) || 0;
  let total = 0;
  let isFirstLevelOverall = true;

  for (const item of classesList) {
    const lvl = parseInt(item.level, 10) || 0;
    const die = parseInt(item.hitDie, 10) || 8;
    for (let i = 0; i < lvl; i++) {
      if (isFirstLevelOverall) {
        total += die + con;
        isFirstLevelOverall = false;
      } else {
        total += averageHitDie(die) + con;
      }
    }
  }
  return Math.max(1, total);
}

/**
 * Resumo dos Dados de Vida (total e texto discriminado, ex: "3d8 + 2d6").
 */
export function computeHitDiceSummary(classesList) {
  if (!Array.isArray(classesList) || classesList.length === 0) {
    return { total: 0, breakdown: '' };
  }
  const byDie = {};
  let total = 0;

  for (const item of classesList) {
    const lvl = parseInt(item.level, 10) || 0;
    const die = parseInt(item.hitDie, 10) || 8;
    if (lvl <= 0) continue;
    byDie[die] = (byDie[die] || 0) + lvl;
    total += lvl;
  }

  const breakdown = Object.entries(byDie)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([die, count]) => `${count}d${die}`)
    .join(' + ');

  return { total, breakdown };
}

/**
 * Recuperação de Dados de Vida no Descanso Longo (metade do total, mínimo 1).
 */
export function recoverHitDice(totalHitDice, spentHitDice) {
  const total = parseInt(totalHitDice, 10) || 0;
  const spent = parseInt(spentHitDice, 10) || 0;
  if (spent <= 0 || total <= 0) return spent;
  const recover = Math.max(1, Math.ceil(total / 2));
  return Math.max(0, spent - recover);
}

/**
 * Cálculo da Classe de Armadura (CA).
 */
export function computeAC(armorType, dexMod, { armorBase = 10, shieldBonus = 0, acExtra = 0, secondaryMod = 0 } = {}) {
  const dex = parseInt(dexMod, 10) || 0;
  const base = parseInt(armorBase, 10) || 0;
  const shield = parseInt(shieldBonus, 10) || 0;
  const extra = parseInt(acExtra, 10) || 0;
  const secondary = parseInt(secondaryMod, 10) || 0;

  let baseAC;
  switch (armorType) {
    case 'none':
      baseAC = 10 + dex;
      break;
    case 'light':
      baseAC = base + dex;
      break;
    case 'medium':
      baseAC = base + Math.min(dex, 2);
      break;
    case 'heavy':
      baseAC = base;
      break;
    case 'unarmored-defense':
      baseAC = 10 + dex + secondary;
      break;
    default:
      baseAC = base;
      break;
  }
  return baseAC + shield + extra;
}

/**
 * Cálculo de Percepção Passiva.
 */
export function computePassivePerception(wisMod, profLevel = 0, profBonus = 2, ppExtra = 0) {
  const wis = parseInt(wisMod, 10) || 0;
  const pLevel = parseInt(profLevel, 10) || 0;
  const pBonus = parseInt(profBonus, 10) || 0;
  const extra = parseInt(ppExtra, 10) || 0;
  return 10 + wis + (pLevel * pBonus) + extra;
}

/**
 * Efeitos da Exaustão (Regras D&D 2024: 0 a 6 níveis).
 * -2 cumulativo em testes com d20 por nível.
 * -1,5m na velocidade por nível.
 * Morte ao atingir o nível 6.
 */
export function computeExhaustionEffects(exhaustionLevel, baseSpeed = 9, strScore = 10, armorStrReq = 0) {
  let exLevel = parseInt(exhaustionLevel, 10) || 0;
  exLevel = Math.max(0, Math.min(6, exLevel));

  const penalty = exLevel === 0 ? 0 : -2 * exLevel;
  const armorStrPenalty = (armorStrReq && strScore < armorStrReq) ? 3 : 0;
  const speed = parseFloat(baseSpeed) || 0;
  const effectiveSpeed = Math.max(0, speed - (1.5 * exLevel) - armorStrPenalty);

  return {
    exLevel,
    penalty,
    penaltyFormatted: formatMod(penalty),
    effectiveSpeed: Number.isInteger(effectiveSpeed) ? effectiveSpeed : parseFloat(effectiveSpeed.toFixed(1)),
    isDead: exLevel >= 6,
    armorStrPenalty,
  };
}

// ---------- Espaços de Magia & Multiclasse ----------
export const FULL_CASTER_SLOTS = {
  1: [2, 0, 0, 0, 0, 0, 0, 0, 0], 2: [3, 0, 0, 0, 0, 0, 0, 0, 0],
  3: [4, 2, 0, 0, 0, 0, 0, 0, 0], 4: [4, 3, 0, 0, 0, 0, 0, 0, 0],
  5: [4, 3, 2, 0, 0, 0, 0, 0, 0], 6: [4, 3, 3, 0, 0, 0, 0, 0, 0],
  7: [4, 3, 3, 1, 0, 0, 0, 0, 0], 8: [4, 3, 3, 2, 0, 0, 0, 0, 0],
  9: [4, 3, 3, 3, 1, 0, 0, 0, 0], 10: [4, 3, 3, 3, 2, 0, 0, 0, 0],
  11: [4, 3, 3, 3, 2, 1, 0, 0, 0], 12: [4, 3, 3, 3, 2, 1, 0, 0, 0],
  13: [4, 3, 3, 3, 2, 1, 1, 0, 0], 14: [4, 3, 3, 3, 2, 1, 1, 0, 0],
  15: [4, 3, 3, 3, 2, 1, 1, 1, 0], 16: [4, 3, 3, 3, 2, 1, 1, 1, 0],
  17: [4, 3, 3, 3, 2, 1, 1, 1, 1], 18: [4, 3, 3, 3, 3, 1, 1, 1, 1],
  19: [4, 3, 3, 3, 3, 2, 1, 1, 1], 20: [4, 3, 3, 3, 3, 2, 2, 1, 1],
};

export const PACT_MAGIC_SLOTS = {
  1: { slots: 1, level: 1 }, 2: { slots: 2, level: 1 }, 3: { slots: 2, level: 2 },
  4: { slots: 2, level: 2 }, 5: { slots: 2, level: 3 }, 6: { slots: 2, level: 3 },
  7: { slots: 2, level: 4 }, 8: { slots: 2, level: 4 }, 9: { slots: 2, level: 5 },
  10: { slots: 2, level: 5 }, 11: { slots: 3, level: 5 }, 12: { slots: 3, level: 5 },
  13: { slots: 3, level: 5 }, 14: { slots: 3, level: 5 }, 15: { slots: 3, level: 5 },
  16: { slots: 3, level: 5 }, 17: { slots: 4, level: 5 }, 18: { slots: 4, level: 5 },
  19: { slots: 4, level: 5 }, 20: { slots: 4, level: 5 },
};

export const FULL_CASTER_CLASSES = ['mago', 'clerigo', 'druida', 'bardo', 'feiticeiro', 'sorcerer', 'wizard', 'cleric', 'druid', 'bard'];
export const HALF_CASTER_CLASSES = ['paladino', 'patrulheiro', 'ranger', 'paladin'];
export const ARTIFICER_CASTER_CLASSES = ['artifice', 'artificer'];
export const PACT_CASTER_CLASSES = ['bruxo', 'warlock'];
export const THIRD_CASTER_SUBCLASS_RULES = [
  { className: 'guerreiro', subclassPattern: /cavaleiro arcano|eldritch knight/i },
  { className: 'ladino', subclassPattern: /trapaceiro arcano|arcane trickster/i },
];

export function normalizeClassName(str) {
  return (str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim();
}

export function classifyCasterRow(className, subclassName, level) {
  const cls = normalizeClassName(className);
  const lvl = parseInt(level, 10) || 0;
  if (!cls || lvl <= 0) return null;
  if (PACT_CASTER_CLASSES.includes(cls)) return { type: 'pact', level: lvl };
  if (FULL_CASTER_CLASSES.includes(cls)) return { type: 'full', level: lvl };
  if (HALF_CASTER_CLASSES.includes(cls)) return { type: 'half', level: lvl };
  if (ARTIFICER_CASTER_CLASSES.includes(cls)) return { type: 'artificer', level: lvl };
  const thirdRule = THIRD_CASTER_SUBCLASS_RULES.find(r => r.className === cls && r.subclassPattern.test(subclassName || ''));
  if (thirdRule) return { type: 'third', level: lvl };
  return null;
}

/**
 * Calcula os espaços de magia padrão e de pacto a partir de uma lista de classes.
 * classesList: Array<{ className: string, subclassName: string, level: number }>
 */
export function computeMulticlassSpellSlots(classesList) {
  if (!Array.isArray(classesList) || classesList.length === 0) {
    return { casterLevel: 0, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: null };
  }

  let casterLevel = 0;
  let pactLevel = 0;

  for (const item of classesList) {
    const info = classifyCasterRow(item.className, item.subclassName, item.level);
    if (!info) continue;
    if (info.type === 'pact') {
      pactLevel += info.level;
    } else if (info.type === 'full') {
      casterLevel += info.level;
    } else if (info.type === 'half') {
      casterLevel += Math.floor(info.level / 2);
    } else if (info.type === 'artificer') {
      casterLevel += Math.ceil(info.level / 2);
    } else if (info.type === 'third') {
      casterLevel += Math.floor(info.level / 3);
    }
  }

  const effectiveCasterLevel = Math.max(0, Math.min(20, casterLevel));
  const slots = effectiveCasterLevel > 0
    ? [...FULL_CASTER_SLOTS[effectiveCasterLevel]]
    : [0, 0, 0, 0, 0, 0, 0, 0, 0];

  let pact = null;
  if (pactLevel > 0) {
    const clampedPactLevel = Math.max(1, Math.min(20, pactLevel));
    const data = PACT_MAGIC_SLOTS[clampedPactLevel];
    pact = {
      level: clampedPactLevel,
      slots: data.slots,
      slotLevel: data.level,
    };
  }

  return { casterLevel: effectiveCasterLevel, slots, pact };
}

// ---------- Capacidade de Carga ----------
export function computeCarryingCapacity(strScore) {
  const score = parseInt(strScore, 10) || 10;
  return score * 7.5;
}

export function computeInventoryWeight(itemsList) {
  if (!Array.isArray(itemsList)) return 0;
  let total = 0;
  for (const item of itemsList) {
    const qty = parseFloat(item.qty) || 0;
    const weight = parseFloat(item.weight) || 0;
    total += qty * weight;
  }
  return parseFloat(total.toFixed(2));
}

// ---------- Sobrevivência: Fome e Sede ----------
// Comida (regras 5e clássicas):
// • Tolerância de comida: 3 + mod. CON dias (mínimo 1).
// • Ração completa: zera a contagem de dias sem comer.
// • Meia ração: adiciona 0.5 dia à contagem.
// • Nenhuma ração: adiciona 1.0 dia à contagem.
// • Ao ultrapassar a tolerância, sofre 1 nível de Exaustão por dia inteiro adicional
//   (ex.: tolerância 3 -> de 3 para 3.5 não aplica exaustão ainda; de 3.5 para 4 aplica +1).
// Água (simplificação do app):
// • Ração completa = sem penalidade; menos da metade ou nenhuma = +1 nível de exaustão automático
//   (não aplica o teste de CON CD 15 das regras de 2014).
export function computeFoodSurvival({ foodLevel, currentDaysWithout = 0, conMod = 0 }) {
  const fLevel = parseInt(foodLevel, 10); // 2 = completa, 1 = meia, 0 = nenhuma
  const current = parseFloat(currentDaysWithout) || 0;
  const con = parseInt(conMod, 10) || 0;
  const toleratedDays = Math.max(1, 3 + con);

  let newDays = current;
  let exhaustionAdded = 0;
  let message = '';

  if (fLevel === 2) {
    newDays = 0;
    message = 'Comida: ração completa consumida. Dias sem comer zerados.';
  } else {
    const increment = fLevel === 1 ? 0.5 : 1;
    const label = fLevel === 1 ? 'meia ração consumida' : 'nenhuma ração hoje';
    newDays = current + increment;

    if (newDays > toleratedDays) {
      exhaustionAdded = Math.max(0, Math.floor(newDays) - Math.max(Math.floor(current), toleratedDays));
      if (exhaustionAdded > 0) {
        message = `Comida: ${label} (${newDays} dia(s) acumulados; tolerância: ${toleratedDays}). Limite ultrapassado: +${exhaustionAdded} nível de Exaustão.`;
      } else {
        message = `Comida: ${label} (${newDays} dia(s) acumulados; tolerância: ${toleratedDays}). Meio dia além do limite — próxima metade completa o dia e aplica Exaustão.`;
      }
    } else {
      message = `Comida: ${label} (${newDays} de ${toleratedDays} dia(s) tolerados sem penalidade).`;
    }
  }

  return {
    newDaysWithout: newDays,
    toleratedDays,
    exhaustionAdded,
    message,
  };
}

export function computeWaterSurvival({ waterLevel }) {
  const wLevel = parseInt(waterLevel, 10); // 2 = completa, 1 = menos da metade, 0 = nenhuma
  if (wLevel === 2) {
    return { exhaustionAdded: 0, message: 'Água: ração completa consumida, sem penalidade.' };
  }
  const desc = wLevel === 1 ? 'menos da metade do necessário' : 'nenhuma água';
  return {
    exhaustionAdded: 1,
    message: `Água (simplificação do app): ${desc} — +1 nível de Exaustão automático.`,
  };
}
