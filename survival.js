// ============================================================
// survival.js — Sistema de Fome & Sede: acompanha o consumo
// diário de comida e água e aplica automaticamente os níveis de
// Exaustão quando o personagem não se alimenta/hidrata o suficiente.
//
// Regras aplicadas:
//   • Comida (regras 5e clássicas): tolerância de 3 + mod. CON dias (mínimo 1).
//     Ração completa zera a contagem; meia ração soma 0.5 dia; nenhuma soma 1 dia.
//     Cada dia inteiro além do limite aplica +1 nível de Exaustão.
//   • Água (simplificação do app): beber menos da metade ou nada causa
//     +1 nível de Exaustão automático ao fim do dia.
// ============================================================

import { getAbilityMods, ABILITY_INDEX, addExhaustionLevels, getExhaustionLevel } from './calc.js';
import { computeFoodSurvival, computeWaterSurvival } from './rules-engine.js';
import { scheduleSave } from './persistence.js';

const foodSel = document.getElementById('foodToday');
const waterSel = document.getElementById('waterToday');
const daysWithoutFoodInput = document.getElementById('hungerDaysWithoutFood');
const statusEl = document.getElementById('survivalStatus');
const advanceDayBtn = document.getElementById('advanceDayBtn');

function conMod() {
  return (getAbilityMods()[ABILITY_INDEX.CON]) || 0;
}

if (advanceDayBtn) {
  advanceDayBtn.addEventListener('click', () => {
    const currentDays = parseFloat((daysWithoutFoodInput && daysWithoutFoodInput.value) || '0') || 0;
    const foodResult = computeFoodSurvival({
      foodLevel: foodSel ? foodSel.value : 2,
      currentDaysWithout: currentDays,
      conMod: conMod(),
    });

    if (daysWithoutFoodInput) {
      daysWithoutFoodInput.value = foodResult.newDaysWithout;
    }
    if (foodResult.exhaustionAdded > 0) {
      addExhaustionLevels(foodResult.exhaustionAdded);
    }

    const waterResult = computeWaterSurvival({
      waterLevel: waterSel ? waterSel.value : 2,
    });
    if (waterResult.exhaustionAdded > 0) {
      addExhaustionLevels(waterResult.exhaustionAdded);
    }

    if (statusEl) {
      statusEl.textContent = `${foodResult.message} ${waterResult.message}`;
      statusEl.classList.toggle('warn', getExhaustionLevel() > 0);
    }
    scheduleSave();
  });
}

// Usado por resetSheetToBlank() (persistence.js) ao criar um personagem novo,
// para não herdar a contagem de dias sem comer do personagem anterior.
export function resetSurvivalState() {
  if (foodSel) foodSel.value = '2';
  if (waterSel) waterSel.value = '2';
  if (daysWithoutFoodInput) daysWithoutFoodInput.value = 0;
  if (statusEl) {
    statusEl.textContent = '';
    statusEl.classList.remove('warn');
  }
}

