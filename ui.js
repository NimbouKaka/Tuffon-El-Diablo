// ============================================================
// ui.js — Elementos de interface transversais: modais
// customizados, modo escuro, inspiração heroica, concentração
// e utilitários de escape de HTML usados pelos templates.
// ============================================================

import { scheduleSave } from './persistence.js';

// ---------- Utilitários de escape HTML ----------
export function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Wrapper de escapeHtml que aceita qualquer tipo (undefined, número, etc.)
// e sempre devolve uma string segura para uso em atributos/innerHTML.
// Usado nos templates de linha (recursos, inventário) que interpolam
// valores diretamente em innerHTML — defesa em profundidade, mesmo que
// hoje esses templates só sejam chamados com valores vazios.
export function safe(value) {
  return escapeHtml(value === undefined || value === null ? '' : String(value));
}

// ---------- Modo Escuro ----------
const darkModeToggle = document.getElementById('darkModeToggle');
const DARK_MODE_KEY = 'ficha-dark-mode';

function applyDarkMode(on) {
  document.body.classList.toggle('dark', on);
  if (darkModeToggle) {
    const label = on ? '☀️ Modo Claro' : '🌙 Modo Escuro';
    const accessibleName = on ? 'Modo Claro' : 'Modo Escuro';
    darkModeToggle.textContent = label;
    darkModeToggle.setAttribute('aria-label', accessibleName);
    darkModeToggle.title = accessibleName;
  }
}

if (darkModeToggle) {
  applyDarkMode(localStorage.getItem(DARK_MODE_KEY) === '1');
  darkModeToggle.addEventListener('click', () => {
    const on = !document.body.classList.contains('dark');
    applyDarkMode(on);
    localStorage.setItem(DARK_MODE_KEY, on ? '1' : '0');
  });
}

// ---------- Inspiração Heroica (regras 2024) ----------
const heroicInspirationInput = document.getElementById('heroicInspiration');
if (heroicInspirationInput) {
  const chip = heroicInspirationInput.closest('.condition-chip');
  const sync = () => chip.classList.toggle('active', heroicInspirationInput.checked);
  heroicInspirationInput.addEventListener('change', () => { sync(); scheduleSave(); });
  sync();
}

// ---------- Rastreio de Concentração ----------
const concentrationActiveInput = document.getElementById('concentrationActive');
const concentrationSpellInput = document.getElementById('concentrationSpell');
const concentrationBadge = document.getElementById('concentrationBadge');

export function syncConcentration() {
  if (!concentrationActiveInput) return;
  const chip = concentrationActiveInput.closest('.condition-chip');
  const active = concentrationActiveInput.checked;
  if (chip) chip.classList.toggle('active', active);
  if (concentrationBadge) {
    const spellName = (concentrationSpellInput && concentrationSpellInput.value.trim()) || 'magia';
    concentrationBadge.textContent = `◈ Concentrando: ${spellName}`;
    concentrationBadge.style.display = active ? 'inline-block' : 'none';
  }
}

if (concentrationActiveInput) {
  concentrationActiveInput.addEventListener('change', () => { syncConcentration(); scheduleSave(); });
}
if (concentrationSpellInput) {
  concentrationSpellInput.addEventListener('input', syncConcentration);
}
syncConcentration();

// ---------- Modal de confirmação customizado (substitui confirm() nativo) ----------
// window.confirm() abre um diálogo do sistema operacional. Em Electron, ao fechar
// esse diálogo, a janela às vezes não recupera o foco de clique corretamente,
// deixando a página "travada" (sem reagir a cliques) logo em seguida. Por isso
// usamos um modal próprio, feito de HTML/CSS, que nunca sai do contexto da página.
const customConfirmOverlay = document.getElementById('customConfirmOverlay');
const customConfirmMessage = document.getElementById('customConfirmMessage');
const customConfirmOkBtn = document.getElementById('customConfirmOk');
const customConfirmCancelBtn = document.getElementById('customConfirmCancel');

