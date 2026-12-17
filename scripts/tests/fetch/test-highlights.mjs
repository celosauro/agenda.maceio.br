import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WEEKEND_HIGHLIGHTS_LIMIT,
  isWeekendDate,
  markWeekendHighlights,
  selectWeekendHighlights,
} from '../../lib/highlights.mjs';

function event(date, title, destaque = 'nao', category = 'SHOW') {
  return {
    id: `${date}-${title}`,
    title,
    date,
    category,
    destaque,
    description: '',
    location: 'Maceió',
    address: '',
    price: null,
  };
}

function highlightedTitles(events, now) {
  return markWeekendHighlights(events, now)
    .filter((item) => item.destaque === 'sim')
    .map((item) => item.title);
}

// Terça-feira, 12:00 em Maceió: o próximo fim de semana vai de sexta 11/12 a
// domingo 13/12.
const NOW = new Date('2026-12-08T12:00:00-03:00');

test('marca apenas os eventos do próximo fim de semana', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Sexta'),
    event('2026-12-12T11:00:00', 'Sábado'),
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-10T20:00:00', 'Quinta'),
    event('2026-12-14T20:00:00', 'Segunda'),
    event('2026-12-04T20:00:00', 'Fim de semana passado'),
  ];

  assert.deepEqual(highlightedTitles(events, NOW), ['Sexta', 'Sábado', 'Domingo']);
});

test('desmarca eventos que estavam como destaque e saíram da janela', () => {
  const events = [
    event('2026-12-04T20:00:00', 'Passado', 'sim'),
    event('2026-12-12T11:00:00', 'Sábado'),
  ];

  const marked = markWeekendHighlights(events, NOW);

  assert.equal(marked.find((item) => item.title === 'Passado').destaque, 'nao');
  assert.equal(marked.find((item) => item.title === 'Sábado').destaque, 'sim');
});

test('sábado e domingo continuam usando o fim de semana em curso', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Sexta'),
    event('2026-12-12T20:00:00', 'Sábado'),
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-18T20:00:00', 'Sexta seguinte'),
  ];

  // Eventos de dias anteriores já encerraram e saem da janela.
  assert.deepEqual(highlightedTitles(events, new Date('2026-12-12T10:00:00-03:00')), [
    'Sábado',
    'Domingo',
  ]);
  assert.deepEqual(highlightedTitles(events, new Date('2026-12-13T23:00:00-03:00')), [
    'Domingo',
  ]);
});

test('na madrugada de segunda ainda marca o fim de semana encerrado', () => {
  const events = [
    event('2026-12-13T22:00:00', 'Domingo à noite'),
    event('2026-12-18T20:00:00', 'Sexta seguinte'),
  ];

  assert.deepEqual(highlightedTitles(events, new Date('2026-12-14T00:30:00-03:00')), [
    'Domingo à noite',
  ]);

  assert.deepEqual(highlightedTitles(events, new Date('2026-12-14T06:00:00-03:00')), [
    'Sexta seguinte',
  ]);
});

test('usa o fuso de Maceió mesmo com o processo em UTC', () => {
  const events = [
    event('2026-12-13T22:00:00', 'Domingo'),
    event('2026-12-18T20:00:00', 'Sexta seguinte'),
  ];

  // 2026-12-14T02:30Z = domingo 23:30 em Maceió.
  assert.deepEqual(highlightedTitles(events, new Date('2026-12-14T02:30:00Z')), ['Domingo']);

  // 2026-12-14T09:00Z = segunda 06:00 em Maceió: vira a janela.
  assert.deepEqual(highlightedTitles(events, new Date('2026-12-14T09:00:00Z')), [
    'Sexta seguinte',
  ]);
});

test('isWeekendDate aceita apenas datas na sexta a domingo da janela', () => {
  assert.equal(isWeekendDate('2026-12-11T20:00:00', NOW), true);
  assert.equal(isWeekendDate('2026-12-13', NOW), true);
  assert.equal(isWeekendDate('2026-12-10', NOW), false);
  assert.equal(isWeekendDate('2026-12-14', NOW), false);
  assert.equal(isWeekendDate('', NOW), false);
  assert.equal(isWeekendDate(undefined, NOW), false);
});

test('preserva ordem, demais campos e não muta a lista recebida', () => {
  const events = [
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-10T20:00:00', 'Quinta'),
    event('2026-12-11T20:00:00', 'Sexta'),
  ];
  const originalTitles = events.map((item) => item.title);

  const marked = markWeekendHighlights(events, NOW);

  assert.deepEqual(marked.map((item) => item.title), originalTitles);
  assert.deepEqual(events.map((item) => item.title), originalTitles);
  assert.equal(events[0].destaque, 'nao');
  assert.equal(marked[0].location, 'Maceió');
  assert.equal(marked[0].id, events[0].id);
});

test('é idempotente', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Sexta'),
    event('2026-12-10T20:00:00', 'Quinta'),
  ];

  const once = markWeekendHighlights(events, NOW);
  const twice = markWeekendHighlights(once, NOW);

  assert.deepEqual(twice, once);
});

test('evento sem data válida não vira destaque', () => {
  const marked = markWeekendHighlights([event('', 'Sem data', 'sim')], NOW);

  assert.equal(marked[0].destaque, 'nao');
});

test('seleção ordena por proximidade e limita o carrossel', () => {
  const events = Array.from({ length: 10 }, (_, index) => {
    const day = index < 5 ? '11' : '12';
    const hour = String(10 + index).padStart(2, '0');
    return event(`2026-12-${day}T${hour}:00:00`, `Evento ${index}`);
  });

  const selected = selectWeekendHighlights(events, NOW);

  assert.equal(selected.length, WEEKEND_HIGHLIGHTS_LIMIT);
  assert.deepEqual(
    selected.map((item) => item.title),
    ['Evento 0', 'Evento 1', 'Evento 2', 'Evento 3', 'Evento 4', 'Evento 5', 'Evento 6', 'Evento 7'],
  );
});

test('curadoria existente na janela tem prioridade na seleção', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Curado', 'sim'),
    event('2026-12-12T11:00:00', 'Automático', 'nao'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, NOW).map((item) => item.title),
    ['Curado'],
  );
});

test('seleção não altera a ordem da lista recebida', () => {
  const events = [
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-11T20:00:00', 'Sexta'),
  ];
  const original = events.map((item) => item.title);

  selectWeekendHighlights(events, NOW);

  assert.deepEqual(events.map((item) => item.title), original);
});

test('lista vazia não falha', () => {
  assert.deepEqual(markWeekendHighlights([], NOW), []);
  assert.deepEqual(selectWeekendHighlights([], NOW), []);
});
