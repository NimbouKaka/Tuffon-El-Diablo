import test from 'node:test';
import assert from 'node:assert/strict';
import bookLayout from '../book-layout.cjs';

const {
  normalizeDisplayText,
  normalizeForSearch,
  isRotatedTransform,
  extractPageLayout,
  findRepeatedEdgeTexts,
} = bookLayout;

const PAGE = { width: 600, height: 800 };

function makeItem(str, x, y, { w, h, fontSize = 10, fontName = 'SansRegular', transform } = {}) {
  const width = w ?? Math.max(4, str.length * fontSize * 0.5);
  const height = h ?? fontSize;
  return {
    str,
    x,
    y,
    w: width,
    h: height,
    fontSize,
    fontName,
    transform: transform || [fontSize, 0, 0, fontSize, x, y],
  };
}

test('duas colunas com calha: lê coluna esquerda de cima para baixo e depois direita', () => {
  const items = [
    makeItem('Esquerda linha 1.', 50, 700, { w: 200 }),
    makeItem('Direita linha 1.', 330, 700, { w: 200 }),
    makeItem('Esquerda linha 2.', 50, 686, { w: 200 }),
    makeItem('Direita linha 2.', 330, 686, { w: 200 }),
    makeItem('Esquerda linha 3.', 50, 672, { w: 200 }),
    makeItem('Direita linha 3.', 330, 672, { w: 200 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hasText, true);
  assert.equal(res.columns, 2);
  assert.ok(res.gutterX > 250 && res.gutterX < 330);
  assert.deepEqual(
    res.lines.map(l => l.text),
    [
      'Esquerda linha 1.',
      'Esquerda linha 2.',
      'Esquerda linha 3.',
      'Direita linha 1.',
      'Direita linha 2.',
      'Direita linha 3.',
    ]
  );
});

test('página de coluna única não é quebrada em duas', () => {
  const items = [
    makeItem('Primeira linha de texto contínuo ocupando toda a largura útil.', 50, 700, { w: 480 }),
    makeItem('Segunda linha de texto contínuo ocupando toda a largura útil.', 50, 686, { w: 480 }),
    makeItem('Terceira linha de texto contínuo ocupando toda a largura útil.', 50, 672, { w: 480 }),
    makeItem('Quarta linha de texto contínuo ocupando toda a largura útil.', 50, 658, { w: 480 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.columns, 1);
  assert.equal(res.gutterX, null);
  assert.equal(res.lineCount, 4);
});

test('página com tabela de múltiplas colunas não é quebrada em duas colunas de prosa', () => {
  const items = [];
  for (let row = 0; row < 5; row++) {
    const y = 700 - row * 18;
    items.push(makeItem(`Nível ${row + 1}`, 50, y, { w: 60 }));
    items.push(makeItem(`+${Math.floor(row / 4) + 2}`, 160, y, { w: 30 }));
    items.push(makeItem(`Traço Fictício ${row + 1}`, 250, y, { w: 140 }));
    items.push(makeItem(`${row + 2} espaços`, 450, y, { w: 80 }));
  }

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.columns, 1);
  assert.ok(res.lines[0].text.startsWith('Nível 1'));
});

test('título de largura total acima das colunas é ordenado antes das colunas', () => {
  const items = [
    makeItem('CAPÍTULO FICTÍCIO DAS ARTES ARCANAS', 80, 730, { w: 440, fontSize: 18 }),
    makeItem('Coluna A topo.', 50, 680, { w: 190 }),
    makeItem('Coluna B topo.', 340, 680, { w: 190 }),
    makeItem('Coluna A base.', 50, 666, { w: 190 }),
    makeItem('Coluna B base.', 340, 666, { w: 190 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.columns, 2);
  assert.equal(res.lines[0].text, 'CAPÍTULO FICTÍCIO DAS ARTES ARCANAS');
  assert.equal(res.lines[0].isFullWidth, true);
  assert.deepEqual(
    res.lines.slice(1).map(l => l.text),
    ['Coluna A topo.', 'Coluna A base.', 'Coluna B topo.', 'Coluna B base.']
  );
});

test('bloco de largura total no meio da página separa bandas superior e inferior sem misturar colunas', () => {
  const items = [
    makeItem('Topo Esq 1.', 50, 700, { w: 180 }),
    makeItem('Topo Dir 1.', 340, 700, { w: 180 }),
    makeItem('Topo Esq 2.', 50, 686, { w: 180 }),
    makeItem('Topo Dir 2.', 340, 686, { w: 180 }),
    makeItem('QUADRO DE REGRA LARGO NO MEIO DA PÁGINA', 70, 500, { w: 460, fontSize: 13 }),
    makeItem('Base Esq 1.', 50, 440, { w: 180 }),
    makeItem('Base Dir 1.', 340, 440, { w: 180 }),
    makeItem('Base Esq 2.', 50, 426, { w: 180 }),
    makeItem('Base Dir 2.', 340, 426, { w: 180 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.columns, 2);
  assert.deepEqual(
    res.lines.map(l => l.text),
    [
      'Topo Esq 1.',
      'Topo Esq 2.',
      'Topo Dir 1.',
      'Topo Dir 2.',
      'QUADRO DE REGRA LARGO NO MEIO DA PÁGINA',
      'Base Esq 1.',
      'Base Esq 2.',
      'Base Dir 1.',
      'Base Dir 2.',
    ]
  );
});

test('linha terminada em hífen com continuação minúscula une a palavra e conta hifensUnidos', () => {
  const items = [
    makeItem('Esta energia druídi-', 50, 700, { w: 180 }),
    makeItem('ca e multimor-', 50, 686, { w: 160 }),
    makeItem('fa envolve o campo.', 50, 672, { w: 180 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hyphensJoined, 2);
  assert.equal(res.paragraphs[0].text, 'Esta energia druídica e multimorfa envolve o campo.');
});

test('linha terminada em hífen suave (U+00AD) com continuação minúscula também une', () => {
  const items = [
    makeItem('Um feitiço arcano\u00AD', 50, 700, { w: 180 }),
    makeItem('místico aparece.', 50, 686, { w: 160 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hyphensJoined, 1);
  assert.equal(res.paragraphs[0].text, 'Um feitiço arcanomístico aparece.');
});

test('hífen seguido de maiúscula, número ou símbolo NÃO remove o hífen', () => {
  const items = [
    makeItem('O guerreiro meio-', 50, 700, { w: 180 }),
    makeItem('Elfo avançou no nível-', 50, 686, { w: 180 }),
    makeItem('3 com força total.', 50, 672, { w: 180 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hyphensJoined, 0);
  assert.equal(res.paragraphs[0].text, 'O guerreiro meio-Elfo avançou no nível-3 com força total.');
});

test('exceções de prefixos compostos mantêm o hífen mesmo antes de minúscula', () => {
  const items = [
    makeItem('Cumpre o pré-', 50, 700, { w: 160 }),
    makeItem('requisito do ritual.', 50, 686, { w: 180 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hyphensJoined, 0);
  assert.equal(res.paragraphs[0].text, 'Cumpre o pré-requisito do ritual.');
});

test('cabeçalho/rodapé com número à esquerda (página par) é descartado e detecta página impressa', () => {
  const items = [
    makeItem('92 | CAPÍTULO 3 | ORDENS FICTÍCIAS', 50, 765, { w: 260, fontSize: 9 }),
    makeItem('Texto real da página par.', 50, 680, { w: 220 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.detectedPrintedPage, 92);
  assert.equal(res.discarded.length, 1);
  assert.equal(res.cleanText, 'Texto real da página par.');
});

test('cabeçalho/rodapé com número à direita (página ímpar) é descartado e detecta página impressa', () => {
  const items = [
    makeItem('CAPÍTULO 3 | ORDENS FICTÍCIAS | 93', 310, 765, { w: 240, fontSize: 9 }),
    makeItem('Texto real da página ímpar.', 50, 680, { w: 220 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.detectedPrintedPage, 93);
  assert.equal(res.discarded.length, 1);
  assert.equal(res.cleanText, 'Texto real da página ímpar.');
});

test('número de página sozinho na faixa inferior é descartado', () => {
  const items = [
    makeItem('Conteúdo válido do corpo.', 50, 650, { w: 220 }),
    makeItem('241', 290, 35, { w: 20, fontSize: 9 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.detectedPrintedPage, 241);
  assert.equal(res.discarded.length, 1);
  assert.equal(res.discarded[0].reason, 'margem_inferior');
  assert.equal(res.cleanText, 'Conteúdo válido do corpo.');
});

test('cabeçalho repetido entre páginas dentro da faixa de 12% é descartado por repetição', () => {
  const page1 = [
    makeItem('COMPÊNDIO DE TESTE SINTÉTICO', 50, 725, { w: 220, fontSize: 9 }),
    makeItem('Corpo da página 1.', 50, 650, { w: 180 }),
  ];
  const page2 = [
    makeItem('COMPÊNDIO DE TESTE SINTÉTICO', 50, 725, { w: 220, fontSize: 9 }),
    makeItem('Corpo da página 2.', 50, 650, { w: 180 }),
  ];

  const repeated = findRepeatedEdgeTexts([page1, page2], [PAGE, PAGE], 2);
  const res = extractPageLayout(page1, PAGE, { repeatedEdgeTexts: repeated });
  assert.equal(res.cleanText, 'Corpo da página 1.');
  assert.equal(res.discarded.length, 1);
  assert.equal(res.discarded[0].reason, 'repetido_entre_paginas');
});

test('texto vertical/rotacionado na margem lateral é descartado', () => {
  const items = [
    makeItem('ARQUIVO DO MESTRE 2024', 20, 400, {
      w: 12,
      h: 150,
      fontSize: 9,
      transform: [0, 9, -9, 0, 20, 400],
    }),
    makeItem('Texto horizontal normal.', 60, 680, { w: 200 }),
  ];

  assert.equal(isRotatedTransform(items[0].transform), true);
  assert.equal(isRotatedTransform(items[1].transform), false);

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.cleanText, 'Texto horizontal normal.');
  assert.equal(res.discarded.length, 1);
  assert.equal(res.discarded[0].reason, 'texto_rotacionado');
});

test('marca d agua diagonal é descartada por transformação rotacionada', () => {
  const items = [
    makeItem('CÓPIA PESSOAL', 200, 400, {
      w: 200,
      fontSize: 40,
      transform: [28, 28, -28, 28, 200, 400],
    }),
    makeItem('Parágrafo legítimo.', 60, 680, { w: 180 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.cleanText, 'Parágrafo legítimo.');
  assert.equal(res.discarded[0].reason, 'texto_rotacionado');
});

test('versalete dividido em itens de tamanhos diferentes e espaços falsos é unido corretamente', () => {
  const items = [
    makeItem('C', 50, 700, { w: 9, fontSize: 14 }),
    makeItem(' ', 59.2, 700, { w: 0.8, fontSize: 10 }),
    makeItem('HAMA', 60, 700, { w: 32, fontSize: 10 }),
    makeItem('A ', 96, 700, { w: 9, fontSize: 14 }),
    makeItem('RCANA', 105.5, 700, { w: 38, fontSize: 10 }),
    makeItem('Corpo normal para compor moda da página inteira.', 50, 670, { w: 240, fontSize: 10 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.lines[0].text, 'CHAMA ARCANA');
  assert.equal(res.lines[0].isHeading, true);
});

test('detecção de títulos pela moda do corpo, tamanho maior, caixa alta e negrito genérico', () => {
  const items = [
    makeItem('Título Maior', 50, 720, { w: 120, fontSize: 15 }),
    makeItem('SUBTÍTULO EM CAIXA ALTA', 50, 695, { w: 180, fontSize: 10 }),
    makeItem('Rótulo Negrito', 50, 675, { w: 100, fontSize: 10, fontName: 'Generic-Bold' }),
    makeItem('Texto do corpo padrão repetido para definir a moda da página com folga.', 50, 650, { w: 400, fontSize: 10 }),
    makeItem('Mais texto do corpo padrão continuando a descrição detalhada.', 50, 636, { w: 400, fontSize: 10 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.bodyFontSize, 10);
  assert.equal(res.lines[0].isHeading, true);
  assert.equal(res.lines[1].isHeading, true);
  assert.equal(res.lines[2].isHeading, true);
  assert.equal(res.lines[3].isHeading, false);
});

test('parágrafos com recuo na primeira linha são separados e linhas sem recuo são unidas com espaço', () => {
  const items = [
    makeItem('Primeira linha do primeiro parágrafo', 62, 700, { w: 200 }),
    makeItem('que continua sem recuo na margem.', 50, 686, { w: 210 }),
    makeItem('Primeiro trecho do segundo parágrafo', 62, 672, { w: 200 }),
    makeItem('e sua segunda linha alinhada.', 50, 658, { w: 200 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.paragraphs.length, 2);
  assert.equal(res.paragraphs[0].text, 'Primeira linha do primeiro parágrafo que continua sem recuo na margem.');
  assert.equal(res.paragraphs[1].text, 'Primeiro trecho do segundo parágrafo e sua segunda linha alinhada.');
});

test('espaçamento vertical maior separa parágrafos mesmo sem recuo', () => {
  const items = [
    makeItem('Bloco superior linha 1.', 50, 700, { w: 200 }),
    makeItem('Bloco superior linha 2.', 50, 686, { w: 200 }),
    makeItem('Bloco inferior após salto vertical.', 50, 656, { w: 220 }),
  ];

  const res = extractPageLayout(items, PAGE);
  assert.equal(res.paragraphs.length, 2);
});

test('normalização: NFC, ligaduras, espaços não separáveis e preservação de aspas e travessões', () => {
  const decomposed = 'Magia\u00A0de\u00A0A\uFB03nidade\u00A0e\u00A0\uFB01xac\u0327a\u0303o — “Ficção” e \uFB02uxo \uFB00inal';
  const display = normalizeDisplayText(decomposed);
  assert.equal(display, 'Magia de Affinidade e fixação — “Ficção” e fluxo ffinal');

  const searchable = normalizeForSearch(decomposed);
  assert.equal(searchable, 'Magia de Affinidade e fixação — "Ficção" e fluxo ffinal');

  const res = extractPageLayout([makeItem(decomposed, 50, 680, { w: 400 })], PAGE);
  assert.equal(res.cleanText, 'Magia de Affinidade e fixação — “Ficção” e fluxo ffinal');
});

test('página sem texto retorna hasText: false e metadados vazios', () => {
  const res = extractPageLayout([], PAGE);
  assert.equal(res.hasText, false);
  assert.equal(res.columns, 0);
  assert.equal(res.cleanText, '');
  assert.equal(res.lineCount, 0);
});

test('página apenas com rodapé descartado retorna hasText: false', () => {
  const items = [makeItem('99', 290, 20, { w: 14, fontSize: 9 })];
  const res = extractPageLayout(items, PAGE);
  assert.equal(res.hasText, false);
  assert.equal(res.discarded.length, 1);
  assert.equal(res.detectedPrintedPage, 99);
});

test('entradas nulas ou indefinidas em extractPageLayout não lançam erro', () => {
  const resNull = extractPageLayout(null, null);
  assert.equal(resNull.hasText, false);
  assert.deepEqual(resNull.discarded, []);

  const resUndef = extractPageLayout(undefined);
  assert.equal(resUndef.hasText, false);
});
