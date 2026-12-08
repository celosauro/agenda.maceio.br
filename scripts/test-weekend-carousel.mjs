import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CAPTION_MAX_CHARS,
  allocateSlides,
  buildCaption,
  formatDateRange,
  formatTimeShort,
  isOutsideMaceio,
  mergeRepeatedEvents,
  nextWeekendFriday,
  selectPreviewEvents,
  weekendLabel,
} from './lib/carousel-layout.mjs';

function event(date, title, index = 0) {
  return {
    id: `evt-${date}-${index}-${title}`,
    title,
    date,
    time: null,
    category: 'SHOW',
    location: `Local ${index}`,
    address: '',
    price: null,
    description: '',
    thumbnail: '/images/instagram/exemplo.jpg',
  };
}

function manyEvents(count, startDate = '2026-12-11') {
  return Array.from({ length: count }, (_, index) => {
    const day = index < 9 ? '11' : index < 22 ? '12' : '13';
    const hour = String(10 + (index % 10)).padStart(2, '0');
    return event(`${startDate.slice(0, 8)}${day}T${hour}:00:00`, `Evento ${index}`, index);
  });
}

function slideEventIds(allocation) {
  const ids = [];
  for (const slide of allocation.slides) {
    if (slide.type === 'event') ids.push(slide.event.id);
    if (slide.type === 'grid') ids.push(...slide.events.map((item) => item.id));
  }
  return ids;
}

const CATEGORIES = [
  'FESTIVAL',
  'BARZINHO',
  'SHOW',
  'EXPOSICAO',
  'DANCA',
  'TEATRO',
  'CINEMA',
  'STANDUP',
];

function categoryEvents(categories, perCategory = 2) {
  const events = [];
  let index = 0;

  categories.forEach((category, categoryIndex) => {
    for (let item = 0; item < perCategory; item += 1) {
      const hour = String(10 + categoryIndex).padStart(2, '0');
      const day = item === 0 ? '11' : '12';
      events.push({
        ...event(`2026-12-${day}T${hour}:00:00`, `${category} ${item}`, index),
        category,
      });
      index += 1;
    }
  });

  return events;
}

test('seleciona o evento mais antigo de cada categoria', () => {
  const allocation = allocateSlides(categoryEvents(CATEGORIES));

  assert.equal(allocation.bigEvents.length, CATEGORIES.length);
  assert.equal(allocation.totalSlides, CATEGORIES.length + 2);
  assert.equal(allocation.totalSlides, 10);

  for (const category of CATEGORIES) {
    const selected = allocation.bigEvents.find((item) => item.category === category);
    assert.equal(selected.title, `${category} 0`);
  }

  assert.equal(allocation.notSelected.length, CATEGORIES.length);
  assert.equal(slideEventIds(allocation).length, CATEGORIES.length);
  assert.equal(new Set(slideEventIds(allocation)).size, CATEGORIES.length);
});

test('menos categorias geram menos slides', () => {
  const allocation = allocateSlides(categoryEvents(['FESTIVAL', 'SHOW', 'TEATRO', 'DANCA']));

  assert.equal(allocation.bigEvents.length, 4);
  assert.equal(allocation.totalSlides, 6);
  assert.equal(allocation.notSelected.length, 4);
});

test('respeita um limite menor de slides', () => {
  const allocation = allocateSlides(categoryEvents(CATEGORIES), { maxSlides: 8 });

  assert.equal(allocation.bigEvents.length, 6);
  assert.equal(allocation.totalSlides, 8);
  assert.equal(new Set(allocation.bigEvents.map((item) => item.category)).size, 6);
});

test('lista vazia devolve capa e CTA', () => {
  const allocation = allocateSlides([]);

  assert.equal(allocation.totalSlides, 2);
  assert.equal(allocation.bigEvents.length, 0);
  assert.equal(allocation.notSelected.length, 0);
});

