// ============================================================
// domains.js — Navegação por domínios (barra lateral esquerda +
// grade do Principal) e espelhamento somente-leitura do resumo
// do personagem no domínio Principal.
// ============================================================

export const DOMAINS = [
  { id: 'identidade', label: 'Identidade', icon: '🪪' },
  { id: 'classes', label: 'Classes & Multiclasse', icon: '🛡️' },
  { id: 'atributos', label: 'Atributos', icon: '📊' },
  { id: 'combate', label: 'Combate', icon: '⚔️' },
  { id: 'resistencias', label: 'Testes de Resistência', icon: '🎲' },
  { id: 'pericias', label: 'Perícias', icon: '🎯' },
  { id: 'conjuracao', label: 'Conjuração', icon: '✨' },
  { id: 'armas', label: 'Armas & Truques', icon: '🗡️' },
  { id: 'recursos', label: 'Recursos & Descansos', icon: '🔋' },
  { id: 'inventario', label: 'Inventário', icon: '🎒' },
  { id: 'defesas', label: 'Defesas', icon: '🔰' },
  { id: 'sobrevivencia', label: 'Sobrevivência', icon: '🧭' },
  { id: 'proficiencias', label: 'Proficiências & Notas', icon: '📝' },
  { id: 'compendio', label: 'Compêndio', icon: '📚' },
];

const hasDom = typeof document !== 'undefined';
const railNav = hasDom ? document.getElementById('railNav') : null;
const homeDomainGrid = hasDom ? document.getElementById('homeDomainGrid') : null;

function buildNavigation() {
  if (railNav) {
    railNav.innerHTML = '';
    DOMAINS.forEach(domain => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-btn';
      btn.dataset.domainTarget = domain.id;
      btn.setAttribute('aria-label', domain.label);
      btn.title = domain.label;

      const iconSpan = document.createElement('span');
      iconSpan.className = 'rail-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = domain.icon;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'rail-label';
      labelSpan.textContent = domain.label;

      btn.appendChild(iconSpan);
      btn.appendChild(labelSpan);
      railNav.appendChild(btn);
    });
  }

  if (homeDomainGrid) {
    homeDomainGrid.innerHTML = '';
    DOMAINS.forEach(domain => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'home-domain-btn';
      btn.dataset.domainTarget = domain.id;

      const iconSpan = document.createElement('span');
      iconSpan.className = 'home-domain-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = domain.icon;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'home-domain-label';
      labelSpan.textContent = domain.label;

      btn.appendChild(iconSpan);
      btn.appendChild(labelSpan);
      homeDomainGrid.appendChild(btn);
    });
  }
}

export function syncSummaryMirrors() {
  const hpCurEl = document.getElementById('hpCurrent');
  const hpMaxEl = document.getElementById('hpMax');
  const acEl = document.getElementById('ac');
  const initEl = document.getElementById('init');
  const speedEl = document.getElementById('speedEffective');
  const profEl = document.getElementById('prof');

  const hpCur = parseInt(hpCurEl && hpCurEl.value, 10);
  const hpMax = parseInt(hpMaxEl && hpMaxEl.value, 10);

  const hpMirror = document.querySelector('[data-summary-field="hp"]');
  const hpBox = hpMirror ? hpMirror.closest('.summary-stat') : null;
  if (hpMirror) {
    const curText = Number.isNaN(hpCur) ? '0' : String(hpCur);
    const maxText = Number.isNaN(hpMax) ? '0' : String(hpMax);
    hpMirror.textContent = `${curText} / ${maxText}`;
  }
  if (hpBox && !Number.isNaN(hpCur) && !Number.isNaN(hpMax)) {
    hpBox.classList.toggle('is-danger', hpCur <= 0);
    hpBox.classList.toggle('is-warn', hpCur > 0 && hpCur <= Math.floor(hpMax / 2));
  }

  const acMirror = document.querySelector('[data-summary-field="ac"]');
  if (acMirror && acEl) acMirror.textContent = acEl.value || '10';

  const initMirror = document.querySelector('[data-summary-field="init"]');
  if (initMirror && initEl) {
    const val = parseInt(initEl.value, 10) || 0;
    initMirror.textContent = val >= 0 ? `+${val}` : String(val);
  }

  const speedMirror = document.querySelector('[data-summary-field="speedEffective"]');
  if (speedMirror && speedEl) speedMirror.textContent = `${speedEl.value || '0'} m`;

  const profMirror = document.querySelector('[data-summary-field="prof"]');
  if (profMirror && profEl) {
    const val = parseInt(profEl.value, 10) || 2;
    profMirror.textContent = `+${val}`;
  }
}

export function showDomain(id, { focusTitle = true } = {}) {
  const sections = Array.from(document.querySelectorAll('.domain[data-domain]'));
  if (sections.length === 0) return;

  let target = sections.find(s => s.dataset.domain === id);
  if (!target) {
    target = sections.find(s => s.dataset.domain === 'home') || sections[0];
  }
  const activeId = target.dataset.domain;

  sections.forEach(sec => {
    const isTarget = sec === target;
    sec.hidden = !isTarget;
    sec.classList.remove('is-active');
  });

  requestAnimationFrame(() => {
    target.classList.add('is-active');
  });

  document.querySelectorAll('.rail [data-domain-target]').forEach(btn => {
    if (btn.dataset.domainTarget === activeId) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  if (activeId === 'home') {
    syncSummaryMirrors();
  }

  window.scrollTo({ top: 0, behavior: 'auto' });

  if (focusTitle) {
    const titleEl = target.querySelector('.domain-title');
    if (titleEl) titleEl.focus({ preventScroll: true });
  }
}

if (hasDom) {
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-domain-target]');
    if (!trigger) return;
    const targetId = trigger.dataset.domainTarget;
    if (targetId) showDomain(targetId);
  });

  const scheduleSummarySync = () => {
    requestAnimationFrame(syncSummaryMirrors);
  };
  document.addEventListener('input', scheduleSummarySync);
  document.addEventListener('change', scheduleSummarySync);

  buildNavigation();
  showDomain('home', { focusTitle: false });
}
