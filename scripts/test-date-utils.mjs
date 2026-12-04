import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEventPrice, formatPrice, isThisWeekend } from '../src/utils/date.ts';

/**
 * Fim de semana = sexta 00:00 → domingo 23:59:59.
 * `now` é fixado em cada caso para cobrir todos os dias da semana.
 */
function at(year, month, day, hour = 12) {
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

// Semana de referência: ter 01/12/2026 → sex 04/12 → sáb 05/12 → dom 06/12 → seg 07/12
const tue = at(2026, 12, 1);
const wed = at(2026, 12, 2);
const thu = at(2026, 12, 3);
const fri = at(2026, 12, 4);
const sat = at(2026, 12, 5);
const sun = at(2026, 12, 6);
const mon = at(2026, 12, 7);
const friNext = at(2026, 12, 11);
const satNext = at(2026, 12, 12);
const sunNext = at(2026, 12, 13);

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const d = (date) => iso(date);

test('terça: inclui sex, sáb e dom da mesma semana; exclui qui e o próximo fds', () => {
  assert.equal(isThisWeekend(d(fri), tue), true);
  assert.equal(isThisWeekend(d(sat), tue), true);
  assert.equal(isThisWeekend(d(sun), tue), true);
  assert.equal(isThisWeekend(d(thu), tue), false);
  assert.equal(isThisWeekend(d(friNext), tue), false);
});

test('quarta e quinta: mesma janela da terça', () => {
  for (const now of [wed, thu]) {
    assert.equal(isThisWeekend(d(fri), now), true);
    assert.equal(isThisWeekend(d(sun), now), true);
    assert.equal(isThisWeekend(d(thu), now), false);
    assert.equal(isThisWeekend(d(satNext), now), false);
  }
});

test('sexta: hoje à noite entra; o próximo fds não', () => {
  assert.equal(isThisWeekend(d(fri), fri), true);
  assert.equal(isThisWeekend(d(sun), fri), true);
  assert.equal(isThisWeekend(d(friNext), fri), false);
});

test('sábado: inclui a sexta desta semana e o domingo', () => {
  assert.equal(isThisWeekend(d(fri), sat), true);
  assert.equal(isThisWeekend(d(sat), sat), true);
  assert.equal(isThisWeekend(d(sun), sat), true);
  assert.equal(isThisWeekend(d(satNext), sat), false);
});

test('domingo: inclui sex/sáb anteriores e hoje; próximo fds não', () => {
  assert.equal(isThisWeekend(d(fri), sun), true);
  assert.equal(isThisWeekend(d(sat), sun), true);
  assert.equal(isThisWeekend(d(sun), sun), true);
  assert.equal(isThisWeekend(d(friNext), sun), false);
});

test('segunda: aponta para o próximo fim de semana (sex 11/12)', () => {
  assert.equal(isThisWeekend(d(friNext), mon), true);
  assert.equal(isThisWeekend(d(satNext), mon), true);
  assert.equal(isThisWeekend(d(sunNext), mon), true);
  assert.equal(isThisWeekend(d(fri), mon), false);
});

test('data com horário embutido (ISO) é avaliada corretamente', () => {
  assert.equal(isThisWeekend('2026-12-04T19:00:00', tue), true);
  assert.equal(isThisWeekend('2026-12-03T23:59:59', tue), false);
});

test('preço ausente é "Consulte"; zero é "Gratuito"', () => {
  assert.equal(formatPrice(null), 'Consulte');
  assert.equal(formatPrice(0), 'Gratuito');
  assert.equal(formatEventPrice({ price: null }), 'Consulte');
  assert.equal(formatEventPrice({ price: null, priceNote: 'A partir de R$ 20' }), 'A partir de R$ 20');
});
