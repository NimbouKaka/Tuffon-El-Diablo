// ============================================================
// persistence.js — Persistência em arquivo (userData/characters/*.json)
// via window.api (preload.js/IPC), salvamento automático, indicador
// de "não salvo", exportar/importar ficha em JSON e migração de
// dados antigos do localStorage.
// ============================================================

import { updateMods } from './calc.js';
import { syncPortraitPreview } from './portrait.js';
import {
  updateCapacity, rebuildTable, rowValues, applyRowValues,
  weaponRowTemplate, resourceRowTemplate, inventoryRowTemplate,
  classRowTemplate, attachClassRowHandlers, updateSpellSlots,
  weaponsTableBody, resourcesTableBody, inventoryTableBody, slotsBody,
} from './tables.js';
import { syncConcentration, customConfirm, customPrompt, customAlert } from './ui.js';
import { resetSurvivalState } from './survival.js';
import {
  customRefEntries, renderRefEntry, populateRefGroupSelect, applyRemovedEntries,
  setRemovedEntryKeys, getRemovedEntryKeys, syncNewGroupFieldVisibility, clearCustomRefEntries,
  setRefOrder, getRefOrder, applyRefOrder,
  setRemovedGroupIds, getRemovedGroupIds, applyRemovedGroups,
  setRefGroupOrder, getRefGroupOrder, applyRefGroupOrder,
  setRefPages, getRefPages, applyRefPages,
} from './reference.js';
import { SCHEMA_VERSION, migrateState } from './migrations.js';
import { slugForFilename, debounce, normalizeState } from './state-utils.js';
export { SCHEMA_VERSION, migrateState };

const classesTableBody = document.querySelector('#classesTable tbody');


// ---------- Múltiplas fichas (seletor de personagem) ----------
// ACTIVE_CHARACTER_KEY guarda em localStorage apenas QUAL personagem está
// ativo (uma string, não os dados da ficha em si — esses continuam 100% em
// arquivo via window.api). Isso permite trocar de ficha e persistir a
// escolha entre reinicializações da janela sem precisar reiniciar o app:
// basta recarregar a página (location.reload()), que é bem mais leve que
// relançar o processo do Electron.
const ACTIVE_CHARACTER_KEY = 'ficha-active-character';
let CHARACTER_SLUG = localStorage.getItem(ACTIVE_CHARACTER_KEY) || 'ficha-atual';
const LEGACY_STORAGE_KEY = 'ficha-personagem-v1'; // usado só para migração
const saveIndicator = document.getElementById('saveIndicator');
const saveErrorToast = document.getElementById('saveErrorToast');
const saveErrorToastMessage = document.getElementById('saveErrorToastMessage');
// Reflete se há alterações desde o último salvamento bem-sucedido — usado
// para decidir se vale a pena avisar o usuário ao tentar fechar a janela
// (ver "Confirmação de saída com dados não salvos" logo abaixo).
let hasUnsavedChanges = false;
// Preserva o campo legado `spells` de fichas antigas ao salvar sem exibi-lo na tela.
let preservedLegacySpells;
const resetDataBtn = document.getElementById('resetDataBtn');
const saveDataBtn = document.getElementById('saveDataBtn');
const characterSelect = document.getElementById('characterSelect');
const newCharacterBtn = document.getElementById('newCharacterBtn');
const renameCharacterBtn = document.getElementById('renameCharacterBtn');
const deleteCharacterBtn = document.getElementById('deleteCharacterBtn');

function setActiveCharacter(name) {
  CHARACTER_SLUG = name;
  localStorage.setItem(ACTIVE_CHARACTER_KEY, name);
}

// Pede ao processo principal o mesmo "slug" que ele usa para nomear o
// arquivo em disco (acentos/espaços removidos). Sem isso, CHARACTER_SLUG no
// renderer podia divergir do nome real do arquivo (ex.: "João Ataíde" no
// renderer vs. "Joao_Ataide.json" em disco), fazendo refreshCharacterSelect()
// achar que eram personagens diferentes e mostrar uma entrada duplicada.
async function slugFor(name) {
  try {
    return await window.api.slugForCharacter(name);
  } catch (e) {
    console.warn('Não foi possível obter o slug do personagem, usando o nome como veio:', e);
    return name;
  }
}

