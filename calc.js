// ============================================================
// calc.js — Adaptador do motor de regras para a interface (DOM):
// conecta os inputs de atributos, CA, Iniciativa, PP, Conjuração,
// Proficiência, Resistências, Perícias e Exaustão às funções puras
// de rules-engine.js.
// ============================================================

import {
  abilityMod,
  formatMod,
  ABILITY_INDEX,
  ABILITIES,
  SKILLS,
  ARMOR_CATALOG,
  PROF_BY_LEVEL,
  proficiencyForLevel,
  computeHitPointsMax as pureComputeHitPointsMax,
  computeHitDiceSummary as pureComputeHitDiceSummary,
  recoverHitDice,
  computeAC,
  computeExhaustionEffects,
} from './rules-engine.js';

export {
  abilityMod,
  formatMod,
  ABILITY_INDEX,
  ABILITIES,
  SKILLS,
  ARMOR_CATALOG,
  PROF_BY_LEVEL,
  proficiencyForLevel,
};

const ARMOR_CUSTOM_VALUE = 'custom';

export function getAbilityMods() {
  const rows = document.querySelectorAll('[data-ability]');
  return Array.from(rows).map(row => {
    const score = parseInt(row.querySelector('.score').value, 10) || 10;
    return abilityMod(score);
  });
}

export function updateMods() {
  document.querySelectorAll('[data-ability]').forEach(row => {
    const score = parseInt(row.querySelector('.score').value, 10) || 10;
    row.querySelector('[data-mod]').textContent = formatMod(abilityMod(score));
  });
  computeAll();
}

document.querySelectorAll('.score').forEach(input => {
  input.addEventListener('input', updateMods);
});

// ---------- Elementos de Cálculos Automáticos (CA, Iniciativa, Percepção, Conjuração, Proficiência) ----------

const levelInput = document.getElementById('level');
const profInput = document.getElementById('prof');
const acInput = document.getElementById('ac');
const acManualInput = document.getElementById('acManual');
const initInput = document.getElementById('init');
const ppInput = document.getElementById('pp');
const armorTypeSel = document.getElementById('armorType');
const armorSpecificField = document.getElementById('armorSpecificField');
const armorSpecificSel = document.getElementById('armorSpecific');
const armorBaseInput = document.getElementById('armorBase');
const armorBaseField = document.getElementById('armorBaseField');
const armorBaseAutoBadge = document.getElementById('armorBaseAutoBadge');
const armorInfoNote = document.getElementById('armorInfoNote');
const udAbilitySel = document.getElementById('udAbility');
const udAbilityField = document.getElementById('udAbilityField');
const shieldSel = document.getElementById('shield');
const acExtraInput = document.getElementById('acExtra');
const initExtraInput = document.getElementById('initExtra');
const ppProfSel = document.getElementById('ppProf');
const ppExtraInput = document.getElementById('ppExtra');
const spellAbilitySel = document.getElementById('spellAbility');
const spellModInput = document.getElementById('spellMod');
const spellDCInput = document.getElementById('spellDC');
const spellAtkInput = document.getElementById('spellAtk');
const exhaustionInput = document.getElementById('exhaustion');
const exhaustionPenaltyInput = document.getElementById('exhaustionPenalty');
const exhaustionNote = document.getElementById('exhaustionNote');
const speedInput = document.getElementById('speed');
const speedEffectiveInput = document.getElementById('speedEffective');
const classesTableBody = document.querySelector('#classesTable tbody');
const multiclassBadge = document.getElementById('multiclass');
const levelOverflowWarning = document.getElementById('levelOverflowWarning');
const hpMaxInput = document.getElementById('hpMax');
const hpMaxManualInput = document.getElementById('hpMaxManual');
const hdMaxInput = document.getElementById('hdMax');
const hdSpentInput = document.getElementById('hdSpent');

