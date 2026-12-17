import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEventPrice, formatPrice, isPastEvent, isThisWeekend, isToday, isWithinNextDays } from '../../../src/utils/date.ts';
import { DEFAULT_DATE_FILTER, resolveDateFilter } from '../../../src/utils/dateFilters.ts';

/**
 * Fim de semana = sexta 00:00 → domingo 23:59:59.
 * `now` é fixado em cada caso para cobrir todos os dias da semana.
 */
function at(year, month, day, hour = 12) {
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

function atTime(year, month, day, hour, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

const ev = (date, category) => ({ date, category });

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

test('filtro de data padrão é Próximos 7 dias', () => {
  assert.equal(DEFAULT_DATE_FILTER, 'next-days');
  assert.equal(resolveDateFilter(null), 'next-days');
  assert.equal(resolveDateFilter(''), 'next-days');
  assert.equal(resolveDateFilter('valor-invalido'), 'next-days');
});

test('resolveDateFilter preserva as quatro opções canônicas', () => {
  for (const value of ['today', 'weekend', 'next-days', 'all']) {
    assert.equal(resolveDateFilter(value), value);
  }
});

test('links antigos de data são mapeados para a opção equivalente', () => {
  assert.equal(resolveDateFilter('tomorrow'), 'next-days');
  assert.equal(resolveDateFilter('next-week'), 'all');
  assert.equal(resolveDateFilter('next-30-days'), 'all');
});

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

// --- Madrugada: bares, shows e festivais da noite anterior ----------------
// Semana de referência: sáb 05/12/2026 → dom 06/12 → seg 07/12.
const dawn = atTime(2026, 12, 6, 0, 30); // domingo 00:30
const lastCall = atTime(2026, 12, 6, 5, 59); // domingo 05:59
const morning = atTime(2026, 12, 6, 6, 0); // domingo 06:00
const monDawn = atTime(2026, 12, 7, 0, 30); // segunda 00:30

test('madrugada: show, festival e barzinho noturno seguem válidos até 06:00', () => {
  const show = ev('2026-12-05T22:00:00', 'SHOW');
  assert.equal(isPastEvent(show, dawn), false);
  assert.equal(isPastEvent(show, lastCall), false);
  assert.equal(isPastEvent(show, morning), true);

  const festival = ev('2026-12-05T23:00:00', 'FESTIVAL');
  assert.equal(isPastEvent(festival, dawn), false);
  assert.equal(isPastEvent(festival, morning), true);

  const bar = ev('2026-12-05', 'BARZINHO'); // sem horário definido
  assert.equal(isPastEvent(bar, dawn), false);
  assert.equal(isPastEvent(bar, morning), true);
});

test('madrugada: outras categorias e eventos diurnos encerram à meia-noite', () => {
  assert.equal(isPastEvent(ev('2026-12-05T21:00:00', 'TEATRO'), dawn), true);
  assert.equal(isPastEvent(ev('2026-12-05T23:00:00', 'STANDUP'), dawn), true);
  assert.equal(isPastEvent(ev('2026-12-05T12:00:00', 'BARZINHO'), dawn), true);
});

test('madrugada: evento de anteontem não volta; evento de hoje à noite segue futuro', () => {
  assert.equal(isPastEvent(ev('2026-12-04T22:00:00', 'SHOW'), dawn), true);
  assert.equal(isPastEvent(ev('2026-12-06T22:00:00', 'SHOW'), dawn), false);
});

test('filtro Hoje inclui a noite anterior durante a madrugada', () => {
  assert.equal(isToday('2026-12-05T22:00:00', dawn), true);
  assert.equal(isToday('2026-12-05T22:00:00', sun), false);
  assert.equal(isToday('2026-12-06T22:00:00', dawn), true);
});

test('Próximos 7 dias inclui a noite anterior sem encurtar o horizonte', () => {
  assert.equal(isWithinNextDays('2026-12-05T22:00:00', 7, dawn), true);
  assert.equal(isWithinNextDays('2026-12-04T22:00:00', 7, dawn), false);
  assert.equal(isWithinNextDays('2026-12-04T22:00:00', 7, sat), false);
  // hoje (06/12) + 6 = 12/12 continua no horizonte mesmo de madrugada
  assert.equal(isWithinNextDays('2026-12-12T22:00:00', 7, dawn), true);
});

test('isWithinNextDays respeita um horizonte parametrizado', () => {
  // 07/12 + 29 = 05/01/2027
  assert.equal(isWithinNextDays('2026-12-14T17:30:00', 30, mon), true);
  assert.equal(isWithinNextDays('2026-12-18T19:00:00', 30, mon), true);
  assert.equal(isWithinNextDays('2027-01-05T22:00:00', 30, mon), true);
  assert.equal(isWithinNextDays('2027-01-06T00:00:00', 30, mon), false);
});

test('Fim de semana: madrugada de segunda ainda cobre o domingo', () => {
  assert.equal(isThisWeekend('2026-12-06T22:00:00', monDawn), true);
  assert.equal(isThisWeekend('2026-12-06T22:00:00', mon), false);
  assert.equal(isThisWeekend('2026-12-05T22:00:00', dawn), true);
  // A janela continua sexta → domingo, sem deslocar um dia na madrugada.
  assert.equal(isThisWeekend('2026-12-04T22:00:00', dawn), true);
  assert.equal(isThisWeekend('2026-12-04T22:00:00', monDawn), true);
  assert.equal(isThisWeekend('2026-12-11T22:00:00', monDawn), false);
});
