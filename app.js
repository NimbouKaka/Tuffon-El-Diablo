// ============================================================
// app.js — Ponto de entrada da ficha. Importa todos os módulos
// (cada um configura seus próprios elementos e listeners como
// efeito colateral do import) e então inicializa os cálculos e
// carrega a ficha salva.
//
// Ordem dos imports importa pouco para a lógica em si (funções só
// são chamadas depois que todos os módulos terminam de carregar),
// mas seguimos aproximadamente a ordem em que as seções apareciam
// no script.js original: cálculo -> interface -> tabelas ->
// referência -> retrato -> sobrevivência (fome/sede) -> persistência.
// ============================================================

import { updateMods } from './calc.js';
import './ui.js';
import './tables.js';
import './reference.js';
import './portrait.js';
import './survival.js';
import { syncSummaryMirrors } from './domains.js';
import { loadState } from './persistence.js';

// Calcula os valores derivados (CA, iniciativa, perícias etc.) uma vez
// com os valores padrão do HTML, antes de tentar carregar uma ficha salva.
updateMods();
syncSummaryMirrors();

// Carrega a ficha salva em arquivo (ou migra dados antigos do localStorage),
// substituindo os valores padrão quando houver dados salvos.
loadState().then(() => {
  syncSummaryMirrors();
});
