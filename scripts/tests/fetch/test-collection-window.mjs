import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_MAX_POSTS_PER_PROFILE,
  DEFAULT_POSTS_NEWER_THAN,
  isValidCollectionWindow,
  resolveCollectionWindow,
  resolveMaxPosts,
  resolveMaxPostsPerProfile,
} from '../../lib/collection-window.js';

test('janela padrão é 6h15 (375 minutos)', () => {
  assert.equal(DEFAULT_POSTS_NEWER_THAN, '375 minutes');
  assert.equal(resolveCollectionWindow(), '375 minutes');
});

test('--since tem prioridade sobre a variável de ambiente', () => {
  assert.equal(resolveCollectionWindow({ since: '7 hours', envValue: '1 day' }), '7 hours');
  assert.equal(resolveCollectionWindow({ since: ' 2 days ', envValue: '1 day' }), '2 days');
});

test('usa a variável de ambiente quando --since não é informado', () => {
  assert.equal(resolveCollectionWindow({ envValue: '6 hours' }), '6 hours');
});

test('aceita os formatos de janela do actor', () => {
  for (const value of [
    '2026-12-01',
    '2026-12-01T10:30:00.000Z',
    '375 minutes',
    '7 hours',
    '2 days',
    '1 week',
    '3 months',
    '1 year',
  ]) {
    assert.equal(isValidCollectionWindow(value), true, value);
  }
});

test('rejeita formatos que o actor não aceita', () => {
  for (const value of ['6 hours 15 minutes', '1.5 hours', 'amanhã', '7h', '']) {
    assert.equal(isValidCollectionWindow(value), false, value);
  }

  assert.throws(
    () => resolveCollectionWindow({ since: '6 hours 15 minutes' }),
    /Janela de coleta inválida/,
  );
});

test('teto global usa 3 por padrão e ignora valores inválidos', () => {
  assert.equal(DEFAULT_MAX_POSTS_PER_PROFILE, 3);
  assert.equal(resolveMaxPostsPerProfile(undefined), 3);
  assert.equal(resolveMaxPostsPerProfile('5'), 5);

  for (const value of ['0', '-1', 'abc', '2.5', null]) {
    assert.equal(resolveMaxPostsPerProfile(value), 3, String(value));
  }
});

test('limite efetivo é o menor entre maxPosts e o teto global', () => {
  assert.equal(resolveMaxPosts({ maxPosts: 5 }, { globalMax: 3 }), 3);
  assert.equal(resolveMaxPosts({ maxPosts: 2 }, { globalMax: 3 }), 2);
  assert.equal(resolveMaxPosts({}, { globalMax: 3 }), 3);
  assert.equal(resolveMaxPosts({ maxPosts: 5 }), 3);
});

test('--limit sobrepõe o teto global', () => {
  assert.equal(resolveMaxPosts({ maxPosts: 5 }, { limit: 1, globalMax: 3 }), 1);
  assert.equal(resolveMaxPosts({ maxPosts: 5 }, { limit: 10, globalMax: 3 }), 10);
  assert.equal(resolveMaxPosts({ maxPosts: 5 }, { limit: 0, globalMax: 3 }), 3);
});
