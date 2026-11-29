import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOMAINS } from '../domains.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const snapshotIds = JSON.parse(
  fs.readFileSync(new URL('./dom-ids-snapshot.json', import.meta.url), 'utf8')
);

test('index.html preserva todos os IDs do snapshot sem duplicatas', () => {
  const currentIds = [...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]);

  // Verifica ausência de duplicatas
  const seen = new Set();
  const duplicates = [];
  for (const id of currentIds) {
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }
  assert.deepEqual(duplicates, [], `IDs duplicados encontrados: ${duplicates.join(', ')}`);

  // Verifica que nenhum ID do snapshot foi perdido
  const missing = snapshotIds.filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `IDs perdidos em relação ao snapshot: ${missing.join(', ')}`);
});

test('todo data-domain-target no HTML tem uma section data-domain correspondente', () => {
  const sections = [...html.matchAll(/<section\b[^>]*\bdata-domain="([^"]+)"/g)].map(m => m[1]);
  const sectionSet = new Set(sections);

  const targets = [...html.matchAll(/\bdata-domain-target="([^"]+)"/g)].map(m => m[1]);
  assert.ok(targets.length > 0, 'Deve existir ao menos um data-domain-target no HTML');

  for (const target of targets) {
    assert.ok(sectionSet.has(target), `data-domain-target="${target}" não possui <section data-domain="${target}">`);
  }
});

test('todo domínio da configuração (e home) existe exatamente uma vez no HTML', () => {
  const sections = [...html.matchAll(/<section\b[^>]*\bdata-domain="([^"]+)"/g)].map(m => m[1]);
  const counts = new Map();
  for (const s of sections) {
    counts.set(s, (counts.get(s) || 0) + 1);
  }

  assert.equal(counts.get('home'), 1, 'O domínio "home" deve existir exatamente uma vez');

  for (const domain of DOMAINS) {
    assert.equal(
      counts.get(domain.id),
      1,
      `O domínio "${domain.id}" da configuração deve existir exatamente uma vez no HTML`
    );
  }

  // Confirma também que não há <section data-domain> órfã fora de home + DOMAINS
  const expectedSet = new Set(['home', ...DOMAINS.map(d => d.id)]);
  for (const s of counts.keys()) {
    assert.ok(expectedSet.has(s), `Seção data-domain="${s}" não está na configuração DOMAINS`);
  }
});