// Preenche o <select> de personagens com os arquivos existentes (via
// window.api.listCharacters(), que já existia na API mas não era usado em
// lugar nenhum) e garante que o personagem ativo apareça na lista mesmo se
// ainda não tiver sido salvo em arquivo (personagem novo).
async function refreshCharacterSelect() {
  if (!characterSelect) return;
  let names = [];
  try {
    names = await window.api.listCharacters();
  } catch (e) {
    console.warn('Não foi possível listar as fichas salvas:', e);
  }
  if (!names.includes(CHARACTER_SLUG)) names = [...names, CHARACTER_SLUG];
  names.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  characterSelect.innerHTML = names
    .map(n => `<option value="${n}" ${n === CHARACTER_SLUG ? 'selected' : ''}>${n}</option>`)
    .join('');
}

// Limpa toda a ficha em tela para os valores de um personagem novo (em vez
// de reaproveitar os dados de exemplo do HTML). Os campos calculados
// automaticamente (CA, iniciativa, PV máx. etc.) não precisam ser tocados
// aqui: são recomputados de qualquer forma pelas próprias funções de cálculo.
function resetSheetToBlank() {
  document.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
    if (el.readOnly || el.disabled || el.dataset.machineConfig === 'true') return;
    if (el.type === 'checkbox') { el.checked = false; return; }
    if (el.tagName === 'SELECT') { el.selectedIndex = 0; return; }
    el.value = '';
  });
  document.querySelectorAll('[data-ability] .score').forEach(el => { el.value = 10; });
  document.querySelectorAll('#savesTable input[type="checkbox"]').forEach(cb => { cb.checked = false; });

  if (weaponsTableBody) rebuildTable(weaponsTableBody, [], weaponRowTemplate);
  if (resourcesTableBody) rebuildTable(resourcesTableBody, [], resourceRowTemplate());
  if (inventoryTableBody) rebuildTable(inventoryTableBody, [], inventoryRowTemplate());
  preservedLegacySpells = undefined;

  if (classesTableBody) {
    classesTableBody.innerHTML = '';
    const tr = document.createElement('tr');
    tr.innerHTML = classRowTemplate;
    classesTableBody.appendChild(tr);
    attachClassRowHandlers(tr);
  }

  if (slotsBody) {
    slotsBody.querySelectorAll('tr').forEach(tr => {
      const inputs = tr.querySelectorAll('input');
      if (inputs[1]) inputs[1].value = 0;
    });
  }

  setRemovedEntryKeys([]);
  setRemovedGroupIds([]);
  setRefGroupOrder([]);
  setRefPages({});
  clearCustomRefEntries();
  resetSurvivalState();

  const nameField = document.getElementById('name');
  if (nameField) nameField.value = 'Novo Personagem';
  const displayNameField = document.getElementById('charDisplayName');
  if (displayNameField) displayNameField.value = 'Novo Personagem';

  updateMods();
  updateSpellSlots();
  updateCapacity();
  syncConcentration();
  syncPortraitPreview();
}

if (characterSelect) {
  characterSelect.addEventListener('change', async () => {
    const chosen = characterSelect.value;
    if (!chosen || chosen === CHARACTER_SLUG) return;
    await saveState();
    setActiveCharacter(chosen);
    location.reload();
  });
}

if (newCharacterBtn) {
  newCharacterBtn.addEventListener('click', async () => {
    const rawName = await customPrompt('Nome do novo personagem:', '');
    if (!rawName || !rawName.trim()) return;
    const slug = await slugFor(rawName.trim());
    await saveState(); // preserva qualquer alteração pendente do personagem atual
    resetSheetToBlank();
    setActiveCharacter(slug);
    // Guarda o nome "bonito" digitado pelo jogador no campo de exibição da
    // ficha (o arquivo em disco usa o slug, mas a ficha mostra o nome real).
    const displayNameField = document.getElementById('charDisplayName');
    const identityNameField = document.getElementById('name');
    if (displayNameField) displayNameField.value = rawName.trim();
    if (identityNameField) identityNameField.value = rawName.trim();
    await saveState();
    location.reload();
  });
}

