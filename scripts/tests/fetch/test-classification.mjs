import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyPost,
  hasProgrammingSignal,
  isCulturalVenue,
} from '../../lib/classification.js';

const teatro = {
  username: 'teatrodeodoro',
  category: 'TEATRO',
  culturalVenue: true,
};

const bar = {
  username: 'maikaimaceio',
  category: 'BARZINHO',
};

const eventoHeuristico = {
  events: [{ title: 'Show de sexta', date: '2026-12-04' }],
  needsGemini: false,
  reason: null,
};

test('reconhece espaço cultural pela flag explícita e pela categoria', () => {
  assert.equal(isCulturalVenue({ culturalVenue: true }), true);
  assert.equal(isCulturalVenue({ culturalVenue: false, category: 'TEATRO' }), false);
  assert.equal(isCulturalVenue({ category: 'TEATRO' }), true);
  assert.equal(isCulturalVenue({ category: 'EXPOSICAO' }), true);
  assert.equal(isCulturalVenue({ category: 'BARZINHO' }), false);
  assert.equal(isCulturalVenue({ category: 'SHOW', culturalVenue: 'true' }), true);
});

test('detecta sinais de programação com e sem acento', () => {
  assert.equal(hasProgrammingSignal('Confira a programação de dezembro'), true);
  assert.equal(hasProgrammingSignal('Nossa PROGRAMAÇÃO DEZEMBRO'), true);
  assert.equal(hasProgrammingSignal('Agenda da semana'), true);
  assert.equal(hasProgrammingSignal('Bom dia!'), false);
});

test('carrossel de teatro vai para o Gemini mesmo com evento heurístico', () => {
  const classification = classifyPost({
    profile: teatro,
    item: { caption: 'Programação de dezembro' },
    heuristic: eventoHeuristico,
    slideCount: 9,
  });

  assert.equal(classification.method, 'gemini');
  assert.equal(classification.classification, 'cultural-program');
  assert.equal(classification.culturalVenue, true);
});

test('post de programação em imagem única também vai para o Gemini', () => {
  const classification = classifyPost({
    profile: teatro,
    item: { caption: 'Nossa programação do mês' },
    heuristic: { events: [], needsGemini: false, reason: 'no-event-signal' },
    slideCount: 1,
  });

  assert.equal(classification.method, 'gemini');
  assert.equal(classification.classification, 'cultural-program');
});

test('evento simples de bar continua no parser heurístico', () => {
  const classification = classifyPost({
    profile: bar,
    item: { caption: 'Sextou com pagode às 21h' },
    heuristic: eventoHeuristico,
    slideCount: 1,
  });

  assert.equal(classification.method, 'heuristic');
  assert.equal(classification.classification, 'heuristic');
});

test('carrossel de bar sem evento heurístico usa o Gemini como fallback', () => {
  const classification = classifyPost({
    profile: bar,
    item: { caption: 'Bastidores da festa' },
    heuristic: { events: [], needsGemini: true, reason: 'missing-date' },
    slideCount: 4,
  });

  assert.equal(classification.method, 'gemini');
  assert.equal(classification.classification, 'gemini');
});

test('post sem sinal de evento em perfil cultural é ignorado', () => {
  const classification = classifyPost({
    profile: teatro,
    item: { caption: 'Bom dia!' },
    heuristic: { events: [], needsGemini: false, reason: 'no-event-signal' },
    slideCount: 1,
  });

  assert.equal(classification.method, 'skip');
  assert.equal(classification.classification, 'cultural');
});
