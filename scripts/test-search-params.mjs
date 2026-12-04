import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeSearchParams } from '../src/utils/searchParams.ts';

test('mantém vírgulas legíveis em categorias múltiplas', () => {
  const params = new URLSearchParams({
    categories: 'FESTIVAL,TEATRO,STANDUP',
    date: 'all',
  });

  assert.equal(
    serializeSearchParams(params),
    '?categories=FESTIVAL,TEATRO,STANDUP&date=all',
  );
});

test('devolve string vazia para filtros limpos', () => {
  assert.equal(serializeSearchParams(new URLSearchParams()), '');
});

test('mantém a codificação necessária de espaços', () => {
  const params = new URLSearchParams({ search: 'stand up' });
  assert.equal(serializeSearchParams(params), '?search=stand+up');
});
