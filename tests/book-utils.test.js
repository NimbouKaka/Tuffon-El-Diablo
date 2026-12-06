import test from 'node:test';
import assert from 'node:assert/strict';
import bookUtils from '../book-utils.cjs';

const {
  sanitizePage,
  sanitizeOffset,
  computePdfPage,
  buildPdfUrl,
  isPdfPath,
} = bookUtils;

test('sanitizePage - aceita inteiros válidos entre 1 e 99999', () => {
  assert.equal(sanitizePage(1), 1);
  assert.equal(sanitizePage(42), 42);
  assert.equal(sanitizePage(99999), 99999);
});

test('sanitizePage - aceita strings numéricas inteiras válidas com espaços', () => {
  assert.equal(sanitizePage('1'), 1);
  assert.equal(sanitizePage(' 241 '), 241);
  assert.equal(sanitizePage('99999'), 99999);
});

test('sanitizePage - descarta 0, negativas, acima do limite e decimais', () => {
  assert.equal(sanitizePage(0), null);
  assert.equal(sanitizePage(-1), null);
  assert.equal(sanitizePage(-500), null);
  assert.equal(sanitizePage(100000), null);
  assert.equal(sanitizePage(12.5), null);
  assert.equal(sanitizePage('0'), null);
  assert.equal(sanitizePage('-3'), null);
  assert.equal(sanitizePage('12.5'), null);
});

test('sanitizePage - descarta texto, vazios, booleanos, null e não finitos', () => {
  assert.equal(sanitizePage('abc'), null);
  assert.equal(sanitizePage('12abc'), null);
  assert.equal(sanitizePage(''), null);
  assert.equal(sanitizePage('   '), null);
  assert.equal(sanitizePage(null), null);
  assert.equal(sanitizePage(undefined), null);
  assert.equal(sanitizePage(true), null);
  assert.equal(sanitizePage(NaN), null);
  assert.equal(sanitizePage(Infinity), null);
});

test('sanitizeOffset - aceita inteiros válidos entre -999 e 999', () => {
  assert.equal(sanitizeOffset(0), 0);
  assert.equal(sanitizeOffset(-0), 0);
  assert.equal(sanitizeOffset(4), 4);
  assert.equal(sanitizeOffset(-12), -12);
  assert.equal(sanitizeOffset(999), 999);
  assert.equal(sanitizeOffset(-999), -999);
});

test('sanitizeOffset - aceita strings inteiras válidas', () => {
  assert.equal(sanitizeOffset('4'), 4);
  assert.equal(sanitizeOffset(' +10 '), 10);
  assert.equal(sanitizeOffset('-15'), -15);
  assert.equal(sanitizeOffset('0'), 0);
});

test('sanitizeOffset - retorna 0 para valores inválidos ou fora do intervalo', () => {
  assert.equal(sanitizeOffset(1000), 0);
  assert.equal(sanitizeOffset(-1000), 0);
  assert.equal(sanitizeOffset(1.5), 0);
  assert.equal(sanitizeOffset('1.5'), 0);
  assert.equal(sanitizeOffset('texto'), 0);
  assert.equal(sanitizeOffset(''), 0);
  assert.equal(sanitizeOffset(null), 0);
  assert.equal(sanitizeOffset(undefined), 0);
  assert.equal(sanitizeOffset(true), 0);
  assert.equal(sanitizeOffset(NaN), 0);
});

test('computePdfPage - soma deslocamento positivo e zero', () => {
  assert.equal(computePdfPage(10, 4), 14);
  assert.equal(computePdfPage(1, 0), 1);
  assert.equal(computePdfPage('25', '3'), 28);
});

test('computePdfPage - aplica deslocamento negativo mantendo mínimo 1', () => {
  assert.equal(computePdfPage(20, -5), 15);
  assert.equal(computePdfPage(5, -5), 1);
  assert.equal(computePdfPage(3, -10), 1);
  assert.equal(computePdfPage(1, -999), 1);
});

test('computePdfPage - página impressa inválida cai para mínimo 1', () => {
  assert.equal(computePdfPage(0, 10), 1);
  assert.equal(computePdfPage(null, 5), 1);
  assert.equal(computePdfPage('abc', 4), 1);
});

test('buildPdfUrl - gera URL com #page=N sem nonce', () => {
  assert.equal(
    buildPdfUrl('file:///C:/Livros/PHB.pdf', 14),
    'file:///C:/Livros/PHB.pdf#page=14'
  );
});

test('buildPdfUrl - gera URL com parâmetro de cache ?t= antes do # quando há nonce', () => {
  assert.equal(
    buildPdfUrl('file:///C:/Livros/PHB.pdf', 14, 1700000000),
    'file:///C:/Livros/PHB.pdf?t=1700000000#page=14'
  );
});

test('buildPdfUrl - substitui fragmento antigo e preserva query existente', () => {
  assert.equal(
    buildPdfUrl('file:///livro.pdf#page=2', 99),
    'file:///livro.pdf#page=99'
  );
  assert.equal(
    buildPdfUrl('file:///livro.pdf?v=1', 7, 'abc'),
    'file:///livro.pdf?v=1&t=abc#page=7'
  );
});

test('buildPdfUrl - página inválida usa fallback #page=1', () => {
  assert.equal(buildPdfUrl('file:///livro.pdf', 0), 'file:///livro.pdf#page=1');
  assert.equal(buildPdfUrl('file:///livro.pdf', 'abc', 10), 'file:///livro.pdf?t=10#page=1');
});

test('isPdfPath - reconhece .pdf sem diferenciar maiúsculas e minúsculas', () => {
  assert.equal(isPdfPath('livro.pdf'), true);
  assert.equal(isPdfPath('LIVRO.PDF'), true);
  assert.equal(isPdfPath('C:\\Users\\Yago\\Livros\\Player Handbook.Pdf'), true);
  assert.equal(isPdfPath('/home/user/rpg/livro.pDf'), true);
});

test('isPdfPath - rejeita extensões erradas, dotfiles e entradas inválidas', () => {
  assert.equal(isPdfPath('livro.txt'), false);
  assert.equal(isPdfPath('livro.epub'), false);
  assert.equal(isPdfPath('livro.pdf.exe'), false);
  assert.equal(isPdfPath('.pdf'), false);
  assert.equal(isPdfPath('C:\\pasta\\.pdf'), false);
  assert.equal(isPdfPath(''), false);
  assert.equal(isPdfPath('   '), false);
  assert.equal(isPdfPath(null), false);
  assert.equal(isPdfPath(undefined), false);
  assert.equal(isPdfPath(123), false);
});
