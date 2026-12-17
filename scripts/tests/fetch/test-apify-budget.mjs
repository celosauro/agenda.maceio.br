import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluateBudget } from '../../ingest/apify-budget-check.mjs';

test('uso abaixo de 80% libera a coleta', () => {
  const result = evaluateBudget({ usageUsd: 3, limitUsd: 5 });

  assert.equal(result.known, true);
  assert.equal(result.level, 'ok');
  assert.equal(result.shouldFetch, true);
  assert.equal(result.ratio, 0.6);
});

test('80% avisa, mas continua coletando', () => {
  const result = evaluateBudget({ usageUsd: 4, limitUsd: 5 });

  assert.equal(result.level, 'warn');
  assert.equal(result.shouldFetch, true);
});

test('90% pausa a coleta', () => {
  for (const usageUsd of [4.5, 4.9, 5]) {
    const result = evaluateBudget({ usageUsd, limitUsd: 5 });
    assert.equal(result.level, 'stop', String(usageUsd));
    assert.equal(result.shouldFetch, false, String(usageUsd));
  }
});

test('limite desconhecido ou zero libera a coleta (fail-open)', () => {
  for (const limitUsd of [0, null, undefined, 'abc']) {
    const result = evaluateBudget({ usageUsd: 3, limitUsd });
    assert.equal(result.known, false, String(limitUsd));
    assert.equal(result.level, 'unknown');
    assert.equal(result.shouldFetch, true);
  }
});

test('aceita limites customizados', () => {
  const warn = evaluateBudget({ usageUsd: 7, limitUsd: 10, warnRatio: 0.5, stopRatio: 0.95 });
  assert.equal(warn.level, 'warn');
  assert.equal(warn.shouldFetch, true);

  const stop = evaluateBudget({ usageUsd: 9.6, limitUsd: 10, warnRatio: 0.5, stopRatio: 0.95 });
  assert.equal(stop.level, 'stop');
  assert.equal(stop.shouldFetch, false);
});