if (renameCharacterBtn) {
  renameCharacterBtn.addEventListener('click', async () => {
    const newName = await customPrompt('Novo nome para este personagem:', CHARACTER_SLUG);
    if (!newName || !newName.trim()) return;
    const newSlug = await slugFor(newName.trim());
    if (newSlug === CHARACTER_SLUG) return; // mesmo arquivo final, nada a fazer
    try {
      const data = gatherState();
      const oldSlug = CHARACTER_SLUG;
      await window.api.saveCharacter(newSlug, data);
      setActiveCharacter(newSlug);
      await window.api.deleteCharacter(oldSlug);
      location.reload();
    } catch (e) {
      console.warn('Não foi possível renomear a ficha:', e);
      await customConfirm('Não foi possível renomear a ficha.', 'Ok');
    }
  });
}

if (deleteCharacterBtn) {
  deleteCharacterBtn.addEventListener('click', async () => {
    const ok = await customConfirm(
      `Excluir permanentemente o personagem "${CHARACTER_SLUG}"? Esta ação não pode ser desfeita.`,
      'Excluir'
    );
    if (!ok) return;
    try {
      await window.api.deleteCharacter(CHARACTER_SLUG);
      let remaining = [];
      try { remaining = await window.api.listCharacters(); } catch (e) { /* ignore */ }
      setActiveCharacter(remaining[0] || 'ficha-atual');
      location.reload();
    } catch (e) {
      console.warn('Não foi possível excluir a ficha:', e);
      await customConfirm('Não foi possível excluir a ficha.', 'Ok');
    }
  });
}

function gatherState() {
  const fields = {};
  document.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
    if (el.dataset.machineConfig === 'true') return;
    fields[el.id] = (el.type === 'checkbox') ? el.checked : el.value;
  });
  const abilities = Array.from(document.querySelectorAll('[data-ability] .score')).map(i => i.value);
  const slots = Array.from(slotsBody.querySelectorAll('tr')).map(rowValues);
  const weapons = Array.from(weaponsTableBody.querySelectorAll('tr')).map(rowValues);
  const resources = Array.from(resourcesTableBody.querySelectorAll('tr')).map(rowValues);
  const inventory = Array.from(inventoryTableBody.querySelectorAll('tr')).map(rowValues);
  const classes = Array.from(classesTableBody.querySelectorAll('tr')).map(rowValues);
  return {
    schemaVersion: SCHEMA_VERSION,
    fields, abilities, slots, weapons, resources, inventory, classes,
    ...(preservedLegacySpells !== undefined ? { spells: preservedLegacySpells } : {}),
    customRefEntries, removedEntryKeys: getRemovedEntryKeys(),
    refOrder: getRefOrder(),
    refGroupOrder: getRefGroupOrder(),
    removedGroupIds: getRemovedGroupIds(),
    refPages: getRefPages(),
  };
}

function updateSaveIndicatorText(text) {
  if (!saveIndicator) return;
  saveIndicator.textContent = text;
  saveIndicator.title = text;
}

function setUnsavedStatus() {
  hasUnsavedChanges = true;
  if (!saveIndicator) return;
  updateSaveIndicatorText('Alterações pendentes...');
  saveIndicator.classList.remove('just-saved');
}

function showSaveErrorToast(message) {
  if (!saveErrorToast) return;
  if (saveErrorToastMessage) saveErrorToastMessage.textContent = message;
  saveErrorToast.style.display = '';
  clearTimeout(showSaveErrorToast._t);
  showSaveErrorToast._t = setTimeout(() => {
    saveErrorToast.style.display = 'none';
  }, 5000);
}

export async function saveState() {
  try {
    const result = await window.api.saveCharacter(CHARACTER_SLUG, gatherState());
    if (!result || result.ok === false) throw new Error(result && result.error);
    hasUnsavedChanges = false;
    if (saveIndicator) {
      updateSaveIndicatorText('Ficha salva com sucesso!');
      saveIndicator.classList.remove('save-error');
      saveIndicator.classList.add('just-saved');
      clearTimeout(saveState._t);
      saveState._t = setTimeout(() => {
        saveIndicator.classList.remove('just-saved');
        updateSaveIndicatorText('Alterações não salvas');
      }, 1500);
    }
  } catch (e) {
    console.warn('Não foi possível salvar os dados:', e);
    if (saveIndicator) {
      updateSaveIndicatorText('Erro ao salvar! Tente novamente.');
      saveIndicator.classList.add('save-error');
    }
    // O texto discreto do indicador pode passar despercebido; um erro real de
    // gravação em disco (disco cheio, permissão, etc.) merece um aviso mais
    // chamativo, já que significa risco real de perda de dados.
    showSaveErrorToast('Erro ao salvar a ficha! Suas últimas alterações podem não ter sido gravadas.');
  }
}

