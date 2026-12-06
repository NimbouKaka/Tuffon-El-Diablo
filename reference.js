// ============================================================
// reference.js — Aba de Compêndio de Classes e Magias: navegação
// por âncoras, busca, adição/remoção de entradas e seções,
// reordenação de seções e de entradas dentro de cada grupo.
// ============================================================

import { escapeHtml, customConfirm, customAlert, customPrompt } from './ui.js';
import { scheduleSave } from './persistence.js';
import { moveItem, applySavedOrder } from './ref-order.js';
import {
  slugify,
  normalizeSearchText,
  matchesSearchQuery,
  buildStaticEntryKey,
  filterEntriesOutsideGroup,
} from './ref-utils.js';
export { slugify };

const refNav = document.getElementById('refNav');
const refContent = document.getElementById('refContent');
const refSearchInput = document.getElementById('refSearch');
const refNoResults = document.getElementById('refNoResults');
const refEmptyMessage = document.getElementById('refEmptyMessage');
const refSearchCount = document.getElementById('refSearchCount');
const restoreDefaultRefGroupsBtn = document.getElementById('restoreDefaultRefGroupsBtn');

const refGroupSelect = document.getElementById('refGroupSelect');
const refNewGroupField = document.getElementById('refNewGroupField');
const refNewGroupInput = document.getElementById('refNewGroup');
const refTitleInput = document.getElementById('refTitle');
const refTagInput = document.getElementById('refTag');
const refPageInput = document.getElementById('refPage');
const refMetaInput = document.getElementById('refMeta');
const refDescriptionInput = document.getElementById('refDescription');
const addRefEntryBtn = document.getElementById('addRefEntryBtn');

const bookSummaryStatus = document.getElementById('bookSummaryStatus');
const bookFileStatus = document.getElementById('bookFileStatus');
const bookWarning = document.getElementById('bookWarning');
const bookChooseBtn = document.getElementById('bookChooseBtn');
const bookClearBtn = document.getElementById('bookClearBtn');
const bookImportSpellsBtn = document.getElementById('bookImportSpellsBtn');
const bookOffsetInput = document.getElementById('bookOffsetInput');
const bookSaveOffsetBtn = document.getElementById('bookSaveOffsetBtn');
const bookToast = document.getElementById('bookToast');
const bookToastMessage = document.getElementById('bookToastMessage');

const bookImportOverlay = document.getElementById('bookImportOverlay');
const bookImportCloseBtn = document.getElementById('bookImportCloseBtn');
const bookImportFooterCloseBtn = document.getElementById('bookImportFooterCloseBtn');
const bookImportOffsetWarning = document.getElementById('bookImportOffsetWarning');
const bookScanFromInput = document.getElementById('bookScanFromInput');
const bookScanToInput = document.getElementById('bookScanToInput');
const bookScanFromReadout = document.getElementById('bookScanFromReadout');
const bookScanToReadout = document.getElementById('bookScanToReadout');
const bookScanStartBtn = document.getElementById('bookScanStartBtn');
const bookDiagPageInput = document.getElementById('bookDiagPageInput');
const bookDiagPageReadout = document.getElementById('bookDiagPageReadout');
const bookDiagBtn = document.getElementById('bookDiagBtn');
const bookDiagResult = document.getElementById('bookDiagResult');
const bookDiagMeta = document.getElementById('bookDiagMeta');
const bookDiagCleanText = document.getElementById('bookDiagCleanText');
const bookDiagDiscardedList = document.getElementById('bookDiagDiscardedList');
const bookScanProgressWrap = document.getElementById('bookScanProgressWrap');
const bookScanProgressBar = document.getElementById('bookScanProgressBar');
const bookScanProgressText = document.getElementById('bookScanProgressText');
const bookScanCancelBtn = document.getElementById('bookScanCancelBtn');
const bookPreviewSection = document.getElementById('bookPreviewSection');
const bookPreviewSummary = document.getElementById('bookPreviewSummary');
const bookPreviewSelectAllBtn = document.getElementById('bookPreviewSelectAllBtn');
const bookPreviewClearAllBtn = document.getElementById('bookPreviewClearAllBtn');
const bookPreviewList = document.getElementById('bookPreviewList');
const bookUnrecognizedSection = document.getElementById('bookUnrecognizedSection');
const bookUnrecognizedList = document.getElementById('bookUnrecognizedList');
const bookImportConfirmBtn = document.getElementById('bookImportConfirmBtn');

const bookDuplicateOverlay = document.getElementById('bookDuplicateOverlay');
const bookDuplicateMessage = document.getElementById('bookDuplicateMessage');
const bookDuplicateApplyAll = document.getElementById('bookDuplicateApplyAll');
const bookDupSkipBtn = document.getElementById('bookDupSkipBtn');
const bookDupReplaceBtn = document.getElementById('bookDupReplaceBtn');
const bookDupKeepBothBtn = document.getElementById('bookDupKeepBothBtn');

// Snapshot das seções estáticas originais do HTML antes da injeção de controles,
// usado por "Restaurar seções padrão" e pelo reset de ficha nova.
const defaultStaticBlocksSnapshot = refContent
  ? Array.from(refContent.querySelectorAll(':scope > .ref-block')).map(block => ({
      id: block.id,
      group: block.dataset.group,
      html: block.innerHTML,
    }))
  : [];

// customRefEntries é mutado por referência (push/filter) — módulos externos
// (persistence.js) usam a mesma array via import, sem precisar reatribuí-la.
export let customRefEntries = [];

let removedEntryKeys = [];
let removedGroupIds = [];
let refGroupOrder = [];
let refOrder = {};
let refPages = {};
let bookInfo = { linked: false, fileName: null, offset: 0 };
const defaultStaticOrderByBlock = {};

// ---------- Utilitários ----------
function parseValidBookPage(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 && value <= 99999 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999 ? parsed : null;
  }
  return null;
}

function getEntrySearchableText(entryEl) {
  return Array.from(entryEl.children)
    .filter(child => !child.classList.contains('entry-actions') && !child.classList.contains('entry-book-bar'))
    .map(child => child.textContent)
    .join(' ');
}
function isSearchActive() {
  return Boolean(refSearchInput && refSearchInput.value.trim());
}

function generateEntryId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function getEntryKey(entryEl) {
  return entryEl.dataset.entryKey || entryEl.dataset.customEntryId || '';
}

function getEntryTitleText(entryEl) {
  const titleEl = entryEl.querySelector('h4, h5, .entry-title');
  return titleEl ? titleEl.textContent.trim() : 'entrada';
}

// ---------- Estado vazio e Navegação ----------
function updateEmptyCompendiumState() {
  if (!refContent) return;
  const hasBlocks = refContent.querySelectorAll(':scope > .ref-block').length > 0;
  if (refEmptyMessage) {
    refEmptyMessage.style.display = hasBlocks ? 'none' : '';
  }
  if (!hasBlocks && refNoResults) {
    refNoResults.style.display = 'none';
  }
}

function syncRefNav() {
  if (!refNav || !refContent) return;
  refNav.innerHTML = '';
  refContent.querySelectorAll(':scope > .ref-block').forEach(block => {
    const link = document.createElement('a');
    link.href = `#${block.id}`;
    link.textContent = block.dataset.group || block.id;
    refNav.appendChild(link);
  });
}

