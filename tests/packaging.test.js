import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const buildFiles = new Set(pkg.build?.files || []);

function collectLocalJsImports(entryFile, visited = new Set()) {
  if (visited.has(entryFile)) return visited;
  visited.add(entryFile);

  const fullPath = path.join(rootDir, entryFile);
  assert.ok(fs.existsSync(fullPath), `Arquivo importado não existe no disco: ${entryFile}`);

  const code = fs.readFileSync(fullPath, 'utf8');
  const importRegex = /^\s*import\s+(?:[^'"]+\s+from\s+)?['"](\.[^'"]+\.js)['"]\s*;/gm;
  for (const match of code.matchAll(importRegex)) {
    const relTarget = match[1].replace(/^\.\//, '');
    collectLocalJsImports(relTarget, visited);
  }
  return visited;
}

test('todo módulo .js local importado a partir de app.js está listado em build.files', () => {
  const importedFiles = collectLocalJsImports('app.js');
  assert.ok(importedFiles.size >= 10, 'Deve encontrar toda a árvore de módulos do renderer');

  const missingInBuild = [...importedFiles].filter(f => !buildFiles.has(f));
  assert.deepEqual(
    missingInBuild,
    [],
    `Arquivos importados pelo renderer ausentes em package.json build.files: ${missingInBuild.join(', ')}`
  );
});

test('arquivos essenciais do Electron e UI estão em build.files e existem no disco', () => {
  const required = ['main.js', 'preload.js', 'index.html', 'style.css', 'icon.ico', 'package.json'];
  for (const file of required) {
    assert.ok(buildFiles.has(file), `Arquivo essencial ausente em build.files: ${file}`);
    assert.ok(fs.existsSync(path.join(rootDir, file)), `Arquivo essencial não existe no disco: ${file}`);
  }
});

test('módulos puros não possuem referências a document, window ou electron', () => {
  const pureModules = [
    'rules-engine.js',
    'migrations.js',
    'ref-order.js',
    'ref-utils.js',
    'state-utils.js',
    'book-utils.cjs',
    'book-layout.cjs',
    'spell-parser.cjs',
  ];
  for (const file of pureModules) {
    assert.ok(buildFiles.has(file), `Módulo puro ausente em build.files: ${file}`);
    const content = fs.readFileSync(path.join(rootDir, file), 'utf8');
    // Ignora linhas de comentário ao checar uso de document/window/electron
    const codeOnly = content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.equal(/\b(document|window)\b/.test(codeOnly), false, `${file} não deve referenciar document/window`);
    assert.equal(/require\(['"]electron['"]\)|from\s+['"]electron['"]/.test(codeOnly), false, `${file} não deve importar electron`);
  }
});

function resolveLocalRequire(specifier) {
  const rel = specifier.replace(/^\.\//, '');
  const candidates = path.extname(rel)
    ? [rel]
    : [rel, `${rel}.js`, `${rel}.cjs`, `${rel}.json`];
  return candidates.find(candidate => fs.existsSync(path.join(rootDir, candidate))) || null;
}

test('todos os require(./x) locais de main.js e preload.js existem no disco e estão em build.files', () => {
  for (const entryFile of ['main.js', 'preload.js']) {
    const code = fs.readFileSync(path.join(rootDir, entryFile), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const requireRegex = /\brequire\(\s*['"](\.[^'"]+)['"]\s*\)/g;
    for (const match of code.matchAll(requireRegex)) {
      const specifier = match[1];
      const resolved = resolveLocalRequire(specifier);
      assert.ok(resolved, `Arquivo requerido em ${entryFile} não existe no disco: ${specifier}`);
      assert.ok(buildFiles.has(resolved), `Arquivo requerido por ${entryFile} ausente em build.files: ${resolved}`);
    }
  }
});

test('todos os arquivos .js e .cjs da raiz existem e são válidos em build.files e sem PDFs', () => {
  const rootScripts = fs.readdirSync(rootDir).filter(f => f.endsWith('.js') || f.endsWith('.cjs'));
  for (const f of rootScripts) {
    assert.ok(buildFiles.has(f), `Script da raiz não está listado em build.files: ${f}`);
  }
  const hasPdfInBuild = [...buildFiles].some(f => f.toLowerCase().endsWith('.pdf'));
  assert.equal(hasPdfInBuild, false, 'Nenhum arquivo .pdf deve estar listado em build.files');
});

test('pdfjs-dist está nas dependências e configurado em asarUnpack para builds empacotados', () => {
  assert.ok(pkg.dependencies?.['pdfjs-dist'], 'pdfjs-dist deve estar listado em dependencies');
  const unpacked = pkg.build?.asarUnpack || [];
  assert.ok(
    unpacked.some(p => p.includes('pdfjs-dist')),
    'node_modules/pdfjs-dist/** deve estar listado em build.asarUnpack'
  );
  assert.ok(
    fs.existsSync(path.join(rootDir, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')),
    'Build legacy do pdfjs-dist deve existir em node_modules'
  );
});

// Limitação do parser simples: extrai apenas pares major.minor (ou major.0) após
// operadores opcionais (>=, ^, ~) em ramos separados por "||", ignorando patch,
// limites superiores ("<") e sufixos complexos de semver.
function extractMinMajorMinor(enginesNode) {
  assert.equal(typeof enginesNode, 'string', 'engines.node deve ser uma string');
  const branches = enginesNode.split('||').map(s => s.trim()).filter(Boolean);
  assert.ok(branches.length > 0, 'engines.node não pode estar vazio');
  const parsed = branches.map(branch => {
    const match = branch.match(/(?:>=|\^|~)?\s*(\d+)(?:\.(\d+))?/);
    assert.ok(match, `Não foi possível extrair versão mínima de "${branch}"`);
    return { major: Number(match[1]), minor: Number(match[2] || 0) };
  });
  parsed.sort((a, b) => (a.major - b.major) || (a.minor - b.minor));
  return parsed[0];
}

test('engines.node do projeto atende ao mínimo exigido por pdfjs-dist', () => {
  const pdfjsPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'node_modules/pdfjs-dist/package.json'), 'utf8')
  );
  const projectMin = extractMinMajorMinor(pkg.engines?.node);
  const pdfjsMin = extractMinMajorMinor(pdfjsPkg.engines?.node);
  const satisfies =
    projectMin.major > pdfjsMin.major ||
    (projectMin.major === pdfjsMin.major && projectMin.minor >= pdfjsMin.minor);

  assert.ok(
    satisfies,
    `engines.node (${pkg.engines?.node}) deve ser >= ao mínimo do pdfjs-dist (${pdfjsPkg.engines?.node})`
  );
});