// 800ms -> 1200ms: em fichas grandes (muitas linhas de inventário/magias),
// cada tecla digitada ainda agenda gatherState() + gravação em arquivo depois
// do debounce; aumentar a janela reduz a frequência de escrita em disco sem
// impacto perceptível no tempo até salvar de fato.
const debouncedSave = debounce(saveState, 1200);

// Salvamento automático "de verdade": qualquer ação discreta relevante
// (remover linha, descanso, alternar condição, etc.) agenda um salvamento
// em arquivo — independente do estado do checkbox "Salvar automaticamente",
// que controla apenas o autosave contínuo enquanto o usuário digita.
export function scheduleSave() {
  setUnsavedStatus();
  debouncedSave();
}

// ---------- Salvamento automático (habilitado por padrão) ----------
// AUTOSAVE_KEY guarda só a preferência de UI (não dados da ficha), então
// continuar em localStorage aqui é seguro. Antes, o padrão era desligado
// (opt-in); agora é ligado por padrão (opt-out), reduzindo o risco de
// perder alterações por esquecer de clicar em "Salvar Ficha".
const AUTOSAVE_KEY = 'ficha-autosave-v1';
const autoSaveToggle = document.getElementById('autoSaveToggle');

if (autoSaveToggle) {
  autoSaveToggle.checked = localStorage.getItem(AUTOSAVE_KEY) !== '0';
  autoSaveToggle.addEventListener('change', () => {
    localStorage.setItem(AUTOSAVE_KEY, autoSaveToggle.checked ? '1' : '0');
    if (autoSaveToggle.checked) saveState();
  });
}

document.addEventListener('input', (event) => {
  if (event.target && event.target.dataset && event.target.dataset.machineConfig === 'true') return;
  setUnsavedStatus();
  if (autoSaveToggle && autoSaveToggle.checked) debouncedSave();
});

if (saveDataBtn) {
  saveDataBtn.addEventListener('click', saveState);
}

if (resetDataBtn) {
  resetDataBtn.addEventListener('click', async () => {
    const ok = await customConfirm('Isso vai apagar o arquivo salvo desta ficha no computador. Continuar?');
    if (ok) {
      try {
        await window.api.deleteCharacter(CHARACTER_SLUG);
      } catch (e) {
        console.warn('Não foi possível remover o arquivo da ficha:', e);
      }
      location.reload();
    }
  });
}

// ---------- Exportar / Importar ficha em JSON ----------
const exportDataBtn = document.getElementById('exportDataBtn');
const importDataBtn = document.getElementById('importDataBtn');
const importFileInput = document.getElementById('importFileInput');

function exportState() {
  const state = gatherState();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const nameField = document.getElementById('name');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugForFilename(nameField && nameField.value)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importStateFromFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    let state;
    try {
      state = JSON.parse(reader.result);
    } catch (e) {
      await customConfirm('Arquivo inválido: não foi possível interpretar o JSON.', 'Ok');
      return;
    }
    const normalized = normalizeState(state);
    if (!normalized) {
      await customConfirm('Arquivo inválido: o JSON não representa uma ficha válida.', 'Ok');
      return;
    }
    state = normalized;
    const ok = await customConfirm(
      'Importar esta ficha vai substituir os dados atualmente exibidos na tela. Continuar?',
      'Importar'
    );
    if (!ok) return;
    try {
      await window.api.saveCharacter(CHARACTER_SLUG, state);
      location.reload();
    } catch (e) {
      console.warn('Não foi possível importar a ficha:', e);
      await customConfirm('Não foi possível salvar a ficha importada.', 'Ok');
    }
  };
  reader.onerror = async () => {
    await customConfirm('Não foi possível ler o arquivo selecionado.', 'Ok');
  };
  reader.readAsText(file);
}