// ---------- Busca no compêndio ----------
// Filtra as entradas (.entry) visíveis em todo o Compêndio de Classes e Magias.
// Durante busca ativa, tanto os botões de mover entrada quanto os de mover seção
// ficam desabilitados para evitar ambiguidades com itens ocultos pelo filtro.
export function filterReferenceEntries() {
  if (!refSearchInput || !refContent) return;
  const query = normalizeSearchText(refSearchInput.value.trim());
  let totalVisible = 0;
  let totalEntries = 0;

  const blocks = Array.from(refContent.querySelectorAll(':scope > .ref-block'));
  blocks.forEach(block => {
    let visibleInBlock = 0;
    block.querySelectorAll(':scope > .entry').forEach(entry => {
      totalEntries += 1;
      const match = matchesSearchQuery(getEntrySearchableText(entry), refSearchInput.value);
      entry.classList.toggle('ref-hidden', !match);
      if (match) { visibleInBlock += 1; totalVisible += 1; }
    });
    const blockEmpty = Boolean(query) && visibleInBlock === 0;
    block.classList.toggle('ref-hidden', blockEmpty);

    const link = refNav ? refNav.querySelector(`a[href="#${CSS.escape(block.id)}"]`) : null;
    if (link) link.classList.toggle('ref-nav-empty', blockEmpty);
  });

  if (refNoResults) {
    refNoResults.style.display = (blocks.length > 0 && query && totalVisible === 0) ? '' : 'none';
  }
  if (refSearchCount) refSearchCount.textContent = query ? `${totalVisible} de ${totalEntries}` : '';
  updateRefMoveButtonsState();
  updateRefGroupButtonsState();
}

if (refSearchInput) {
  refSearchInput.addEventListener('input', filterReferenceEntries);
}

// ---------- Getters / Setters de estado persistido ----------
export function setRemovedEntryKeys(keys) {
  removedEntryKeys = Array.isArray(keys) ? [...keys] : [];
}

export function getRemovedEntryKeys() {
  return removedEntryKeys;
}

export function setRemovedGroupIds(ids) {
  removedGroupIds = Array.isArray(ids) ? [...ids] : [];
}

export function getRemovedGroupIds() {
  return [...removedGroupIds];
}

export function setRefGroupOrder(order) {
  refGroupOrder = Array.isArray(order) ? [...order] : [];
}

export function getRefGroupOrder() {
  return [...refGroupOrder];
}

export function setRefOrder(order) {
  if (!order || typeof order !== 'object' || Array.isArray(order)) {
    refOrder = {};
    return;
  }
  const cloned = {};
  Object.entries(order).forEach(([groupId, keys]) => {
    if (Array.isArray(keys)) cloned[groupId] = [...keys];
  });
  refOrder = cloned;
}

export function getRefOrder() {
  const out = {};
  Object.entries(refOrder).forEach(([groupId, keys]) => {
    if (Array.isArray(keys)) out[groupId] = [...keys];
  });
  return out;
}

export function setRefPages(pages) {
  if (!pages || typeof pages !== 'object' || Array.isArray(pages)) {
    refPages = {};
    return;
  }
  const next = {};
  Object.entries(pages).forEach(([key, val]) => {
    if (!key || typeof key !== 'string') return;
    const page = parseValidBookPage(val);
    if (page !== null) next[key] = page;
  });
  refPages = next;
}

export function getRefPages() {
  const out = {};
  const activeKeys = refContent
    ? new Set(Array.from(refContent.querySelectorAll('.entry')).map(getEntryKey).filter(Boolean))
    : null;
  Object.entries(refPages).forEach(([key, val]) => {
    const page = parseValidBookPage(val);
    if (page === null) return;
    if (activeKeys && !activeKeys.has(key)) return;
    out[key] = page;
  });
  return out;
}

// ---------- Sincronização e estado dos botões ----------
function syncRefOrderFromDom() {
  if (!refContent) return;
  const next = {};
  refContent.querySelectorAll(':scope > .ref-block').forEach(block => {
    const keys = Array.from(block.querySelectorAll(':scope > .entry'))
      .map(getEntryKey)
      .filter(Boolean);
    if (keys.length) next[block.id] = keys;
  });
  refOrder = next;
}

function syncRefGroupOrderFromDom() {
  if (!refContent) return;
  refGroupOrder = Array.from(refContent.querySelectorAll(':scope > .ref-block'))
    .map(b => b.id)
    .filter(Boolean);
}

export function updateRefMoveButtonsState() {
  const filtering = isSearchActive();
  document.querySelectorAll('#refContent > .ref-block').forEach(block => {
    const entries = Array.from(block.querySelectorAll(':scope > .entry'));
    entries.forEach((entryEl, idx) => {
      const upBtn = entryEl.querySelector('.entry-move-up');
      const downBtn = entryEl.querySelector('.entry-move-down');
      if (upBtn) {
        upBtn.disabled = filtering || idx === 0;
        upBtn.title = filtering ? 'Limpe a busca para reordenar' : 'Mover para cima';
      }
      if (downBtn) {
        downBtn.disabled = filtering || idx === entries.length - 1;
        downBtn.title = filtering ? 'Limpe a busca para reordenar' : 'Mover para baixo';
      }
      entryEl.draggable = !filtering;
    });
  });
}

export function updateRefGroupButtonsState() {
  if (!refContent) return;
  const filtering = isSearchActive();
  const blocks = Array.from(refContent.querySelectorAll(':scope > .ref-block'));
  blocks.forEach((block, idx) => {
    const upBtn = block.querySelector('.group-move-up');
    const downBtn = block.querySelector('.group-move-down');
    if (upBtn) {
      upBtn.disabled = filtering || idx === 0;
      upBtn.title = filtering ? 'Limpe a busca para reordenar seções' : 'Mover seção para cima';
    }
    if (downBtn) {
      downBtn.disabled = filtering || idx === blocks.length - 1;
      downBtn.title = filtering ? 'Limpe a busca para reordenar seções' : 'Mover seção para baixo';
    }
  });
}

// ---------- Reordenação de seções ----------
function moveSection(block, direction, focusBtnSelector) {
  if (isSearchActive() || !refContent) return;
  const blocks = Array.from(refContent.querySelectorAll(':scope > .ref-block'));
  const currentIds = blocks.map(b => b.id);
  const nextIds = moveItem(currentIds, block.id, direction);
  if (nextIds.every((id, i) => id === currentIds[i])) return;

  const byId = new Map(blocks.map(b => [b.id, b]));
  nextIds.forEach(id => {
    const el = byId.get(id);
    if (el) refContent.appendChild(el);
  });

  refGroupOrder = nextIds;
  syncRefNav();
  populateRefGroupSelect();
  updateRefGroupButtonsState();
  filterReferenceEntries();

  if (focusBtnSelector) {
    const btn = block.querySelector(`.group-title ${focusBtnSelector}`);
    if (btn && !btn.disabled) btn.focus();
  }
  scheduleSave();
}

async function deleteSection(block) {
  const groupName = block.dataset.group || block.id;
  const entryCount = block.querySelectorAll(':scope > .entry').length;
  const countText = entryCount === 1 ? '1 entrada será removida' : `${entryCount} entradas serão removidas`;
  const message = entryCount > 0
    ? `Excluir a seção "${groupName}"? (${countText}).`
    : `Excluir a seção vazia "${groupName}"?`;

  const ok = await customConfirm(message, 'Excluir');
  if (!ok) return;

  const isCustomGroup = block.dataset.customGroup === 'true';
  if (!isCustomGroup && block.id && !removedGroupIds.includes(block.id)) {
    removedGroupIds.push(block.id);
  }

  block.querySelectorAll(':scope > .entry').forEach(entryEl => {
    const key = getEntryKey(entryEl);
    if (key) delete refPages[key];
  });
  customRefEntries = filterEntriesOutsideGroup(customRefEntries, groupName, block.id);
  delete refOrder[block.id];

  block.remove();
  syncRefGroupOrderFromDom();
  syncRefNav();
  populateRefGroupSelect();
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
  filterReferenceEntries();
  scheduleSave();
}

