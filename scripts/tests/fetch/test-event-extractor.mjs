import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_EVENTS_PER_POST,
  buildPrompt,
  normalizeExtractedEvents,
} from '../../lib/event-extractor.js';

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

test('preserva estilos de dança informados pelo Gemini', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({
          title: 'Noite de ritmos',
          category: 'DANCA',
          date: '2026-12-11',
          danceStyles: ['FORRO', 'BACHATA'],
          danceFormat: 'BAILE',
        }),
      ],
    },
    teatro,
    { slideCount: 1 },
  );

  assert.deepEqual(result.events[0].danceStyles, ['FORRO', 'BACHATA']);
  assert.equal(result.events[0].danceFormat, 'BAILE');
});

test('deduz estilo e formato a partir do texto quando o Gemini omite', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({
          title: 'Aulão de forró',
          description: 'Aula de forró para iniciantes',
          category: 'DANCA',
          date: '2026-12-11',
        }),
      ],
    },
    teatro,
    { slideCount: 1 },
  );

  assert.deepEqual(result.events[0].danceStyles, ['FORRO']);
  assert.equal(result.events[0].danceFormat, 'AULA');
});

test('eventos fora de dança não recebem estilo', () => {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({
          title: 'Forró do Mercado',
          category: 'SHOW',
          date: '2026-12-11',
          danceStyles: ['FORRO'],
          danceFormat: 'BAILE',
        }),
      ],
    },
    teatro,
    { slideCount: 1 },
  );

  assert.deepEqual(result.events[0].danceStyles, []);
  assert.equal(result.events[0].danceFormat, null);
});

function extractDates(dates, postDate) {
  const result = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: dates.map((date, index) =>
        makeRawEvent({ title: `Evento ${index}`, ...(typeof date === 'string' ? { date } : date) }),
      ),
    },
    teatro,
    { slideCount: 9, postDate },
  );
  return result.events.map((event) => event.date);
}

test('corrige o ano de data muito anterior ao post', () => {
  assert.deepEqual(
    extractDates(
      ['2025-12-25', '2025-12-25T22:00:00', { date: '2025-12-25', time: '22:00' }],
      '2026-12-19',
    ),
    ['2026-12-25', '2026-12-25T22:00:00', '2026-12-25T22:00:00'],
  );
});

test('janeiro anunciado em dezembro vai para o ano seguinte', () => {
  assert.deepEqual(extractDates(['2026-01-05', '2025-01-05'], '2026-12-19'), [
    '2027-01-05',
    '2027-01-05',
  ]);
});

test('data até 30 dias antes do post, ou futura, não muda', () => {
  assert.deepEqual(
    extractDates(['2026-11-19', '2026-12-19', '2027-01-05'], '2026-12-19'),
    ['2026-11-19', '2026-12-19', '2027-01-05'],
  );
  assert.deepEqual(extractDates(['2026-11-18'], '2026-12-19'), ['2027-11-18']);
  // Virada do ano: dezembro recente continua no ano anterior.
  assert.deepEqual(extractDates(['2026-12-20'], '2027-01-05'), ['2026-12-20']);
});

test('29/02 só vai para ano bissexto', () => {
  assert.deepEqual(extractDates(['2024-02-29'], '2028-02-10'), ['2028-02-29']);
  assert.deepEqual(extractDates(['2024-02-29', '2027-02-29'], '2027-12-19'), [
    '2028-02-29',
    '2028-02-29',
  ]);
  // Nem o ano do post nem o seguinte são bissextos: mantém o original.
  assert.deepEqual(extractDates(['2024-02-29'], '2026-02-20'), ['2024-02-29']);
});

test('sem data do post ou com data fora do formato, mantém o valor', () => {
  assert.deepEqual(extractDates(['2025-12-25'], undefined), ['2025-12-25']);
  assert.deepEqual(extractDates(['25/12/2025'], '2026-12-19'), ['25/12/2025']);
});

test('Gemini: evento em igreja e em perfil gospel vira Gospel', () => {
  const [inChurch] = normalizeExtractedEvents(
    {
      isCulturalEvent: true,
      events: [
        makeRawEvent({ category: 'DANCA', danceStyles: ['FORRO'], location: 'Igreja São José' }),
      ],
    },
    teatro,
  ).events;
  assert.equal(inChurch.category, 'GOSPEL');
  assert.deepEqual(inChurch.danceStyles, []);
  assert.equal(inChurch.danceFormat, null);

  const categoryFor = (category) =>
    normalizeExtractedEvents(
      { isCulturalEvent: true, events: [makeRawEvent({ category, location: 'Orla' })] },
      { category: 'GOSPEL' },
    ).events[0].category;
  assert.equal(categoryFor('FESTIVAL'), 'GOSPEL');
  assert.equal(categoryFor('NATAL'), 'NATAL');
});

const igreja = { category: 'GOSPEL', defaultLocation: 'Igreja El Shaddai' };
const extract = (events, profile = igreja) =>
  normalizeExtractedEvents({ isCulturalEvent: true, events: events.map(makeRawEvent) }, profile);

test('Gemini: calendário da igreja perde só os encontros semanais', () => {
  const { events, reason } = extract([
    { title: 'Quintas Proféticas', date: '2026-12-03' },
    { title: 'Quintas Proféticas', date: '2026-12-10' },
    { title: 'Noite da Família', date: '2026-12-04' },
    { title: 'Noite da Família', date: '2026-12-11' },
    { title: 'Noite da Família', date: '2026-12-18' },
    { title: 'Cantata Infantil', date: '2026-12-13' },
    { title: 'Culto da Virada', date: '2026-12-31' },
  ]);
  assert.deepEqual(
    events.map((event) => event.title),
    ['Cantata Infantil', 'Culto da Virada'],
  );
  assert.equal(reason, null);
});

test('Gemini: só encontros semanais vira rotina religiosa', () => {
  const { events, reason } = extract([{ title: 'Quintas Proféticas', date: '2026-12-03' }]);
  assert.deepEqual(events, []);
  assert.equal(reason, 'routine-worship');
});

test('Gemini: temporada curta, dias seguidos e outros perfis não são rotina', () => {
  const on = (title, dates, extra = {}) => dates.map((date) => ({ title, date, ...extra }));
  assert.equal(extract(on('Peça Paixão', ['2026-12-05', '2026-12-12'])).events.length, 2);
  assert.equal(
    extract(on('Semana Jovem', ['2026-12-08', '2026-12-09', '2026-12-10'])).events.length,
    3,
  );
  const weeks = ['2026-12-05', '2026-12-12', '2026-12-19'];
  assert.equal(extract(on('Musical da Páscoa', weeks)).events.length, 3);
  assert.equal(extract(on('Luz na Orla', weeks, { location: 'Orla' })).events.length, 3);
  assert.equal(extract(on('Quintas no Teatro', weeks), teatro).events.length, 3);
});
