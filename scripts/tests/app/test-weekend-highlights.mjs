import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WEEKEND_HIGHLIGHTS_LIMIT,
  selectWeekendHighlights,
} from '../../../src/utils/weekendHighlights.ts';

function event(date, title, destaque = 'sim', category = 'SHOW') {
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

// Terça-feira: o próximo fim de semana vai de sexta 11/12 a domingo 13/12.
const NOW = new Date('2026-12-08T12:00:00');

test('seleciona apenas destaques do próximo fim de semana', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Sexta'),
    event('2026-12-12T11:00:00', 'Sábado'),
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-10T20:00:00', 'Quinta'),
    event('2026-12-14T20:00:00', 'Segunda'),
    event('2026-12-12T19:00:00', 'Sem destaque', 'nao'),
    event('2026-12-04T20:00:00', 'Fim de semana passado'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, NOW).map((item) => item.title),
    ['Sexta', 'Sábado', 'Domingo'],
  );
});

test('ordena por proximidade e usa o título como desempate', () => {
  const events = [
    event('2026-12-12T19:00:00', 'Zeta'),
    event('2026-12-11T20:00:00', 'Sexta'),
    event('2026-12-12T19:00:00', 'Alfa'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, NOW).map((item) => item.title),
    ['Sexta', 'Alfa', 'Zeta'],
  );
});

test('limita o carrossel aos eventos mais próximos', () => {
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

test('sem curadoria, mostra automaticamente os eventos do fim de semana', () => {
  const events = [
    event('2026-12-12T11:00:00', 'Sem destaque', 'nao'),
    event('2026-12-10T20:00:00', 'Quinta', 'nao'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, NOW).map((item) => item.title),
    ['Sem destaque'],
  );
});

test('curadoria tem prioridade sobre a seleção automática', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Curado'),
    event('2026-12-12T11:00:00', 'Automático', 'nao'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, NOW).map((item) => item.title),
    ['Curado'],
  );
});

test('retorna vazio quando não há eventos no fim de semana', () => {
  const events = [event('2026-12-10T20:00:00', 'Quinta', 'nao')];

  assert.deepEqual(selectWeekendHighlights(events, NOW), []);
});

test('não altera a ordem da lista recebida', () => {
  const events = [
    event('2026-12-13T17:00:00', 'Domingo'),
    event('2026-12-11T20:00:00', 'Sexta'),
  ];
  const original = events.map((item) => item.title);

  selectWeekendHighlights(events, NOW);

  assert.deepEqual(events.map((item) => item.title), original);
});

test('na madrugada de segunda ainda enxerga o fim de semana encerrado', () => {
  const events = [
    event('2026-12-13T22:00:00', 'Domingo à noite'),
    event('2026-12-13T10:00:00', 'Domingo de manhã', 'sim', 'TEATRO'),
    event('2026-12-12T22:00:00', 'Sábado à noite'),
    event('2026-12-18T20:00:00', 'Sexta seguinte'),
  ];

  assert.deepEqual(
    selectWeekendHighlights(events, new Date('2026-12-14T00:30:00')).map((item) => item.title),
    ['Domingo à noite'],
  );

  assert.deepEqual(
    selectWeekendHighlights(events, new Date('2026-12-14T06:00:00')).map((item) => item.title),
    ['Sexta seguinte'],
  );
});