function addGroupControls(block) {
  const titleEl = block.querySelector('.group-title');
  if (!titleEl || titleEl.querySelector('.group-actions')) return;

  const groupName = block.dataset.group || titleEl.textContent.trim();
  titleEl.textContent = '';

  const textSpan = document.createElement('span');
  textSpan.className = 'group-title-text';
  textSpan.textContent = groupName;

  const actions = document.createElement('div');
  actions.className = 'group-actions';

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.className = 'group-move-btn group-move-up';
  upBtn.setAttribute('aria-label', `Mover seção ${groupName} para cima`);
  upBtn.title = 'Mover seção para cima';
  upBtn.textContent = '↑';
  upBtn.addEventListener('click', () => moveSection(block, -1, '.group-move-up'));

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.className = 'group-move-btn group-move-down';
  downBtn.setAttribute('aria-label', `Mover seção ${groupName} para baixo`);
  downBtn.title = 'Mover seção para baixo';
  downBtn.textContent = '↓';
  downBtn.addEventListener('click', () => moveSection(block, 1, '.group-move-down'));

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'group-remove-btn';
  removeBtn.setAttribute('aria-label', `Excluir seção ${groupName}`);
  removeBtn.title = `Excluir seção ${groupName}`;
  removeBtn.textContent = '✕';
  removeBtn.addEventListener('click', () => deleteSection(block));

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(removeBtn);

  titleEl.appendChild(textSpan);
  titleEl.appendChild(actions);
}

// ---------- Reordenação de entradas dentro da seção ----------
function moveEntry(entryEl, direction, focusBtnSelector) {
  if (isSearchActive()) return;
  const block = entryEl.closest('.ref-block');
  if (!block) return;

  const entries = Array.from(block.querySelectorAll(':scope > .entry'));
  const keys = entries.map(getEntryKey);
  const currentKey = getEntryKey(entryEl);
  const nextKeys = moveItem(keys, currentKey, direction);
  if (nextKeys.every((k, i) => k === keys[i])) return;

  const byKey = new Map(entries.map(el => [getEntryKey(el), el]));
  nextKeys.forEach(k => {
    const el = byKey.get(k);
    if (el) block.appendChild(el);
  });

  syncRefOrderFromDom();
  updateRefMoveButtonsState();
  if (focusBtnSelector) {
    const btn = entryEl.querySelector(focusBtnSelector);
    if (btn && !btn.disabled) btn.focus();
  }
  scheduleSave();
}

// ---------- Arrastar e Soltar entradas (HTML5 DnD dentro do mesmo grupo) ----------
let draggedEntry = null;
let draggedBlock = null;

function attachEntryDragHandlers(entryEl) {
  entryEl.addEventListener('dragstart', (e) => {
    if (isSearchActive()) {
      e.preventDefault();
      return;
    }
    draggedEntry = entryEl;
    draggedBlock = entryEl.closest('.ref-block');
    entryEl.classList.add('entry-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', getEntryKey(entryEl));
    }
  });

  entryEl.addEventListener('dragover', (e) => {
    if (!draggedEntry || draggedEntry === entryEl || isSearchActive()) return;
    const targetBlock = entryEl.closest('.ref-block');
    if (!targetBlock || targetBlock !== draggedBlock) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const rect = entryEl.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    entryEl.classList.toggle('entry-drop-before', !after);
    entryEl.classList.toggle('entry-drop-after', after);
  });

  entryEl.addEventListener('dragleave', () => {
    entryEl.classList.remove('entry-drop-before', 'entry-drop-after');
  });

  entryEl.addEventListener('drop', (e) => {
    entryEl.classList.remove('entry-drop-before', 'entry-drop-after');
    if (!draggedEntry || draggedEntry === entryEl || isSearchActive()) return;
    const targetBlock = entryEl.closest('.ref-block');
    if (!targetBlock || targetBlock !== draggedBlock) return;
    e.preventDefault();
    const rect = entryEl.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    if (after) {
      targetBlock.insertBefore(draggedEntry, entryEl.nextElementSibling);
    } else {
      targetBlock.insertBefore(draggedEntry, entryEl);
    }
    syncRefOrderFromDom();
    updateRefMoveButtonsState();
    scheduleSave();
  });

  entryEl.addEventListener('dragend', () => {
    entryEl.classList.remove('entry-dragging');
    document.querySelectorAll('.entry-drop-before, .entry-drop-after').forEach(el => {
      el.classList.remove('entry-drop-before', 'entry-drop-after');
    });
    draggedEntry = null;
    draggedBlock = null;
  });
}

// ---------- Livro (PDF) e páginas por entrada ----------
function showBookToast(message) {
  if (!bookToast || !bookToastMessage) return;
  bookToastMessage.textContent = message;
  bookToast.style.display = '';
  clearTimeout(showBookToast._t);
  showBookToast._t = setTimeout(() => {
    bookToast.style.display = 'none';
  }, 5000);
}

function updateEntryBookUi(entryEl) {
  const key = getEntryKey(entryEl);
  const page = key ? parseValidBookPage(refPages[key]) : null;
  const titleText = getEntryTitleText(entryEl);
  const bar = entryEl.querySelector('.entry-book-bar');
  const badge = entryEl.querySelector('.entry-page-badge');
  const openBtn = entryEl.querySelector('.entry-open-book-btn');
  const pageBtn = entryEl.querySelector('.entry-page-btn');

  if (pageBtn) {
    pageBtn.classList.toggle('has-page', page !== null);
    pageBtn.title = page !== null
      ? `Página ${page} (clique para alterar ou limpar)`
      : 'Definir página no livro';
  }

  if (!bar || !badge || !openBtn) return;

  if (page === null) {
    bar.style.display = 'none';
    badge.textContent = '';
    return;
  }

  bar.style.display = '';
  badge.textContent = `p. ${page}`;

  if (bookInfo.linked) {
    openBtn.disabled = false;
    openBtn.title = `Abrir no livro na página ${page}`;
    openBtn.setAttribute('aria-label', `Abrir ${titleText} no livro, página ${page}`);
  } else {
    openBtn.disabled = true;
    openBtn.title = 'Vincule um PDF no painel "Livro (PDF)" acima para abrir na página';
    openBtn.setAttribute('aria-label', `Abrir ${titleText} no livro, página ${page} (nenhum PDF vinculado)`);
  }
}

export function applyRefPages() {
  if (!refContent) return;
  refContent.querySelectorAll(':scope > .ref-block > .entry').forEach(updateEntryBookUi);
}

function renderBookInfo(info) {
  bookInfo = info && typeof info === 'object'
    ? {
        linked: Boolean(info.linked),
        fileName: info.fileName || null,
        offset: Number.isInteger(info.offset) ? info.offset : 0,
        warning: info.warning || '',
      }
    : { linked: false, fileName: null, offset: 0, warning: '' };

  if (bookFileStatus) {
    if (bookInfo.linked && bookInfo.fileName) {
      bookFileStatus.textContent = bookInfo.fileName;
    } else if (bookInfo.warning && bookInfo.fileName) {
      bookFileStatus.textContent = `${bookInfo.fileName} (não encontrado)`;
    } else {
      bookFileStatus.textContent = 'Nenhum PDF vinculado';
    }
  }

  if (bookSummaryStatus) {
    if (bookInfo.linked && bookInfo.fileName) {
      bookSummaryStatus.textContent = bookInfo.fileName;
    } else if (bookInfo.warning) {
      bookSummaryStatus.textContent = 'Arquivo não encontrado';
    } else {
      bookSummaryStatus.textContent = 'Nenhum PDF vinculado';
    }
  }

  if (bookWarning) {
    if (bookInfo.warning) {
      bookWarning.textContent = bookInfo.warning;
      bookWarning.style.display = '';
    } else {
      bookWarning.textContent = '';
      bookWarning.style.display = 'none';
    }
  }

  if (bookClearBtn) {
    bookClearBtn.disabled = !bookInfo.linked && !bookInfo.warning;
  }

  if (bookImportSpellsBtn) {
    bookImportSpellsBtn.disabled = !bookInfo.linked;
    bookImportSpellsBtn.title = bookInfo.linked
      ? 'Extrair e revisar magias do PDF vinculado'
      : 'Vincule um PDF no painel acima para importar magias';
  }

  if (bookOffsetInput && document.activeElement !== bookOffsetInput) {
    bookOffsetInput.value = String(bookInfo.offset);
  }

  updateImportPageReadouts();
  applyRefPages();
}