test('legenda com 26 eventos inclui todos e respeita o limite', () => {
  const caption = buildCaption({
    events: manyEvents(26),
    siteUrl: 'https://agenda.maceio.br',
  });

  assert.equal(caption.included, 26);
  assert.equal(caption.omitted, 0);
  assert.ok(caption.text.length <= CAPTION_MAX_CHARS);
  assert.match(caption.text, /SEXTA · 11\/12/);
  assert.match(caption.text, /SÁBADO · 12\/12/);
  assert.match(caption.text, /DOMINGO · 13\/12/);
  assert.match(caption.text, /Evento 25/);
  assert.match(caption.text, /agenda\.maceio\.br\/eventos\/fim-de-semana\//);
});

test('legenda longa é truncada e informa os omitidos', () => {
  const events = Array.from({ length: 80 }, (_, index) =>
    event(
      `2026-12-${index < 40 ? '12' : '13'}T20:00:00`,
      `Um título propositalmente muito longo para estourar a legenda número ${index}`,
      index,
    ),
  );
  const caption = buildCaption({ events, siteUrl: 'https://agenda.maceio.br' });

  assert.ok(caption.text.length <= CAPTION_MAX_CHARS);
  assert.ok(caption.omitted > 0);
  assert.match(caption.text, /eventos no link/);
  assert.match(caption.text, /#Maceio/);
});

test('formata horários de forma compacta', () => {
  assert.equal(formatTimeShort('19:00'), '19h');
  assert.equal(formatTimeShort('19:30'), '19h30');
  assert.equal(formatTimeShort(null), null);
  assert.equal(formatTimeShort(''), null);
});

test('formata intervalos de datas', () => {
  assert.equal(formatDateRange(['2026-12-11']), '11/12');
  assert.equal(formatDateRange(['2026-12-11', '2026-12-12', '2026-12-13']), '11–13/12');
  assert.equal(formatDateRange(['2026-12-11', '2026-12-13']), '11, 13/12');
  assert.equal(formatDateRange(['2026-12-28', '2027-01-01']), '28/12 a 01/01');
});

test('mescla o mesmo evento publicado em vários dias', () => {
  const repeated = [
    event('2026-12-11T19:00:00', 'Festival Ffortissimum', 0),
    event('2026-12-12T19:00:00', 'Festival Ffortissimum', 1),
    event('2026-12-13T19:00:00', 'Festival Ffortissimum', 2),
  ];
  for (const item of repeated) item.location = 'Teatro de Arena';

  const merged = mergeRepeatedEvents(repeated);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].date, '2026-12-11T19:00:00');
  assert.deepEqual(merged[0].carouselDates, ['2026-12-11', '2026-12-12', '2026-12-13']);

  const caption = buildCaption({ events: merged, siteUrl: 'https://agenda.maceio.br' });
  assert.equal((caption.text.match(/Festival Ffortissimum/g) || []).length, 1);
  assert.match(caption.text, /11–13\/12/);
});

test('ignora eventos claramente de outra cidade', () => {
  assert.equal(
    isOutsideMaceio({
      title: 'Prepare-se para uma noite eletrizante em Garanhuns',
      location: 'FC oficial Rock em Dobro',
      address: 'Maceió - AL',
    }),
    true,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Que noite, Arapiraca!',
      location: 'Rock Maracatu',
      address: '',
    }),
    true,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Natal de luz na praça',
      location: 'Praça das Aroeiras',
      address: 'Maceió - AL',
    }),
    false,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Forró do Mercado',
      location: 'Mercado das Artes 31',
      address: 'Maceió - AL',
    }),
    false,
  );
});

test('seleciona três eventos de categorias diferentes para o preview', () => {
  const events = [
    { ...event('2026-12-11T19:00:00', 'Festival', 0), category: 'FESTIVAL' },
    { ...event('2026-12-11T20:00:00', 'Show 1', 1), category: 'SHOW' },
    { ...event('2026-12-11T21:00:00', 'Show 2', 2), category: 'SHOW' },
    { ...event('2026-12-12T10:00:00', 'Feira', 3), category: 'FESTIVAL' },
    { ...event('2026-12-12T18:00:00', 'Teatro', 4), category: 'TEATRO' },
  ];

  const preview = selectPreviewEvents(events, 3);

  assert.equal(preview.length, 3);
  assert.equal(new Set(preview.map((item) => item.category)).size, 3);
  assert.equal(preview[0].title, 'Festival');
  assert.equal(preview[1].title, 'Show 1');
  assert.equal(preview[2].title, 'Teatro');
});

test('próxima sexta padrão considera o fuso de Maceió', () => {
  assert.equal(nextWeekendFriday(new Date('2026-12-08T12:00:00-03:00')), '2026-12-11');
  assert.equal(nextWeekendFriday(new Date('2026-12-10T23:30:00-03:00')), '2026-12-11');
  assert.equal(nextWeekendFriday(new Date('2026-12-11T12:00:00-03:00')), '2026-12-11');
  assert.equal(nextWeekendFriday(new Date('2026-12-12T12:00:00-03:00')), '2026-12-18');
  assert.equal(nextWeekendFriday(new Date('2026-12-13T12:00:00-03:00')), '2026-12-18');
  assert.equal(nextWeekendFriday(new Date('2026-12-14T12:00:00-03:00')), '2026-12-18');

  // 2026-12-09T02:00Z = 2026-12-08 23:00 em Maceió (ainda terça).
  assert.equal(nextWeekendFriday(new Date('2026-12-09T02:00:00Z')), '2026-12-11');
});

test('rótulo do fim de semana lida com mês e dia únicos', () => {
  assert.equal(
    weekendLabel([
      event('2026-12-11T20:00:00', 'Sexta', 0),
      event('2026-12-13T17:00:00', 'Domingo', 1),
    ]),
    '11 a 13 de dezembro',
  );

  assert.equal(weekendLabel([event('2026-12-11T20:00:00', 'Sexta', 0)]), '11 de dezembro');

  assert.equal(
    weekendLabel([
      event('2026-12-28T20:00:00', 'Dezembro', 0),
      event('2027-01-01T20:00:00', 'Janeiro', 1),
    ]),
    '28 de dezembro a 1 de janeiro',
  );
});