if (exportDataBtn) {
  exportDataBtn.addEventListener('click', exportState);
}
if (importDataBtn && importFileInput) {
  importDataBtn.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', () => {
    const file = importFileInput.files[0];
    if (file) importStateFromFile(file);
    importFileInput.value = '';
  });
}

// ---------- Exportar para PDF ----------
// Usa impressão nativa do Electron (ver main.js "character:exportPdf"), sem
// depender de nenhuma lib externa — como sugerido no relatório.
const exportPdfBtn = document.getElementById('exportPdfBtn');
if (exportPdfBtn && window.api && window.api.exportCharacterPdf) {
  exportPdfBtn.addEventListener('click', async () => {
    exportPdfBtn.disabled = true;
    const originalText = exportPdfBtn.textContent;
    exportPdfBtn.textContent = 'Gerando PDF…';
    try {
      const result = await window.api.exportCharacterPdf(CHARACTER_SLUG);
      if (result && result.ok) {
        await customAlert(`Ficha exportada em PDF: ${result.filePath}`);
      } else if (result && !result.canceled) {
        await customAlert('Não foi possível exportar o PDF. Tente novamente.');
      }
    } finally {
      exportPdfBtn.disabled = false;
      exportPdfBtn.textContent = originalText;
    }
  });
}

// ---------- Backup automático em pasta escolhida ----------
const chooseBackupFolderBtn = document.getElementById('chooseBackupFolderBtn');
const backupFolderStatus = document.getElementById('backupFolderStatus');

function renderBackupFolderStatus(folder) {
  if (!backupFolderStatus) return;
  backupFolderStatus.textContent = folder ? `Backup em: ${folder}` : '';
  backupFolderStatus.title = folder || '';
}

if (chooseBackupFolderBtn && window.api && window.api.chooseBackupFolder) {
  // Mostra a pasta já configurada (se houver) assim que a ficha carrega.
  window.api.getBackupFolder().then(renderBackupFolderStatus).catch(() => {});

  chooseBackupFolderBtn.addEventListener('click', async () => {
    if (backupFolderStatus && backupFolderStatus.textContent) {
      const clear = await customConfirm(
        `Backup automático já está configurado em:\n${backupFolderStatus.title}\n\nDeseja desativar o backup automático?`,
        'Desativar'
      );
      if (clear) {
        const folder = await window.api.clearBackupFolder();
        renderBackupFolderStatus(folder);
      }
      return;
    }
    const folder = await window.api.chooseBackupFolder();
    renderBackupFolderStatus(folder);
    if (folder) {
      await customAlert('A partir de agora, toda vez que a ficha for salva, uma cópia também será gravada nessa pasta.');
    }
  });
}

// Migração única: se existir uma ficha antiga salva em localStorage (versões
// anteriores do app) e ainda não houver arquivo salvo para CHARACTER_SLUG,
// converte os dados antigos para o novo arquivo e limpa o localStorage.
// Sem isso, quem já usava o app perderia a ficha ao atualizar.
async function migrateLegacyLocalStorageIfNeeded() {
  const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!legacyRaw) return null;
  try {
    const legacyState = JSON.parse(legacyRaw);
    const alreadyHasFile = await window.api.loadCharacter(CHARACTER_SLUG);
    if (!alreadyHasFile) {
      await window.api.saveCharacter(CHARACTER_SLUG, legacyState);
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    return alreadyHasFile || legacyState;
  } catch (e) {
    console.warn('Falha ao migrar dados antigos do localStorage:', e);
    return null;
  }
}