function updateTotalLevel() {
  if (!classesTableBody || !levelInput) return;
  const rows = Array.from(classesTableBody.querySelectorAll('tr'));
  let total = 0;
  const parts = [];
  rows.forEach(tr => {
    const className = tr.querySelector('td:nth-child(1) input').value.trim();
    const lvl = parseInt(tr.querySelector('.class-level').value, 10) || 0;
    total += lvl;
    if (className && lvl > 0) parts.push(`${className} ${lvl}`);
  });
  const rawTotal = total;
  total = Math.max(1, Math.min(20, total || 1));
  levelInput.value = total;
  if (multiclassBadge) multiclassBadge.value = parts.join(' / ');

  // Se a soma real dos níveis das classes passar de 20 (o máximo em D&D 5e),
  // o campo "Nível Total" fica travado em 20 (usado no Bônus de Proficiência),
  // mas isso sozinho não deixava claro que os níveis das classes abaixo
  // continuavam somando mais do que isso — avisamos explicitamente aqui.
  if (levelOverflowWarning) {
    if (rawTotal > 20) {
      levelOverflowWarning.textContent =
        `A soma dos níveis das classes é ${rawTotal}, mas o máximo em D&D 5e é 20. ` +
        `O Nível Total e o Bônus de Proficiência estão usando 20 — ajuste os níveis das classes abaixo.`;
      levelOverflowWarning.style.display = '';
    } else {
      levelOverflowWarning.textContent = '';
      levelOverflowWarning.style.display = 'none';
    }
  }
}

// ---------- PV Máximo (calculado a partir do Dado de Vida de cada classe) ----------
export function computeHitPointsMax() {
  if (!classesTableBody) return 1;
  const conMod = getAbilityMods()[ABILITY_INDEX.CON];
  const classesList = Array.from(classesTableBody.querySelectorAll('tr')).map(tr => ({
    level: parseInt((tr.querySelector('.class-level') || {}).value, 10) || 0,
    hitDie: parseInt((tr.querySelector('.class-hitdie') || {}).value, 10) || 8,
  }));
  return pureComputeHitPointsMax(classesList, conMod);
}

function updateHitPointsMax() {
  if (!hpMaxInput) return;
  const manual = Boolean(hpMaxManualInput && hpMaxManualInput.checked);
  hpMaxInput.readOnly = !manual;
  if (!manual) {
    hpMaxInput.value = computeHitPointsMax();
  }
}

if (hpMaxManualInput) {
  hpMaxManualInput.addEventListener('change', updateHitPointsMax);
}
if (classesTableBody) {
  classesTableBody.addEventListener('input', updateHitPointsMax);
}

// ---------- Dados de Vida (total automático a partir de Classes & Multiclasse) ----------
export function computeHitDiceSummary() {
  if (!classesTableBody) return { total: 0, breakdown: '' };
  const classesList = Array.from(classesTableBody.querySelectorAll('tr')).map(tr => ({
    level: parseInt((tr.querySelector('.class-level') || {}).value, 10) || 0,
    hitDie: parseInt((tr.querySelector('.class-hitdie') || {}).value, 10) || 8,
  }));
  return pureComputeHitDiceSummary(classesList);
}

function updateHitDiceMax() {
  if (!hdMaxInput) return;
  const { total, breakdown } = computeHitDiceSummary();
  hdMaxInput.value = breakdown ? `${total} (${breakdown})` : String(total);
  if (hdSpentInput) {
    hdSpentInput.max = total;
    const spent = parseInt(hdSpentInput.value, 10) || 0;
    if (spent > total) hdSpentInput.value = total;
  }
}

if (classesTableBody) {
  classesTableBody.addEventListener('input', updateHitDiceMax);
}

// Recupera metade dos Dados de Vida gastos (arredondado para cima, mínimo 1
// se houver algum gasto) — chamado pelo Descanso Longo em tables.js.
export function recoverHitDiceOnLongRest() {
  if (!hdSpentInput) return;
  const { total } = computeHitDiceSummary();
  const spent = parseInt(hdSpentInput.value, 10) || 0;
  hdSpentInput.value = recoverHitDice(total, spent);
}

const ARMOR_CATEGORY_LABELS = { light: 'Armadura Leve', medium: 'Armadura Média', heavy: 'Armadura Pesada' };