async function refreshBookInfo() {
  if (!window.api || !window.api.getBookInfo) return;
  try {
    const info = await window.api.getBookInfo();
    renderBookInfo(info);
  } catch (err) {
    console.warn('Não foi possível obter informações do livro PDF:', err);
  }
}

async function openBookAtPage(page) {
  const safePage = parseValidBookPage(page);
  if (safePage === null) return;
  if (!window.api || !window.api.openBookPage) {
    await customAlert('A abertura do livro PDF está disponível apenas no aplicativo Electron.');
    return;
  }
  try {
    const res = await window.api.openBookPage(safePage);
    if (!res || res.ok === false) {
      await refreshBookInfo();
      await customAlert((res && res.error) || 'Não foi possível abrir o PDF.');
      return;
    }
    if (res.mode === 'external') {
      showBookToast('Visualizador embutido indisponível; PDF aberto no leitor padrão do sistema (sem pular de página).');
    }
  } catch (err) {
    console.warn('Falha ao abrir página do livro:', err);
    await customAlert('Não foi possível abrir o arquivo PDF.');
  }
}

async function promptEntryPage(entryEl) {
  const key = getEntryKey(entryEl);
  if (!key) return;
  const titleText = getEntryTitleText(entryEl);
  const current = parseValidBookPage(refPages[key]);
  const answer = await customPrompt(
    `Página do livro para "${titleText}" (deixe vazio para limpar):`,
    current !== null ? String(current) : ''
  );
  if (answer === null) return;

  const trimmed = answer.trim();
  if (!trimmed) {
    delete refPages[key];
    updateEntryBookUi(entryEl);
    scheduleSave();
    return;
  }

  const parsed = parseValidBookPage(trimmed);
  if (parsed === null) {
    await customAlert('Informe um número de página inteiro entre 1 e 99999 (ou deixe vazio para limpar).');
    return;
  }

  refPages[key] = parsed;
  updateEntryBookUi(entryEl);
  scheduleSave();
}

function addEntryControls(entryEl, onConfirmedRemove) {
  const titleText = getEntryTitleText(entryEl);

  const actions = document.createElement('div');
  actions.className = 'entry-actions';

  const pageBtn = document.createElement('button');
  pageBtn.type = 'button';
  pageBtn.className = 'entry-page-btn';
  pageBtn.setAttribute('aria-label', `Definir página no livro para ${titleText}`);
  pageBtn.title = 'Definir página no livro';
  pageBtn.textContent = 'pág.';
  pageBtn.addEventListener('click', () => promptEntryPage(entryEl));

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.className = 'entry-move-btn entry-move-up';
  upBtn.setAttribute('aria-label', `Mover ${titleText} para cima`);
  upBtn.title = 'Mover para cima';
  upBtn.textContent = '↑';
  upBtn.addEventListener('click', () => moveEntry(entryEl, -1, '.entry-move-up'));

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.className = 'entry-move-btn entry-move-down';
  downBtn.setAttribute('aria-label', `Mover ${titleText} para baixo`);
  downBtn.title = 'Mover para baixo';
  downBtn.textContent = '↓';
  downBtn.addEventListener('click', () => moveEntry(entryEl, 1, '.entry-move-down'));

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'entry-remove';
  removeBtn.setAttribute('aria-label', `Remover ${titleText}`);
  removeBtn.title = 'Remover esta entrada da referência';
  removeBtn.textContent = '✕';
  removeBtn.addEventListener('click', async () => {
    const ok = await customConfirm('Remover esta entrada do Compêndio de Classes e Magias?');
    if (!ok) return;
    const key = getEntryKey(entryEl);
    if (key) delete refPages[key];
    onConfirmedRemove();
    entryEl.remove();
    syncRefOrderFromDom();
    updateRefMoveButtonsState();
    scheduleSave();
    filterReferenceEntries();
  });

  actions.appendChild(pageBtn);
  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(removeBtn);
  entryEl.appendChild(actions);

  const bookBar = document.createElement('div');
  bookBar.className = 'entry-book-bar';
  bookBar.style.display = 'none';

  const pageBadge = document.createElement('span');
  pageBadge.className = 'entry-page-badge';

  const openBookBtn = document.createElement('button');
  openBookBtn.type = 'button';
  openBookBtn.className = 'entry-open-book-btn';
  openBookBtn.textContent = '📖 Abrir no livro';
  openBookBtn.addEventListener('click', () => {
    const key = getEntryKey(entryEl);
    const page = key ? refPages[key] : null;
    openBookAtPage(page);
  });

  bookBar.appendChild(pageBadge);
  bookBar.appendChild(openBookBtn);
  entryEl.appendChild(bookBar);

  updateEntryBookUi(entryEl);
  attachEntryDragHandlers(entryEl);
}

// ---------- Chaves e Inicialização de blocos estáticos ----------
function keyForStaticEntry(entryEl) {
  const block = entryEl.closest('.ref-block');
  const titleEl = entryEl.querySelector('h4, h5, .entry-title');
  const title = titleEl ? titleEl.textContent.trim() : '';
  if (title) {
    const entriesWithSameTitle = Array.from(block.querySelectorAll(':scope > .entry')).filter(el => {
      const t = el.querySelector('h4, h5, .entry-title');
      return t && t.textContent.trim() === title;
    });
    const dupIdx = entriesWithSameTitle.indexOf(entryEl);
    return buildStaticEntryKey(block.id, title, dupIdx);
  }
  const siblingsEntries = Array.from(block.children).filter(c => c.classList.contains('entry'));
  const idx = siblingsEntries.indexOf(entryEl);
  return buildStaticEntryKey(block.id, '', 0, idx);
}

function initStaticBlock(block) {
  addGroupControls(block);
  const keys = [];
  block.querySelectorAll(':scope > .entry').forEach(entryEl => {
    if (entryEl.dataset.customEntryId) return;
    const key = keyForStaticEntry(entryEl);
    entryEl.dataset.entryKey = key;
    keys.push(key);
    addEntryControls(entryEl, () => {
      if (!removedEntryKeys.includes(key)) removedEntryKeys.push(key);
    });
  });
  defaultStaticOrderByBlock[block.id] = keys;
}

function initStaticCompendium() {
  if (!refContent) return;
  refContent.querySelectorAll(':scope > .ref-block').forEach(initStaticBlock);
  syncRefNav();
  updateRefMoveButtonsState();
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
}
initStaticCompendium();

// ---------- Aplicação de remoções e ordens salvas ----------
export function applyRemovedGroups() {
  if (!refContent) return;
  removedGroupIds.forEach(id => {
    const block = refContent.querySelector(`:scope > .ref-block#${CSS.escape(id)}:not([data-custom-group="true"])`);
    if (block) block.remove();
  });
  syncRefNav();
  populateRefGroupSelect();
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
}

export function applyRemovedEntries() {
  removedEntryKeys.forEach(key => {
    const el = document.querySelector(`.ref-block .entry[data-entry-key="${CSS.escape(key)}"]`);
    if (el) el.remove();
  });
  updateRefMoveButtonsState();
}

export function applyRefGroupOrder() {
  if (!refContent) return;
  const blocks = Array.from(refContent.querySelectorAll(':scope > .ref-block'));
  const currentIds = blocks.map(b => b.id);
  const orderedIds = applySavedOrder(currentIds, refGroupOrder);

  const byId = new Map(blocks.map(b => [b.id, b]));
  orderedIds.forEach(id => {
    const el = byId.get(id);
    if (el) refContent.appendChild(el);
  });

  syncRefNav();
  populateRefGroupSelect();
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
  filterReferenceEntries();
}