export async function loadState() {
  // Auto-correção: em versões anteriores, CHARACTER_SLUG podia ficar salvo em
  // localStorage com o nome "cru" (acentos/espaços) em vez do slug real do
  // arquivo. Corrige isso uma única vez aqui, antes de listar/carregar fichas,
  // para não exibir uma entrada duplicada no seletor de personagens.
  const properSlug = await slugFor(CHARACTER_SLUG);
  if (properSlug !== CHARACTER_SLUG) setActiveCharacter(properSlug);

  await refreshCharacterSelect();

  let state = await migrateLegacyLocalStorageIfNeeded();
  if (!state) {
    try {
      state = await window.api.loadCharacter(CHARACTER_SLUG);
    } catch (e) {
      console.warn('Não foi possível carregar a ficha salva:', e);
    }
  }
  if (!state) return;
  state = normalizeState(state);
  if (!state) return;

  Object.entries(state.fields || {}).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.machineConfig === 'true') return;
    if (el.type === 'checkbox') {
      el.checked = !!value;
    } else {
      el.value = value;
    }
  });

  // Restaura a visibilidade do campo "Nome da Nova Categoria" de acordo com o
  // valor de refGroupSelect que acabou de ser restaurado acima. Sem isso, se a
  // ficha foi salva com "+ Nova categoria..." selecionado, o campo de texto
  // continua oculto ao recarregar, mesmo com o select marcado nessa opção —
  // dando a impressão de que não é mais possível adicionar uma nova referência.
  syncNewGroupFieldVisibility();

  document.querySelectorAll('.condition-chip').forEach(chip => {
    const cb = chip.querySelector('input[type="checkbox"]');
    if (cb) chip.classList.toggle('active', cb.checked);
  });

  document.querySelectorAll('[data-ability]').forEach((row, i) => {
    if (state.abilities && state.abilities[i] !== undefined) {
      row.querySelector('.score').value = state.abilities[i];
    }
  });

  if (state.slots && state.slots.length) {
    slotsBody.querySelectorAll('tr').forEach((tr, i) => {
      if (state.slots[i]) applyRowValues(tr, state.slots[i]);
    });
  }

  // Usamos "!== undefined" (em vez de checar .length) porque um array vazio
  // é um estado salvo válido: significa que o usuário removeu todas as linhas
  // dessa tabela de propósito. Checar .length fazia essa remoção "não colar":
  // ao recarregar, as linhas estáticas originais do HTML reapareciam, e virava
  // impossível manter a lista de magias/truques/armas limpa para adicionar novas.
  if (state.weapons !== undefined) {
    rebuildTable(weaponsTableBody, state.weapons, weaponRowTemplate);
  }

  preservedLegacySpells = state.spells;

  if (state.resources !== undefined) {
    rebuildTable(resourcesTableBody, state.resources, resourceRowTemplate());
  }

  if (state.inventory !== undefined) {
    rebuildTable(inventoryTableBody, state.inventory, inventoryRowTemplate());
  }

  if (state.classes !== undefined) {
    classesTableBody.innerHTML = '';
    state.classes.forEach(values => {
      const tr = document.createElement('tr');
      tr.innerHTML = classRowTemplate;
      applyRowValues(tr, values);
      classesTableBody.appendChild(tr);
      attachClassRowHandlers(tr);
    });
  }

  updateSpellSlots();

  if (state.removedGroupIds && state.removedGroupIds.length) {
    setRemovedGroupIds(state.removedGroupIds);
    applyRemovedGroups();
  }

  if (state.removedEntryKeys && state.removedEntryKeys.length) {
    setRemovedEntryKeys(state.removedEntryKeys);
    applyRemovedEntries();
  }

  if (state.customRefEntries && state.customRefEntries.length) {
    state.customRefEntries.forEach(entry => {
      customRefEntries.push(entry);
      renderRefEntry(entry);
    });
  }

  if (state.refGroupOrder && state.refGroupOrder.length) {
    setRefGroupOrder(state.refGroupOrder);
    applyRefGroupOrder();
  }

  if (state.refOrder) {
    setRefOrder(state.refOrder);
    applyRefOrder();
  }

  setRefPages(state.refPages || {});
  applyRefPages();

  populateRefGroupSelect(state.fields && state.fields.refGroupSelect);

  updateMods();
  updateCapacity();
  syncConcentration();
  syncPortraitPreview();
  hasUnsavedChanges = false;
  updateSaveIndicatorText('Alterações não salvas');
}

// ---------- Confirmação de saída com dados não salvos ----------
if (window.api && window.api.onRequestClose) {
  window.api.onRequestClose(async () => {
    if (!hasUnsavedChanges) {
      window.api.confirmClose(true);
      return;
    }
    const ok = await customConfirm(
      'Há alterações não salvas nesta ficha. Deseja realmente sair sem salvar?',
      'Sair sem salvar'
    );
    window.api.confirmClose(ok);
  });
}