// Constrói TODAS as opções (de todas as categorias) uma única vez, agrupadas
// em <optgroup>. Isso é importante para a persistência: se as opções só
// existissem depois que o usuário trocasse a categoria, restaurar uma ficha
// salva falharia silenciosamente (o <select> ignora um .value que ainda não
// existe como opção). Com todas as opções sempre presentes, a armadura salva
// é restaurada corretamente não importa a ordem de carregamento.
function buildArmorSpecificOptions() {
  if (!armorSpecificSel) return;
  armorSpecificSel.innerHTML = '';
  const customOpt = document.createElement('option');
  customOpt.value = ARMOR_CUSTOM_VALUE;
  customOpt.textContent = 'Personalizada (definir CA manualmente)';
  armorSpecificSel.appendChild(customOpt);
  Object.entries(ARMOR_CATALOG).forEach(([category, list]) => {
    const group = document.createElement('optgroup');
    group.label = ARMOR_CATEGORY_LABELS[category] || category;
    group.dataset.category = category;
    list.forEach(armor => {
      const opt = document.createElement('option');
      opt.value = armor.value;
      opt.textContent = armor.label;
      opt.dataset.category = category;
      group.appendChild(opt);
    });
    armorSpecificSel.appendChild(group);
  });
}
if (armorSpecificSel) buildArmorSpecificOptions();

// Mostra apenas as armaduras da categoria atual (Leve/Média/Pesada) no menu,
// para o jogador não ver armaduras incompatíveis com o tipo escolhido.
function filterArmorSpecificOptions(category) {
  if (!armorSpecificSel) return;
  Array.from(armorSpecificSel.querySelectorAll('optgroup')).forEach(group => {
    group.hidden = group.dataset.category !== category;
  });
}

function findArmorPreset(value) {
  for (const list of Object.values(ARMOR_CATALOG)) {
    const found = list.find(a => a.value === value);
    if (found) return found;
  }
  return null;
}

function updateArmorFieldVisibility() {
  const type = armorTypeSel.value;
  const isSpecificCategory = (type === 'light' || type === 'medium' || type === 'heavy');
  armorBaseField.style.display = (type === 'unarmored-defense') ? 'none' : '';
  udAbilityField.style.display = (type === 'unarmored-defense') ? '' : 'none';
  if (armorSpecificField) {
    armorSpecificField.style.display = isSpecificCategory ? '' : 'none';
  }
  if (isSpecificCategory) {
    filterArmorSpecificOptions(type);
  }
}

// Quando o jogador troca manualmente o Tipo de armadura, a armadura
// específica escolhida antes deixa de fazer sentido (ex.: veio de "Leve" e
// agora é "Pesada"), então volta para "Personalizada". Isso só roda em uma
// troca real do usuário (evento "change"), não quando o valor é restaurado
// programaticamente ao carregar uma ficha salva — por isso fica fora de
// computeAll() e é registrado antes do listener genérico de recálculo.
if (armorTypeSel && armorSpecificSel) {
  armorTypeSel.addEventListener('change', () => {
    armorSpecificSel.value = ARMOR_CUSTOM_VALUE;
  });
}

// Aplica o preset de armadura escolhido (CA base, trava o campo "CA Base"
// para evitar valores incorretos, e mostra a nota de Força mínima / Furtividade).
function applyArmorPreset() {
  const type = armorTypeSel.value;
  const isSpecificCategory = (type === 'light' || type === 'medium' || type === 'heavy');
  let preset = null;
  if (isSpecificCategory && armorSpecificSel && armorSpecificSel.value !== ARMOR_CUSTOM_VALUE) {
    preset = findArmorPreset(armorSpecificSel.value);
  }
  if (preset) {
    armorBaseInput.value = preset.ac;
    armorBaseInput.readOnly = true;
    if (armorBaseAutoBadge) armorBaseAutoBadge.style.display = '';
  } else {
    armorBaseInput.readOnly = false;
    if (armorBaseAutoBadge) armorBaseAutoBadge.style.display = 'none';
  }
  if (armorInfoNote) {
    if (preset) {
      const notes = [];
      if (preset.stealth) notes.push('impõe Desvantagem em testes de Furtividade');
      if (preset.str) notes.push(`requer Força ${preset.str} (senão, Velocidade -3m)`);
      armorInfoNote.textContent = notes.length
        ? `${preset.label}: ${notes.join('; ')}.`
        : `${preset.label}: sem restrições adicionais.`;
      armorInfoNote.style.display = '';
    } else {
      armorInfoNote.style.display = 'none';
    }
  }
  return preset;
}


// computeAll() recalcula CA, iniciativa, percepção, conjuração, resistências
// e as 18 perícias inteiras a cada chamada — irrelevante em custo para uma
// única ficha, mas redundante quando vários campos disparam o recálculo "ao
// mesmo tempo" (ex.: um <select> que emite 'input' e 'change' para a mesma
// mudança, ou carregar valores em lote). scheduleComputeAll() agrupa
// chamadas feitas no mesmo frame em uma única execução de computeAll().
let computeAllScheduled = false;
export function scheduleComputeAll() {
  if (computeAllScheduled) return;
  computeAllScheduled = true;
  requestAnimationFrame(() => {
    computeAllScheduled = false;
    computeAll();
  });
}

