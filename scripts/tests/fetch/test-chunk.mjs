import assert from 'node:assert/strict';
import test from 'node:test';

import { chunkArray, mergeCaches, resolveChunkSize } from '../../lib/chunk.js';

test('divide uma lista em lotes exatos', () => {
  assert.deepEqual(chunkArray(['a', 'b', 'c', 'd'], 2), [
    ['a', 'b'],
    ['c', 'd'],
  ]);
});

test('último lote fica com o resto', () => {
  assert.deepEqual(chunkArray(['a', 'b', 'c', 'd', 'e'], 2), [
    ['a', 'b'],
    ['c', 'd'],
    ['e'],
  ]);
});

test('lote maior que a lista devolve um único lote', () => {
  assert.deepEqual(chunkArray(['a', 'b'], 10), [['a', 'b']]);
});

test('lista vazia ou nula devolve nenhum lote', () => {
  assert.deepEqual(chunkArray([], 5), []);
  assert.deepEqual(chunkArray(null, 5), []);
  assert.deepEqual(chunkArray(undefined, 5), []);
});

test('tamanho inválido lança erro', () => {
  for (const size of [0, -1, 1.5, Number.NaN, '10']) {
    assert.throws(() => chunkArray(['a'], size), /inteiro maior que zero/);
  }
});

test('resolveChunkSize usa o padrão quando o valor é inválido', () => {
  assert.equal(resolveChunkSize(5), 5);
  assert.equal(resolveChunkSize('5'), 5);
  assert.equal(resolveChunkSize(0), 25);
  assert.equal(resolveChunkSize('abc'), 25);
  assert.equal(resolveChunkSize(null, 3), 3);
});

test('mergeCaches mantém a base e sobrescreve com os lotes', () => {
  const base = { a: { method: 'heuristic' }, b: { method: 'skipped' } };
  const merged = mergeCaches(base, [
    { b: { method: 'gemini' } },
    { c: { method: 'heuristic' } },
    null,
  ]);

  assert.deepEqual(merged, {
    a: { method: 'heuristic' },
    b: { method: 'gemini' },
    c: { method: 'heuristic' },
  });
  // Não muta a base.
  assert.deepEqual(base.b, { method: 'skipped' });
});

test('mergeCaches ignora entradas inválidas', () => {
  assert.deepEqual(mergeCaches({ a: 1 }, [null, undefined, 'x', [1, 2]]), { a: 1 });
  assert.deepEqual(mergeCaches(undefined, undefined), {});
});