export function customConfirm(message, okLabel = 'Remover') {
  return new Promise(resolve => {
    if (!customConfirmOverlay) { resolve(window.confirm(message)); return; }
    customConfirmMessage.textContent = message;
    if (customConfirmOkBtn) customConfirmOkBtn.textContent = okLabel;
    customConfirmOverlay.style.display = 'flex';

    const cleanup = (result) => {
      customConfirmOverlay.style.display = 'none';
      customConfirmOkBtn.removeEventListener('click', onOk);
      customConfirmCancelBtn.removeEventListener('click', onCancel);
      customConfirmOverlay.removeEventListener('click', onOverlayClick);
      document.removeEventListener('keydown', onKeydown);
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onOverlayClick = (e) => { if (e.target === customConfirmOverlay) cleanup(false); };
    const onKeydown = (e) => { if (e.key === 'Escape') cleanup(false); };

    customConfirmOkBtn.addEventListener('click', onOk);
    customConfirmCancelBtn.addEventListener('click', onCancel);
    customConfirmOverlay.addEventListener('click', onOverlayClick);
    document.addEventListener('keydown', onKeydown);
    customConfirmOkBtn.focus();
  });
}

// ---------- Modal de aviso customizado (substitui alert() nativo) ----------
// Mesmo motivo do customConfirm: um alert() nativo é um diálogo do sistema
// operacional e pode deixar a janela do Electron destravada/sem foco depois
// de fechado. Reaproveita o overlay do customConfirm, mas escondendo o botão
// "Cancelar" (um aviso só tem uma saída: OK).
export function customAlert(message, okLabel = 'OK') {
  return new Promise(resolve => {
    if (!customConfirmOverlay) { window.alert(message); resolve(); return; }
    customConfirmMessage.textContent = message;
    if (customConfirmOkBtn) customConfirmOkBtn.textContent = okLabel;
    if (customConfirmCancelBtn) customConfirmCancelBtn.style.display = 'none';
    customConfirmOverlay.style.display = 'flex';

    const cleanup = () => {
      customConfirmOverlay.style.display = 'none';
      if (customConfirmCancelBtn) customConfirmCancelBtn.style.display = '';
      customConfirmOkBtn.removeEventListener('click', onOk);
      customConfirmOverlay.removeEventListener('click', onOverlayClick);
      document.removeEventListener('keydown', onKeydown);
      resolve();
    };
    const onOk = () => cleanup();
    const onOverlayClick = (e) => { if (e.target === customConfirmOverlay) cleanup(); };
    const onKeydown = (e) => { if (e.key === 'Escape' || e.key === 'Enter') cleanup(); };

    customConfirmOkBtn.addEventListener('click', onOk);
    customConfirmOverlay.addEventListener('click', onOverlayClick);
    document.addEventListener('keydown', onKeydown);
    customConfirmOkBtn.focus();
  });
}

// ---------- Modal de prompt customizado (substitui prompt() nativo) ----------
// Mesma motivação do customConfirm acima: window.prompt() é um diálogo do
// sistema operacional e pode deixar a janela do Electron sem responder a
// cliques ao ser fechado. Usado para nomear/renomear personagens.
const customPromptOverlay = document.getElementById('customPromptOverlay');
const customPromptMessage = document.getElementById('customPromptMessage');
const customPromptInput = document.getElementById('customPromptInput');
const customPromptOkBtn = document.getElementById('customPromptOk');
const customPromptCancelBtn = document.getElementById('customPromptCancel');

export function customPrompt(message, defaultValue = '') {
  return new Promise(resolve => {
    if (!customPromptOverlay) { resolve(window.prompt(message, defaultValue)); return; }
    customPromptMessage.textContent = message;
    customPromptInput.value = defaultValue;
    customPromptOverlay.style.display = 'flex';

    const cleanup = (result) => {
      customPromptOverlay.style.display = 'none';
      customPromptOkBtn.removeEventListener('click', onOk);
      customPromptCancelBtn.removeEventListener('click', onCancel);
      customPromptOverlay.removeEventListener('click', onOverlayClick);
      customPromptInput.removeEventListener('keydown', onKeydown);
      resolve(result);
    };
    const onOk = () => cleanup(customPromptInput.value);
    const onCancel = () => cleanup(null);
    const onOverlayClick = (e) => { if (e.target === customPromptOverlay) cleanup(null); };
    const onKeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); onOk(); }
      if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    };

    customPromptOkBtn.addEventListener('click', onOk);
    customPromptCancelBtn.addEventListener('click', onCancel);
    customPromptOverlay.addEventListener('click', onOverlayClick);
    customPromptInput.addEventListener('keydown', onKeydown);
    customPromptInput.focus();
    customPromptInput.select();
  });
}