export function computeAll() {
  if (!levelInput || !profInput) return;

  updateTotalLevel();
  updateHitPointsMax();
  updateHitDiceMax();
  const mods = getAbilityMods(); // [FOR, DES, CON, INT, SAB, CAR]
  const level = parseInt(levelInput.value, 10) || 1;
  const prof = proficiencyForLevel(level);
  profInput.value = prof;

  // ---- CA ----
  updateArmorFieldVisibility();
  const armorPreset = applyArmorPreset();
  const dexMod = mods[ABILITY_INDEX.DES];
  const armorBase = parseInt(armorBaseInput.value, 10) || 0;
  const shieldBonus = parseInt(shieldSel.value, 10) || 0;
  const acExtra = parseInt(acExtraInput.value, 10) || 0;
  const secondaryMod = (armorTypeSel.value === 'unarmored-defense')
    ? (mods[parseInt(udAbilitySel.value, 10)] || 0)
    : 0;
  const calculatedAC = computeAC(armorTypeSel.value, dexMod, {
    armorBase,
    shieldBonus,
    acExtra,
    secondaryMod,
  });

  // ---- CA manual: quando marcado, o campo fica editável e o cálculo acima
  // só serve de referência (não sobrescreve o valor digitado). Útil para
  // armaduras naturais/especiais fora do formulário padrão (ex.: Casco de
  // Tortle), que antes tinham um "case" fixo no switch acima. ----
  const acManual = Boolean(acManualInput && acManualInput.checked);
  acInput.readOnly = !acManual;
  if (!acManual) {
    acInput.value = calculatedAC;
  }

  // ---- Iniciativa ----
  const initExtra = parseInt(initExtraInput.value, 10) || 0;
  initInput.value = dexMod + initExtra;

  // ---- Percepção Passiva ----
  const wisMod = mods[ABILITY_INDEX.SAB];
  const ppProfLevel = parseInt(ppProfSel.value, 10) || 0; // 0, 1 (proficiente), 2 (especialização)
  const ppExtra = parseInt(ppExtraInput.value, 10) || 0;
  ppInput.value = 10 + wisMod + (ppProfLevel * prof) + ppExtra;

  // ---- Conjuração ----
  if (spellAbilitySel && spellModInput) {
    const spellAbilityMod = mods[parseInt(spellAbilitySel.value, 10)] || 0;
    spellModInput.value = spellAbilityMod;
    spellDCInput.value = 8 + prof + spellAbilityMod;
    spellAtkInput.value = formatMod(prof + spellAbilityMod);
  }

  // ---- Testes de Resistência ----
  ABILITIES.forEach((ab, i) => {
    const checkbox = document.getElementById(`saveProf_${ab}`);
    const bonusEl = document.getElementById(`saveBonus_${ab}`);
    if (!checkbox || !bonusEl) return;
    const bonus = mods[i] + (checkbox.checked ? prof : 0);
    bonusEl.textContent = formatMod(bonus);
  });

  // ---- Perícias ----
  SKILLS.forEach(skill => {
    const sel = document.getElementById(`skillProf_${skill.id}`);
    const bonusEl = document.getElementById(`skillBonus_${skill.id}`);
    if (!sel || !bonusEl) return;
    const profLevel = parseInt(sel.value, 10) || 0; // 0 nenhuma, 1 proficiente, 2 especialização
    const bonus = mods[skill.ability] + (profLevel * prof);
    bonusEl.textContent = formatMod(bonus);
  });

  // ---- Exaustão (regras 2024: até 6 níveis, -2 cumulativo em testes de d20,
  // -1,5m de velocidade por nível; 6 níveis = morte) ----
  if (exhaustionInput && exhaustionPenaltyInput && speedInput && speedEffectiveInput) {
    const strScore = parseInt((document.querySelectorAll('[data-ability] .score')[ABILITY_INDEX.FOR] || {}).value, 10) || 10;
    const armorStrReq = (armorPreset && armorPreset.str) ? armorPreset.str : 0;
    const baseSpeed = parseFloat(speedInput.value) || 0;
    const effects = computeExhaustionEffects(exhaustionInput.value, baseSpeed, strScore, armorStrReq);

    exhaustionInput.value = effects.exLevel;
    exhaustionPenaltyInput.value = effects.penaltyFormatted;
    speedEffectiveInput.value = effects.effectiveSpeed;

    if (exhaustionNote) {
      const strNote = effects.armorStrPenalty
        ? ` Força insuficiente para a armadura: -3m adicionais de Velocidade.`
        : '';
      exhaustionNote.textContent = (effects.isDead
        ? 'Nível 6: o personagem morre (regras 2024).'
        : effects.exLevel > 0
          ? `-1,5m de velocidade por nível já aplicado acima. Faltam ${6 - effects.exLevel} níveis para a morte.`
          : 'Regras 2024: cada nível dá -2 cumulativo em testes de d20 e -1,5m de velocidade. 6 níveis = morte.'
      ) + strNote;
    }
  }
}

