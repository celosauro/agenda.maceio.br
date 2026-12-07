import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_EVENTS_PER_POST,
  buildPrompt,
  normalizeExtractedEvents,
} from './lib/event-extractor.js';

const teatro = {
  username: 'teatrodeodoro',
  category: 'TEATRO',
  culturalVenue: true,
  name: 'DITEAL',
  defaultLocation: 'Teatro Deodoro',
  defaultAddress: 'Maceió - AL',
};

function makeRawEvent(overrides = {}) {
  return {
    title: 'Evento cultural',
    category: 'TEATRO',
    date: '2026-12-04',
    time: null,
    description: 'Descrição',
    location: '',
    address: '',
    price: null,
    priceNote: 'Gratuito',
    ticketUrl: null,
    slideIndex: 2,
    ...overrides,
  };
}

test('mantém eventos mesmo quando isCulturalEvent vem false', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: false,
      events: [makeRawEvent()],
    },
    teatro,
    { slideCount: 9 },
  );

  assert.equal(result.isCulturalEvent, false);
  assert.equal(result.reason, null);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].slideIndex, 2);
});

test('descarta eventos sem título ou sem data', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({ title: '' }),
        makeRawEvent({ date: '' }),
        makeRawEvent({ title: 'Válido', slideIndex: 3 }),
      ],
    },
    teatro,
    { slideCount: 9 },
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].title, 'Válido');
});

test('slideIndex fora do intervalo vira null', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [makeRawEvent({ slideIndex: 12 })],
    },
    teatro,
    { slideCount: 9 },
  );

  assert.equal(result.events[0].slideIndex, null);
});

test('limita a quantidade de eventos por post', () => {
  const events = Array.from({ length: MAX_EVENTS_PER_POST + 5 }, (_, index) =>
    makeRawEvent({ title: `Evento ${index}`, date: '2026-12-11' }),
  );

  const result = normalizeExtractedEvents({ isCulturalEvent: true, events }, teatro);

  assert.equal(result.events.length, MAX_EVENTS_PER_POST);
});

test('remove repetições exatas do mesmo evento', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({ title: 'Festival X', date: '2026-12-11', time: '17:30' }),
        makeRawEvent({ title: 'Festival X', date: '2026-12-11', time: '17:30' }),
        makeRawEvent({ title: 'Festival X', date: '2026-12-12', time: '17:30' }),
      ],
    },
    teatro,
    { slideCount: 9 },
  );

  assert.equal(result.events.length, 2);
});

test('resposta sem eventos vira skipped com motivo', () => {
  const notCultural = normalizeExtractedEvents(
    { isCulturalEvent: false, events: [] },
    teatro,
  );
  const cultural = normalizeExtractedEvents({ isCulturalEvent: true, events: [] }, teatro);

  assert.equal(notCultural.events.length, 0);
  assert.equal(notCultural.reason, 'not-a-cultural-event');
  assert.equal(cultural.reason, 'no-events');
});

test('prompt cobre carrossel, slides, uma entrada por data e perfis culturais', () => {
  const prompt = buildPrompt({
    caption: 'Programação de dezembro',
    timestamp: '2026-12-01T12:00:15.000Z',
    profile: teatro,
    postDate: '2026-12-01',
    slideCount: 9,
  });

  assert.match(prompt, /TODOS os slides/);
  assert.match(prompt, /teatro\/instituição cultural/);
  assert.match(prompt, /UMA ENTRADA POR DATA/);
  assert.match(prompt, /slideIndex/);
  assert.match(prompt, /Quantidade de slides\/imagens recebidos: 9/);
  assert.match(prompt, new RegExp(`no máximo ${MAX_EVENTS_PER_POST} eventos`));
});
