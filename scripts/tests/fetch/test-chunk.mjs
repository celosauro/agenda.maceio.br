import assert from 'node:assert/strict';
import test from 'node:test';

import { chunkArray, mergeCaches, resolvePostConflicts, resolveChunkSize, summarizeReports } from '../../lib/chunk.js';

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

test('resumo da rodada mostra volume, custo, atraso e prioridade', () => {
  const report = (extra) => ({
    ok: true, usernames: ['a', 'b'], rows: 4, known: 1, fresh: 2, detailed: 1,
    costUsd: 0.01, lagMinutes: [30, 90], failedUrls: [], ...extra,
  });
  const text = summarizeReports(
    [report(), report({ lagMinutes: [60], failedUrls: ['u'] }), report({ ok: false, usernames: ['c'] })],
    {
      round: '2026-12-23T11',
      dayPlan: { rounds: [9, 11], priority: ['a'], frequent: ['a', 'b'], quotaUsd: 0.5 },
      priorityChanges: {
        entered: [{ username: 'a', reason: 'mesmo dia' }], left: ['z'], leftOut: ['w'],
      },
    },
  );

  assert.match(text, /2026-12-23T11/);
  assert.match(text, /Perfis lidos: \*\*4\*\*/);
  assert.match(text, /Posts novos: \*\*4\*\*/);
  assert.match(text, /já conhecidos: 2/);
  assert.match(text, /detalhados: 2/);
  assert.match(text, /US\$ 0,020/);
  assert.match(text, /Atraso mediano: 60 min/);
  assert.match(text, /@c/);
  assert.match(text, /@a \(mesmo dia\)/);
  assert.match(text, /Saíram: @z/);
  assert.match(text, /fora por falta de cota: @w/);
  assert.match(text, /Lidos duas vezes por dia: 2/);
  assert.doesNotMatch(text, /passam da cota/);

  const over = summarizeReports([report()], {
    round: '2026-12-23T12',
    dayPlan: { rounds: [9, 12], priority: [], quotaUsd: 0.5, overBudget: true },
  });
  assert.match(over, /As leituras básicas passam da cota do dia/);
});

test('mesmo post em dois lotes: curado vence, pendente perde e a base antiga sai', () => {
  const entry = (method, extra) => ({ 1: { method, eventIds: method === 'gemini' ? ['e'] : [], ...extra } });
  const lot = (title, cache) => ({ events: cache[1].eventIds.map((id) => ({ id, title })), cache });
  const titles = (lots) =>
    resolvePostConflicts([{ id: 'e', title: 'base' }], entry('gemini'), lots).events.map((e) => e.title);

  assert.deepEqual(titles([lot('a', entry('gemini')), lot('b', entry('gemini'))]), ['b']);
  assert.deepEqual(titles([lot('a', entry('gemini', { curated: true })), lot('b', entry('gemini'))]), ['a']);
  assert.deepEqual(titles([lot('a', entry('gemini')), lot('b', entry('pending-gemini'))]), ['a']);
  assert.deepEqual(titles([lot('b', entry('pending-gemini'))]), ['base']);
});