export function applyRefOrder() {
  document.querySelectorAll('#refContent > .ref-block').forEach(block => {
    const savedOrder = refOrder[block.id] || defaultStaticOrderByBlock[block.id];
    if (!Array.isArray(savedOrder) || savedOrder.length === 0) return;

    const currentEntries = Array.from(block.querySelectorAll(':scope > .entry'));
    const entryByKey = new Map();
    const currentKeys = [];
    const unkeyed = [];
    currentEntries.forEach(el => {
      const k = getEntryKey(el);
      if (k) {
        entryByKey.set(k, el);
        currentKeys.push(k);
      } else {
        unkeyed.push(el);
      }
    });

    const orderedKeys = applySavedOrder(currentKeys, savedOrder);
    orderedKeys.forEach(key => {
      const el = entryByKey.get(key);
      if (el) block.appendChild(el);
    });
    unkeyed.forEach(el => block.appendChild(el));
  });
  updateRefMoveButtonsState();
  filterReferenceEntries();
}

// ---------- Seletor de categoria e criação de blocos ----------
export function populateRefGroupSelect(selectValue) {
  if (!refGroupSelect || !refContent) return;
  const groups = Array.from(refContent.querySelectorAll(':scope > .ref-block')).map(b => b.dataset.group);
  const keep = selectValue !== undefined ? selectValue : refGroupSelect.value;
  refGroupSelect.innerHTML = groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('')
    + '<option value="__new__">+ Nova categoria...</option>';
  if (groups.includes(keep) || keep === '__new__') {
    refGroupSelect.value = keep;
  } else {
    refGroupSelect.selectedIndex = 0;
  }
  syncNewGroupFieldVisibility();
}

function ensureRefBlock(groupName) {
  if (!refContent) return null;
  const id = slugify(groupName);
  let block = Array.from(refContent.querySelectorAll(':scope > .ref-block')).find(
    b => b.dataset.group === groupName || b.id === id
  );
  if (block) return block;

  // Se o usuário recriar uma categoria com o mesmo slug de uma seção padrão
  // previamente excluída, remove esse id de removedGroupIds para não apagá-la
  // no próximo carregamento.
  removedGroupIds = removedGroupIds.filter(gid => gid !== id);

  block = document.createElement('article');
  block.className = 'ref-block';
  block.dataset.group = groupName;
  block.dataset.customGroup = 'true';
  block.id = id;
  block.innerHTML = `<h3 class="group-title">${escapeHtml(groupName)}</h3>`;
  addGroupControls(block);

  // Categorias novas vão sempre para o FINAL da lista (ordem livre).
  refContent.appendChild(block);

  syncRefGroupOrderFromDom();
  syncRefNav();
  populateRefGroupSelect(groupName);
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
  return block;
}

export function renderRefEntry(entry) {
  const block = ensureRefBlock(entry.group);
  if (!block) return;
  const div = document.createElement('div');
  div.className = 'entry custom-entry';
  div.dataset.customEntryId = entry.id;
  div.innerHTML = `
    <h4>${escapeHtml(entry.title)}${entry.tag ? ` <span class="tag">${escapeHtml(entry.tag)}</span>` : ''}</h4>
    ${entry.meta ? `<p class="meta">${escapeHtml(entry.meta)}</p>` : ''}
    <p>${escapeHtml(entry.description)}</p>
  `;
  addEntryControls(div, () => {
    customRefEntries = customRefEntries.filter(e => e.id !== entry.id);
  });
  block.appendChild(div);
  updateRefMoveButtonsState();
  filterReferenceEntries();
}

export function addCustomRefEntry(entry) {
  customRefEntries.push(entry);
  renderRefEntry(entry);
}

// ---------- Restaurar seções padrão e Reset ----------
export function restoreDefaultSections() {
  if (!refContent) return;
  removedGroupIds = [];
  removedEntryKeys = [];
  refGroupOrder = [];

  refContent.innerHTML = '';
  defaultStaticBlocksSnapshot.forEach(snap => {
    const block = document.createElement('article');
    block.className = 'ref-block';
    block.id = snap.id;
    block.dataset.group = snap.group;
    block.innerHTML = snap.html;
    refContent.appendChild(block);
    initStaticBlock(block);
  });

  customRefEntries.forEach(entry => {
    renderRefEntry(entry);
  });

  applyRefOrder();
  applyRefPages();
  syncRefGroupOrderFromDom();
  syncRefNav();
  populateRefGroupSelect();
  updateRefGroupButtonsState();
  updateEmptyCompendiumState();
  filterReferenceEntries();
}

if (restoreDefaultRefGroupsBtn) {
  restoreDefaultRefGroupsBtn.addEventListener('click', async () => {
    const ok = await customConfirm(
      'Restaurar todas as seções padrão e entradas originais do Compêndio? Suas entradas personalizadas serão mantidas.',
      'Restaurar'
    );
    if (!ok) return;
    restoreDefaultSections();
    scheduleSave();
  });
}

// Remove todas as entradas customizadas e restaura seções padrão (usado ao criar personagem novo).
export function clearCustomRefEntries() {
  customRefEntries.length = 0;
  refOrder = {};
  restoreDefaultSections();
}

if (refGroupSelect) {
  populateRefGroupSelect();
  refGroupSelect.addEventListener('change', () => {
    refNewGroupField.style.display = (refGroupSelect.value === '__new__') ? '' : 'none';
  });
}

if (addRefEntryBtn) {
  addRefEntryBtn.addEventListener('click', async () => {
    const isNew = refGroupSelect.value === '__new__';
    const group = (isNew ? refNewGroupInput.value : refGroupSelect.value).trim();
    const title = refTitleInput.value.trim();
    const description = refDescriptionInput.value.trim();
    if (!group || !title || !description) {
      await customAlert('Preencha ao menos Categoria, Título e Descrição.');
      return;
    }

    let page = null;
    const rawPage = refPageInput ? refPageInput.value.trim() : '';
    if (rawPage) {
      page = parseValidBookPage(rawPage);
      if (page === null) {
        await customAlert('Página no livro inválida. Informe um número inteiro entre 1 e 99999.');
        return;
      }
    }

    const entry = {
      id: generateEntryId(),
      group,
      title,
      tag: refTagInput.value.trim(),
      meta: refMetaInput.value.trim(),
      description,
    };
    if (page !== null) {
      refPages[entry.id] = page;
    }
    customRefEntries.push(entry);
    renderRefEntry(entry);
    syncRefOrderFromDom();
    syncRefGroupOrderFromDom();
    populateRefGroupSelect(group);
    refNewGroupField.style.display = 'none';
    refTitleInput.value = '';
    refTagInput.value = '';
    if (refPageInput) refPageInput.value = '';
    refMetaInput.value = '';
    refDescriptionInput.value = '';
    refNewGroupInput.value = '';
    refTitleInput.focus();
    scheduleSave();
  });
}

// ---------- Listeners do painel Livro (PDF) ----------
async function saveBookOffsetFromInput() {
  if (!bookOffsetInput) return;
  const raw = bookOffsetInput.value.trim();
  if (!/^[+-]?\d+$/.test(raw)) {
    await customAlert('Informe um número inteiro entre -999 e 999 para o deslocamento.');
    bookOffsetInput.value = String(bookInfo.offset ?? 0);
    return;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < -999 || parsed > 999) {
    await customAlert('O deslocamento de páginas deve estar entre -999 e 999.');
    bookOffsetInput.value = String(bookInfo.offset ?? 0);
    return;
  }
  if (!window.api || !window.api.setBookOffset) return;
  try {
    const res = await window.api.setBookOffset(parsed);
    renderBookInfo(res);
    if (res && res.ok === false) {
      await customAlert(res.error || 'Não foi possível salvar o deslocamento.');
      return;
    }
    showBookToast(`Deslocamento de páginas salvo (${res.offset}).`);
  } catch (err) {
    console.warn('Falha ao salvar deslocamento do PDF:', err);
    await customAlert('Não foi possível salvar o deslocamento.');
  }
}

