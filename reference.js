// ============================================================
// reference.js — Aba de Compêndio de Classes e Magias: navegação
// por âncoras, busca, adição/remoção de entradas e seções,
// reordenação de seções e de entradas dentro de cada grupo.
// ============================================================

import { escapeHtml, customConfirm, customAlert } from './ui.js';
import { scheduleSave } from './persistence.js';
import { moveItem, applySavedOrder } from './ref-order.js';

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
const refMetaInput = document.getElementById('refMeta');
const refDescriptionInput = document.getElementById('refDescription');
const addRefEntryBtn = document.getElementById('addRefEntryBtn');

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
const defaultStaticOrderByBlock = {};

// ---------- Utilitários ----------
function normalizeSearchText(str) {
  return (str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isSearchActive() {
  return Boolean(refSearchInput && refSearchInput.value.trim());
}

export function slugify(text) {
  return (text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || `grupo-${Date.now()}`;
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
      const match = !query || normalizeSearchText(entry.textContent).includes(query);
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

  customRefEntries = customRefEntries.filter(
    e => e.group !== groupName && slugify(e.group) !== block.id
  );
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

function addEntryControls(entryEl, onConfirmedRemove) {
  const titleText = getEntryTitleText(entryEl);

  const actions = document.createElement('div');
  actions.className = 'entry-actions';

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
    onConfirmedRemove();
    entryEl.remove();
    syncRefOrderFromDom();
    updateRefMoveButtonsState();
    scheduleSave();
    filterReferenceEntries();
  });

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(removeBtn);
  entryEl.appendChild(actions);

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
    return `${block.id}::${title}${dupIdx > 0 ? `#${dupIdx}` : ''}`;
  }
  const siblingsEntries = Array.from(block.children).filter(c => c.classList.contains('entry'));
  const idx = siblingsEntries.indexOf(entryEl);
  return `${block.id}::idx${idx}`;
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
    const entry = {
      id: generateEntryId(),
      group,
      title,
      tag: refTagInput.value.trim(),
      meta: refMetaInput.value.trim(),
      description,
    };
    customRefEntries.push(entry);
    renderRefEntry(entry);
    syncRefOrderFromDom();
    syncRefGroupOrderFromDom();
    populateRefGroupSelect(group);
    refNewGroupField.style.display = 'none';
    refTitleInput.value = '';
    refTagInput.value = '';
    refMetaInput.value = '';
    refDescriptionInput.value = '';
    refNewGroupInput.value = '';
    refTitleInput.focus();
    scheduleSave();
  });
}

// Exposto para persistence.js restaurar a visibilidade do campo "Nova categoria"
// depois de aplicar os valores salvos de refGroupSelect.
export function syncNewGroupFieldVisibility() {
  if (refGroupSelect && refNewGroupField) {
    refNewGroupField.style.display = (refGroupSelect.value === '__new__') ? '' : 'none';
  }
}
