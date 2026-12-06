import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bookExtract from '../book-extract.cjs';

const { openPdfDocument } = bookExtract;

function buildMinimalPdfBuffer(text = 'Texto de Teste') {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream\nendobj\n`,
  ];

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let byteOffset = Buffer.byteLength(chunks[0], 'latin1');

  for (const obj of objects) {
    offsets.push(byteOffset);
    chunks.push(obj);
    byteOffset += Buffer.byteLength(obj, 'latin1');
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xref, trailer);

  return Buffer.from(chunks.join(''), 'latin1');
}

test('openPdfDocument - lê página sintética, valida limites e destroy() é idempotente', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tuffon-pdf-extract-'));
  const pdfPath = path.join(tmpDir, 'synthetic-test.pdf');
  fs.writeFileSync(pdfPath, buildMinimalPdfBuffer('Texto de Teste'));

  let doc = null;
  try {
    doc = await openPdfDocument(pdfPath);
    assert.equal(doc.numPages, 1);

    const pageData = await doc.getPageItems(1);
    assert.equal(pageData.pageNumber, 1);
    assert.equal(pageData.width, 600);
    assert.equal(pageData.height, 800);

    const fullStr = pageData.items.map(it => it.str).join('');
    assert.ok(fullStr.includes('Texto de Teste'), `Texto esperado não encontrado em: "${fullStr}"`);

    await assert.rejects(() => doc.getPageItems(0), RangeError);
    await assert.rejects(() => doc.getPageItems(2), RangeError);

    await doc.destroy();
    await doc.destroy();
  } finally {
    if (doc) {
      await doc.destroy();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('openPdfDocument - PDF corrompido rejeita e limpa loadingTask sem erro pendente', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tuffon-pdf-corrupt-'));
  const pdfPath = path.join(tmpDir, 'corrupt.pdf');
  fs.writeFileSync(pdfPath, Buffer.from('not-a-valid-pdf-stream'));

  try {
    await assert.rejects(() => openPdfDocument(pdfPath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