if (bookChooseBtn && window.api && window.api.chooseBookPdf) {
  bookChooseBtn.addEventListener('click', async () => {
    try {
      const res = await window.api.chooseBookPdf();
      renderBookInfo(res);
      if (res && res.error && !res.canceled) {
        await customAlert(res.error);
      }
    } catch (err) {
      console.warn('Falha ao escolher PDF do livro:', err);
      await customAlert('Não foi possível vincular o PDF.');
    }
  });
}

if (bookClearBtn && window.api && window.api.clearBookPdf) {
  bookClearBtn.addEventListener('click', async () => {
    try {
      const res = await window.api.clearBookPdf();
      renderBookInfo(res);
    } catch (err) {
      console.warn('Falha ao remover vínculo do PDF:', err);
    }
  });
}

if (bookSaveOffsetBtn) {
  bookSaveOffsetBtn.addEventListener('click', saveBookOffsetFromInput);
}

if (bookOffsetInput) {
  bookOffsetInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveBookOffsetFromInput();
    }
  });
}

refreshBookInfo();

// ---------- Importação assistida de magias do PDF ----------
const DISCARD_REASON_LABELS = {
  margem_superior: 'Margem sup.',
  margem_inferior: 'Margem inf.',
  cabecalho_rodape: 'Cabeçalho/rodapé',
  numero_pagina: 'Nº página',
  repetido_entre_paginas: 'Repetido',
  texto_rotacionado: 'Vertical/rotac.',
};

let currentPreviewItems = [];
let scanInProgress = false;
let unsubscribeScanProgress = null;

function computePdfPageLocal(printedPage, offset) {
  const safe = parseValidBookPage(printedPage);
  if (safe === null) return null;
  const off = Number.isInteger(offset) ? offset : 0;
  return Math.max(1, safe + off);
}

function computePrintedPageFromPdf(pdfPage, offset) {
  const safe = parseValidBookPage(pdfPage);
  if (safe === null) return 1;
  const off = Number.isInteger(offset) ? offset : 0;
  return Math.max(1, safe - off);
}

function formatDualPageLabel(printedPage, pdfPage) {
  return `Livro p. ${printedPage} / PDF p. ${pdfPage}`;
}

function updateSingleReadout(inputEl, readoutEl) {
  if (!inputEl || !readoutEl) return;
  const printed = parseValidBookPage(inputEl.value);
  if (printed === null) {
    readoutEl.textContent = 'Página inválida (use 1..99999)';
    return;
  }
  const pdf = computePdfPageLocal(printed, bookInfo.offset);
  readoutEl.textContent = formatDualPageLabel(printed, pdf);
}

function updateImportPageReadouts() {
  updateSingleReadout(bookScanFromInput, bookScanFromReadout);
  updateSingleReadout(bookScanToInput, bookScanToReadout);
  updateSingleReadout(bookDiagPageInput, bookDiagPageReadout);
}

function showOffsetMismatchWarning(show) {
  if (!bookImportOffsetWarning) return;
  if (show && bookInfo.offset !== 0) {
    bookImportOffsetWarning.textContent =
      `Aviso: o deslocamento salvo é ${bookInfo.offset}, mas a página impressa detectada coincide com o índice do PDF. Confira se o deslocamento deveria ser 0.`;
    bookImportOffsetWarning.style.display = '';
  } else {
    bookImportOffsetWarning.textContent = '';
    bookImportOffsetWarning.style.display = 'none';
  }
}

function setImportScanningUi(active) {
  scanInProgress = active;
  if (bookScanStartBtn) bookScanStartBtn.disabled = active;
  if (bookDiagBtn) bookDiagBtn.disabled = active;
  if (bookScanProgressWrap) bookScanProgressWrap.style.display = active ? '' : 'none';
  if (bookImportConfirmBtn && active) bookImportConfirmBtn.disabled = true;
}

function updateImportConfirmState() {
  if (!bookImportConfirmBtn) return;
  const checkedCount = currentPreviewItems.filter(it => it.checked).length;
  bookImportConfirmBtn.disabled = scanInProgress || checkedCount === 0;
  bookImportConfirmBtn.textContent = checkedCount > 0
    ? `Importar selecionadas (${checkedCount})`
    : 'Importar selecionadas';
}