[levelInput, armorTypeSel, armorSpecificSel, armorBaseInput, udAbilitySel, shieldSel, acExtraInput,
 initExtraInput, ppProfSel, ppExtraInput, spellAbilitySel, exhaustionInput, speedInput, acManualInput].forEach(el => {
  if (el) {
    el.addEventListener('input', scheduleComputeAll);
    el.addEventListener('change', scheduleComputeAll);
  }
});

// ---------- Testes de Resistência (linhas) ----------
const savesBody = document.getElementById('savesBody');
// Ficha genérica: nenhuma proficiência de resistência marcada por padrão —
// cada jogador marca as da sua própria classe ao criar o personagem.
const DEFAULT_SAVE_PROF = [];
if (savesBody) {
  ABILITIES.forEach(ab => {
    const row = document.createElement('tr');
    const checked = DEFAULT_SAVE_PROF.includes(ab) ? 'checked' : '';
    row.innerHTML = `
      <td class="ability-name">${ab}</td>
      <td class="center"><input type="checkbox" id="saveProf_${ab}" ${checked}></td>
      <td class="mod" id="saveBonus_${ab}">+0</td>
    `;
    savesBody.appendChild(row);
  });
  savesBody.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', scheduleComputeAll);
  });
}

// ---------- Perícias (linhas) ----------
const skillsBody = document.getElementById('skillsBody');
// Ficha genérica: nenhuma perícia pré-marcada — cada jogador escolhe as
// proficiências de acordo com a classe/antecedente do próprio personagem.
const DEFAULT_SKILL_PROF = {};
if (skillsBody) {
  SKILLS.forEach(skill => {
    const row = document.createElement('tr');
    const defaultProf = DEFAULT_SKILL_PROF[skill.id] || 0;
    row.innerHTML = `
      <td>${skill.name}</td>
      <td class="center">${ABILITIES[skill.ability]}</td>
      <td>
        <select id="skillProf_${skill.id}">
          <option value="0" ${defaultProf === 0 ? 'selected' : ''}>Nenhuma</option>
          <option value="1" ${defaultProf === 1 ? 'selected' : ''}>Proficiente</option>
          <option value="2" ${defaultProf === 2 ? 'selected' : ''}>Especialização</option>
        </select>
      </td>
      <td class="mod" id="skillBonus_${skill.id}">+0</td>
    `;
    skillsBody.appendChild(row);
  });
  skillsBody.querySelectorAll('select').forEach(sel => {
    sel.addEventListener('change', scheduleComputeAll);
  });
}

// ---------- Exaustão: reduz 1 nível (usado pelo Descanso Longo em tables.js) ----------
export function reduceExhaustionByOne() {
  if (!exhaustionInput) return;
  const current = parseInt(exhaustionInput.value, 10) || 0;
  exhaustionInput.value = Math.max(0, current - 1);
  computeAll();
}

export function getExhaustionLevel() {
  if (!exhaustionInput) return 0;
  return parseInt(exhaustionInput.value, 10) || 0;
}

// ---------- Exaustão: adiciona N níveis (usado pelo sistema de Fome & Sede
// em survival.js). Compartilha o mesmo campo/clamp que reduceExhaustionByOne,
// então as duas fontes de exaustão (descanso e sobrevivência) nunca divergem. ----------
export function addExhaustionLevels(amount) {
  if (!exhaustionInput || !amount) return;
  const current = parseInt(exhaustionInput.value, 10) || 0;
  exhaustionInput.value = Math.max(0, Math.min(6, current + amount));
  computeAll();
}