function renderPreviewList(result) {
  if (!bookPreviewSection || !bookPreviewList || !bookPreviewSummary) return;

  const blocos = Array.isArray(result.blocos) ? result.blocos : [];
  const naoReconhecidos = Array.isArray(result.naoReconhecidos) ? result.naoReconhecidos : [];
  const semTexto = Array.isArray(result.paginasSemTexto) ? result.paginasSemTexto : [];

  currentPreviewItems = blocos.map((spell, idx) => ({
    index: idx,
    checked: true,
    editedName: spell.name || `Magia ${idx + 1}`,
    spell,
  }));

  const parts = [
    `${blocos.length} magia(s) reconhecida(s)`,
    `${naoReconhecidos.length} bloco(s) não reconhecido(s)`,
  ];
  if (semTexto.length > 0) {
    const dualPages = semTexto.map(p => formatDualPageLabel(computePrintedPageFromPdf(p, bookInfo.offset), p));
    parts.push(`Páginas sem texto extraível (puladas): ${dualPages.join(', ')}`);
  }
  bookPreviewSummary.textContent = parts.join(' · ');

  bookPreviewList.innerHTML = '';
  if (currentPreviewItems.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'book-preview-meta';
    empty.textContent = 'Nenhuma magia completa foi reconhecida neste intervalo. Use "Ver texto de uma página" para conferir a extração.';
    bookPreviewList.appendChild(empty);
  } else {
    currentPreviewItems.forEach((item) => {
      const { spell } = item;
      const card = document.createElement('div');
      card.className = 'book-preview-card';

      const top = document.createElement('div');
      top.className = 'book-preview-card-top';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = item.checked;
      cb.setAttribute('aria-label', `Selecionar ${item.editedName}`);
      cb.addEventListener('change', () => {
        item.checked = cb.checked;
        updateImportConfirmState();
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'book-preview-name-input';
      nameInput.value = item.editedName;
      nameInput.setAttribute('aria-label', `Nome da magia na página ${spell.page}`);
      nameInput.addEventListener('input', () => {
        item.editedName = nameInput.value;
      });

      const groupLabel = spell.level === 0
        ? 'Truques'
        : (spell.level >= 1 && spell.level <= 9 ? `Magias — ${spell.level}º círculo` : 'Magias');
      const groupBadge = document.createElement('span');
      groupBadge.className = 'tag';
      groupBadge.textContent = [groupLabel, spell.school].filter(Boolean).join(' · ');

      const printedPage = computePrintedPageFromPdf(spell.page, bookInfo.offset);
      const pageBadge = document.createElement('span');
      pageBadge.className = 'entry-page-badge';
      pageBadge.textContent = formatDualPageLabel(printedPage, spell.page);

      top.appendChild(cb);
      top.appendChild(nameInput);
      top.appendChild(groupBadge);
      top.appendChild(pageBadge);

      const meta = document.createElement('p');
      meta.className = 'book-preview-meta';
      meta.textContent = [
        spell.levelSchoolRaw,
        spell.castingTime,
        spell.range,
        spell.components,
        spell.duration,
      ].filter(Boolean).join(' · ');

      const excerpt = document.createElement('p');
      excerpt.className = 'book-preview-excerpt';
      const fullText = spell.higherLevels
        ? `${spell.text}\nEm Níveis Superiores: ${spell.higherLevels}`
        : spell.text;
      excerpt.textContent = fullText.length > 220 ? `${fullText.slice(0, 220)}…` : fullText;

      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(excerpt);
      bookPreviewList.appendChild(card);
    });
  }

  if (bookUnrecognizedSection && bookUnrecognizedList) {
    bookUnrecognizedList.innerHTML = '';
    if (naoReconhecidos.length > 0) {
      bookUnrecognizedSection.style.display = '';
      naoReconhecidos.forEach((cand) => {
        const card = document.createElement('div');
        card.className = 'book-unrecognized-card';
        const printedPage = computePrintedPageFromPdf(cand.page, bookInfo.offset);

        const title = document.createElement('strong');
        title.textContent = `${cand.name || 'Bloco sem nome'} (${formatDualPageLabel(printedPage, cand.page)})`;

        const reason = document.createElement('span');
        reason.className = 'book-preview-meta';
        reason.textContent = `Motivo: ${cand.reason} (confiança ${Math.round((cand.confidence || 0) * 100)}%)`;

        const snippet = document.createElement('p');
        snippet.className = 'book-preview-excerpt';
        const raw = cand.rawText || '';
        snippet.textContent = raw.length > 180 ? `${raw.slice(0, 180)}…` : raw;

        const manualBtn = document.createElement('button');
        manualBtn.type = 'button';
        manualBtn.className = 'ghost-btn';
        manualBtn.textContent = 'Cadastrar manualmente';
        manualBtn.addEventListener('click', () => {
          closeBookImportModal();
          const addDetails = document.querySelector('.ref-add-details');
          if (addDetails) addDetails.open = true;
          if (refTitleInput) refTitleInput.value = cand.name || '';
          if (refPageInput) refPageInput.value = String(printedPage);
          if (refDescriptionInput) refDescriptionInput.value = cand.rawText || '';
          if (refTitleInput) refTitleInput.focus();
        });

        card.appendChild(title);
        card.appendChild(reason);
        if (raw) card.appendChild(snippet);
        card.appendChild(manualBtn);
        bookUnrecognizedList.appendChild(card);
      });
    } else {
      bookUnrecognizedSection.style.display = 'none';
    }
  }

  bookPreviewSection.style.display = '';
  updateImportConfirmState();
}

function askDuplicateChoice(spellTitle, groupName) {
  return new Promise((resolve) => {
    if (!bookDuplicateOverlay) {
      resolve({ choice: 'skip', applyAll: false });
      return;
    }
    if (bookDuplicateMessage) {
      bookDuplicateMessage.textContent = `Já existe uma entrada chamada "${spellTitle}" em "${groupName}". O que deseja fazer?`;
    }
    if (bookDuplicateApplyAll) bookDuplicateApplyAll.checked = false;
    bookDuplicateOverlay.style.display = 'flex';

    const cleanup = (choice) => {
      const applyAll = Boolean(bookDuplicateApplyAll && bookDuplicateApplyAll.checked);
      bookDuplicateOverlay.style.display = 'none';
      bookDupSkipBtn?.removeEventListener('click', onSkip);
      bookDupReplaceBtn?.removeEventListener('click', onReplace);
      bookDupKeepBothBtn?.removeEventListener('click', onKeepBoth);
      bookDuplicateOverlay.removeEventListener('click', onOverlay);
      document.removeEventListener('keydown', onKeydown);
      resolve({ choice, applyAll });
    };
    const onSkip = () => cleanup('skip');
    const onReplace = () => cleanup('replace');
    const onKeepBoth = () => cleanup('keep');
    const onOverlay = (e) => { if (e.target === bookDuplicateOverlay) cleanup('skip'); };
    const onKeydown = (e) => { if (e.key === 'Escape') cleanup('skip'); };

    bookDupSkipBtn?.addEventListener('click', onSkip);
    bookDupReplaceBtn?.addEventListener('click', onReplace);
    bookDupKeepBothBtn?.addEventListener('click', onKeepBoth);
    bookDuplicateOverlay.addEventListener('click', onOverlay);
    document.addEventListener('keydown', onKeydown);
    bookDupSkipBtn?.focus();
  });
}

function targetGroupForSpell(spell) {
  if (spell.level === 0) return 'Truques';
  if (Number.isInteger(spell.level) && spell.level >= 1 && spell.level <= 9) {
    return `Magias — ${spell.level}º círculo`;
  }
  return 'Magias';
}

function buildEntryFromSpell(spell, titleOverride) {
  const title = (titleOverride || spell.name || 'Magia sem nome').trim();
  const group = targetGroupForSpell(spell);
  const tag = [spell.school, spell.ritual ? 'Ritual' : ''].filter(Boolean).join(' · ');
  const meta = [
    spell.classes,
    spell.castingTime,
    spell.range,
    spell.components,
    spell.duration,
  ].filter(Boolean).join(' · ');
  const description = spell.higherLevels
    ? `${spell.text}\n\nEm Níveis Superiores: ${spell.higherLevels}`
    : (spell.text || '');

  return {
    id: generateEntryId(),
    group,
    title,
    tag,
    meta,
    description,
  };
}

function removeExistingEntryForReplace(entryEl) {
  const key = getEntryKey(entryEl);
  if (key) delete refPages[key];
  const customId = entryEl.dataset.customEntryId;
  if (customId) {
    customRefEntries = customRefEntries.filter(e => e.id !== customId);
  } else if (entryEl.dataset.entryKey) {
    const staticKey = entryEl.dataset.entryKey;
    if (!removedEntryKeys.includes(staticKey)) {
      removedEntryKeys.push(staticKey);
    }
  }
  entryEl.remove();
}

function openBookImportModal() {
  if (!bookImportOverlay) return;
  if (!bookInfo.linked) {
    customAlert('Vincule um arquivo PDF no painel "Livro (PDF)" antes de importar magias.');
    return;
  }
  updateImportPageReadouts();
  showOffsetMismatchWarning(false);
  if (bookDiagResult) bookDiagResult.style.display = 'none';
  if (bookPreviewSection) bookPreviewSection.style.display = 'none';
  currentPreviewItems = [];
  updateImportConfirmState();
  bookImportOverlay.style.display = 'flex';
  bookScanFromInput?.focus();
}

function closeBookImportModal() {
  if (!bookImportOverlay) return;
  if (scanInProgress && window.api && window.api.cancelBookScan) {
    window.api.cancelBookScan().catch(() => {});
  }
  setImportScanningUi(false);
  bookImportOverlay.style.display = 'none';
}

if (bookImportSpellsBtn) {
  bookImportSpellsBtn.addEventListener('click', openBookImportModal);
}
if (bookImportCloseBtn) {
  bookImportCloseBtn.addEventListener('click', closeBookImportModal);
}
if (bookImportFooterCloseBtn) {
  bookImportFooterCloseBtn.addEventListener('click', closeBookImportModal);
}
if (bookImportOverlay) {
  bookImportOverlay.addEventListener('click', (e) => {
    if (e.target === bookImportOverlay && !scanInProgress) {
      closeBookImportModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      bookImportOverlay.style.display === 'flex' &&
      (!bookDuplicateOverlay || bookDuplicateOverlay.style.display === 'none') &&
      !scanInProgress
    ) {
      closeBookImportModal();
    }
  });
}

[bookScanFromInput, bookScanToInput, bookDiagPageInput].forEach((input) => {
  if (input) {
    input.addEventListener('input', updateImportPageReadouts);
  }
});

if (bookDiagBtn && window.api && window.api.previewBookPage) {
  bookDiagBtn.addEventListener('click', async () => {
    const printed = parseValidBookPage(bookDiagPageInput?.value);
    if (printed === null) {
      await customAlert('Informe uma página válida do livro (1 a 99999) para inspecionar.');
      return;
    }
    const pdfPage = computePdfPageLocal(printed, bookInfo.offset);
    bookDiagBtn.disabled = true;
    try {
      const res = await window.api.previewBookPage(pdfPage);
      if (!res || res.ok === false) {
        await customAlert((res && res.error) || 'Não foi possível ler esta página do PDF.');
        return;
      }

      showOffsetMismatchWarning(Boolean(res.detectedPrintedMatchesPdf));

      if (bookDiagMeta) {
        const statusTxt = res.temTexto
          ? `${res.colunas} coluna(s) detectada(s) · ${res.hifensUnidos} hífen(s) unido(s)`
          : 'Página sem texto extraível (sem OCR)';
        bookDiagMeta.textContent = `${formatDualPageLabel(printed, pdfPage)} de ${res.numPages} — ${statusTxt}`;
      }
      if (bookDiagCleanText) {
        bookDiagCleanText.textContent = res.temTexto
          ? res.textoLimpo
          : '(Sem texto extraível nesta página — páginas apenas de imagem são puladas automaticamente.)';
      }
      if (bookDiagDiscardedList) {
        bookDiagDiscardedList.innerHTML = '';
        const items = Array.isArray(res.descartados) ? res.descartados : [];
        if (items.length === 0) {
          const li = document.createElement('li');
          li.textContent = 'Nenhum item descartado nesta página.';
          bookDiagDiscardedList.appendChild(li);
        } else {
          items.forEach((d) => {
            const li = document.createElement('li');
            const badge = document.createElement('span');
            badge.className = 'book-discard-reason';
            badge.textContent = DISCARD_REASON_LABELS[d.reason] || d.reason || 'descartado';
            const txt = document.createElement('span');
            txt.textContent = `${d.text} (x:${d.x}, y:${d.y})`;
            li.appendChild(badge);
            li.appendChild(txt);
            bookDiagDiscardedList.appendChild(li);
          });
        }
      }
      if (bookDiagResult) bookDiagResult.style.display = '';
    } catch (err) {
      console.warn('Falha no diagnóstico da página:', err);
      await customAlert('Não foi possível extrair o texto desta página.');
    } finally {
      bookDiagBtn.disabled = false;
    }
  });
}

if (bookScanStartBtn && window.api && window.api.scanBookSpells) {
  bookScanStartBtn.addEventListener('click', async () => {
    const printedFrom = parseValidBookPage(bookScanFromInput?.value);
    const printedTo = parseValidBookPage(bookScanToInput?.value);
    if (printedFrom === null || printedTo === null) {
      await customAlert('Informe páginas inicial e final válidas (1 a 99999).');
      return;
    }
    if (printedFrom > printedTo) {
      await customAlert('A página inicial deve ser menor ou igual à página final.');
      return;
    }

    const pdfFrom = computePdfPageLocal(printedFrom, bookInfo.offset);
    const pdfTo = computePdfPageLocal(printedTo, bookInfo.offset);
    if (pdfTo - pdfFrom + 1 > 400) {
      await customAlert('Limite máximo de 400 páginas por varredura.');
      return;
    }

    if (bookScanProgressBar) {
      bookScanProgressBar.value = 0;
      bookScanProgressBar.max = pdfTo - pdfFrom + 1;
    }
    if (bookScanProgressText) {
      bookScanProgressText.textContent = `Lendo ${formatDualPageLabel(printedFrom, pdfFrom)}…`;
    }
    setImportScanningUi(true);

    if (unsubscribeScanProgress) unsubscribeScanProgress();
    if (window.api.onBookScanProgress) {
      unsubscribeScanProgress = window.api.onBookScanProgress((prog) => {
        if (!prog) return;
        if (bookScanProgressBar) {
          bookScanProgressBar.max = prog.total || 1;
          bookScanProgressBar.value = prog.current || 0;
        }
        if (bookScanProgressText) {
          if (prog.phase === 'parsing') {
            bookScanProgressText.textContent = 'Analisando blocos de magia…';
          } else {
            const pr = computePrintedPageFromPdf(prog.pdfPage, bookInfo.offset);
            bookScanProgressText.textContent = `Lendo ${prog.current} de ${prog.total} (${formatDualPageLabel(pr, prog.pdfPage)})`;
          }
        }
      });
    }

    try {
      const res = await window.api.scanBookSpells({ fromPage: pdfFrom, toPage: pdfTo });
      if (res && res.canceled) {
        showBookToast('Varredura cancelada.');
        return;
      }
      if (!res || res.ok === false) {
        await customAlert((res && res.error) || 'Não foi possível varrer o intervalo selecionado.');
        return;
      }
      showOffsetMismatchWarning(Boolean(res.detectedPrintedMatchesPdf));
      renderPreviewList(res);
    } catch (err) {
      console.warn('Falha na varredura de magias:', err);
      await customAlert('Falha ao analisar as páginas selecionadas.');
    } finally {
      if (unsubscribeScanProgress) {
        unsubscribeScanProgress();
        unsubscribeScanProgress = null;
      }
      setImportScanningUi(false);
      updateImportConfirmState();
    }
  });
}

if (bookScanCancelBtn && window.api && window.api.cancelBookScan) {
  bookScanCancelBtn.addEventListener('click', () => {
    window.api.cancelBookScan().catch(() => {});
  });
}

if (bookPreviewSelectAllBtn) {
  bookPreviewSelectAllBtn.addEventListener('click', () => {
    currentPreviewItems.forEach((it) => { it.checked = true; });
    bookPreviewList?.querySelectorAll('.book-preview-card-top input[type="checkbox"]').forEach((cb) => {
      cb.checked = true;
    });
    updateImportConfirmState();
  });
}

if (bookPreviewClearAllBtn) {
  bookPreviewClearAllBtn.addEventListener('click', () => {
    currentPreviewItems.forEach((it) => { it.checked = false; });
    bookPreviewList?.querySelectorAll('.book-preview-card-top input[type="checkbox"]').forEach((cb) => {
      cb.checked = false;
    });
    updateImportConfirmState();
  });
}

if (bookImportConfirmBtn) {
  bookImportConfirmBtn.addEventListener('click', async () => {
    const selected = currentPreviewItems.filter(it => it.checked);
    if (selected.length === 0) return;

    let importedCount = 0;
    let replacedCount = 0;
    let skippedCount = 0;
    let rememberedChoice = null;

    for (const item of selected) {
      const entry = buildEntryFromSpell(item.spell, item.editedName);
      const printedPage = computePrintedPageFromPdf(item.spell.page, bookInfo.offset);
      const block = ensureRefBlock(entry.group);
      if (!block) continue;

      const existingMatch = Array.from(block.querySelectorAll(':scope > .entry')).find(
        el => getEntryTitleText(el).toLowerCase() === entry.title.toLowerCase()
      );

      if (existingMatch) {
        let choice = rememberedChoice;
        if (!choice) {
          const res = await askDuplicateChoice(entry.title, entry.group);
          choice = res.choice;
          if (res.applyAll) rememberedChoice = choice;
        }
        if (choice === 'skip') {
          skippedCount += 1;
          continue;
        }
        if (choice === 'replace') {
          removeExistingEntryForReplace(existingMatch);
          replacedCount += 1;
        }
      }

      refPages[entry.id] = printedPage;
      addCustomRefEntry(entry);
      importedCount += 1;
    }

    syncRefOrderFromDom();
    syncRefGroupOrderFromDom();
    populateRefGroupSelect();
    applyRefPages();
    scheduleSave();

    closeBookImportModal();
    showBookToast(
      `Importação concluída: ${importedCount} importada(s) (${replacedCount} substituída(s), ${skippedCount} pulada(s)).`
    );
  });
}

// Exposto para persistence.js restaurar a visibilidade do campo "Nova categoria"
// depois de aplicar os valores salvos de refGroupSelect.
export function syncNewGroupFieldVisibility() {
  if (refGroupSelect && refNewGroupField) {
    refNewGroupField.style.display = (refGroupSelect.value === '__new__') ? '' : 'none';
  }
}
