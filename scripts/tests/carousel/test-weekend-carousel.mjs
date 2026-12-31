import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALT_TEXT_MAX_CHARS,
  GRID_ALT_TEXT_MAX_CHARS,
  CAPTION_LINE_HINT,
  CAPTION_MAX_CHARS,
  allocateSlides,
  buildCaption,
  coverAltText,
  ctaAltText,
  eventAltText,
  eventLine,
  formatDateRange,
  formatTimeShort,
  gridAltText,
  isGenericLocation,
  locationHandle,
  mergeRepeatedEvents,
  nextWeekendFriday,
  selectPreviewEvents,
  weekendLabel,
} from '../../lib/carousel-layout.mjs';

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

/** `count` eventos distribuídos em rodízio entre `categories` categorias. */
function spreadEvents(count, categories = 8) {
  return manyEvents(count).map((item, index) => ({
    ...item,
    category: `CAT_${index % categories}`,
  }));
}

function gridSizes(allocation) {
  return allocation.slides
    .filter((slide) => slide.type === 'grid')
    .map((slide) => slide.events.length);
}

test('até 18 eventos: um slide para cada, sem grade', () => {
  for (const count of [1, 15, 18]) {
    const allocation = allocateSlides(spreadEvents(count));
    assert.equal(allocation.bigEvents.length, count);
    assert.deepEqual(gridSizes(allocation), []);
    assert.equal(allocation.totalSlides, count + 2);
    assert.equal(allocation.notSelected.length, 0);
  }
});

test('acima de 18: destaques por categoria e o restante em grades', () => {
  const cases = [
    // [eventos, categorias, destaques, grades, maior grade, slides]
    [19, 8, 8, 3, 4, 13],
    [20, 7, 7, 4, 4, 13],
    [47, 8, 8, 10, 4, 20],
    [63, 8, 3, 15, 4, 20],
    [64, 8, 8, 10, 6, 20],
    [82, 8, 5, 13, 6, 20],
    [93, 8, 3, 15, 6, 20],
  ];

  for (const [count, categories, highlights, grids, maxGrid, total] of cases) {
    const events = spreadEvents(count, categories);
    const allocation = allocateSlides(events);
    const sizes = gridSizes(allocation);
    const ids = slideEventIds(allocation);

    assert.equal(allocation.bigEvents.length, highlights, `${count}: destaques`);
    assert.equal(sizes.length, grids, `${count}: grades`);
    assert.ok(Math.max(...sizes) <= maxGrid, `${count}: tamanho da grade`);
    assert.ok(Math.min(...sizes) >= 2, `${count}: grade com um só evento`);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${count}: divisão por igual`);
    assert.equal(allocation.totalSlides, total, `${count}: total`);
    assert.equal(ids.length, count);
    assert.deepEqual(new Set(ids), new Set(events.map((item) => item.id)));
    assert.equal(allocation.notSelected.length, 0);
  }
});

test('acima de 93: só os últimos em ordem cronológica ficam fora', () => {
  const events = spreadEvents(94);
  const allocation = allocateSlides(events);
  const last = Math.max(...events.map((item) => Date.parse(item.date)));

  assert.equal(allocation.totalSlides, 20);
  assert.equal(slideEventIds(allocation).length, 93);
  assert.equal(allocation.notSelected.length, 1);
  assert.equal(Date.parse(allocation.notSelected[0].date), last);
});

test('destaques são os mais antigos de cada categoria e abrem o post', () => {
  const allocation = allocateSlides(categoryEvents(CATEGORIES, 3));

  assert.deepEqual(
    allocation.bigEvents.map((item) => item.title),
    CATEGORIES.map((category) => `${category} 0`),
  );
  const types = allocation.slides.map((slide) => slide.type);
  assert.equal(types[0], 'cover');
  assert.equal(types.at(-1), 'cta');
  assert.ok(types.lastIndexOf('event') < types.indexOf('grid'));

  const gridDates = allocation.slides
    .filter((slide) => slide.type === 'grid')
    .flatMap((slide) => slide.events.map((item) => Date.parse(item.date)));
  assert.deepEqual(gridDates, [...gridDates].sort((a, b) => a - b));
});

test('uma única categoria também usa grades', () => {
  const allocation = allocateSlides(spreadEvents(47, 1));

  assert.equal(allocation.bigEvents.length, 1);
  assert.equal(allocation.notSelected.length, 0);
});

test('respeita um limite menor de slides', () => {
  for (const maxSlides of [3, 4, 8, 10]) {
    const allocation = allocateSlides(spreadEvents(30), { maxSlides });
    const ids = slideEventIds(allocation);

    assert.ok(allocation.totalSlides <= maxSlides);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length + allocation.notSelected.length, 30);
  }
});

test('texto alternativo da grade lista título, data e local sem passar do limite', () => {
  const events = [
    event('2026-12-19T20:00:00', 'Pagode Caseiro', 1),
    { ...event('2026-12-19T21:00:00', 'Noite da Rainha', 2), location: 'Maceió' },
  ];
  const alt = gridAltText(events);

  assert.match(alt, /^Mosaico com 2 eventos/);
  assert.match(alt, /Pagode Caseiro, .*20h.*, em Local 1/);
  assert.match(alt, /Noite da Rainha/);
  assert.doesNotMatch(alt, /em Maceió/);

  const long = manyEvents(6).map((item) => ({
    ...item,
    title: `${item.title} ${'palavra '.repeat(60)}`,
  }));
  const longAlt = gridAltText(long);
  assert.ok(longAlt.length <= GRID_ALT_TEXT_MAX_CHARS);
  for (let index = 0; index < 6; index += 1) assert.match(longAlt, new RegExp(`Evento ${index}`));
});

test('lista vazia devolve capa e CTA', () => {
  const allocation = allocateSlides([]);

  assert.equal(allocation.totalSlides, 2);
  assert.equal(allocation.bigEvents.length, 0);
  assert.equal(allocation.notSelected.length, 0);
});

test('legenda com 26 eventos inclui todos e informa o tamanho', () => {
  const caption = buildCaption({
    events: manyEvents(26),
    siteUrl: 'https://agenda.maceio.br',
  });

  assert.equal(caption.included, 26);
  assert.equal(caption.omitted, 0);
  assert.ok(caption.text.length <= CAPTION_MAX_CHARS);
  assert.match(caption.text, /• 11\/12 10h Evento 0/);
  assert.match(caption.text, /• 12\/12 \d{2}h Evento 9/);
  assert.match(caption.text, /• 13\/12 \d{2}h Evento 22/);
  assert.doesNotMatch(caption.text, /SEXTA ·|SÁBADO ·|DOMINGO ·/);
  assert.match(caption.text, /agenda\.maceio\.br\/eventos\/fim-de-semana\//);
  assert.ok(caption.maxLine <= CAPTION_LINE_HINT, `maior linha: ${caption.maxLine}`);

  const eventLines = caption.text.split('\n').filter((line) => line.startsWith('• '));
  assert.equal(eventLines.length, 26);
  for (const line of eventLines) {
    assert.match(line, /^• \d{2}(?:–\d{2})?\/\d{2} /);
    assert.ok(line.length <= CAPTION_LINE_HINT, `${line} (${line.length})`);
  }
});

test('legenda longa omite eventos e informa os omitidos sem cortar títulos', () => {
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
  assert.ok(caption.longLines.length > 0);
  assert.ok(caption.longLines[0].line.includes(caption.longLines[0].title));
  assert.match(caption.text, /eventos no link/);
  assert.match(caption.text, /#Maceio/);
});

test('linha começa pela data e mantém o título inteiro', () => {
  const item = event(
    '2026-12-12T19:00:00',
    'Um show com um nome absurdamente comprido para a legenda',
    0,
  );
  item.location = 'Teatro de Arena';

  const line = eventLine(item);

  assert.equal(
    line,
    '• 12/12 19h Um show com um nome absurdamente comprido para a legenda · Teatro de Arena',
  );
  assert.doesNotMatch(line, /…/);
});

test('perfil de origem entra no fim da linha, sem cortar o título', () => {
  const item = event('2026-12-11T17:00:00', 'Dance no Mercado', 0);
  item.location = 'Mercado das Artes 31';
  item.sourceUsername = 'mercadodasartes31';

  const line = eventLine(item);

  assert.equal(line, '• 11/12 17h Dance no Mercado @mercadodasartes31');
  assert.doesNotMatch(line, /Mercado das Artes/);
});

test('perfil de origem é normalizado e fica no fim da linha', () => {
  const item = event(
    '2026-12-12T19:00:00',
    'Um show com um nome absurdamente comprido para a legenda',
    0,
  );
  item.location = 'Teatro de Arena';
  item.sourceUsername = '  @@teatrodeodoro  ';

  assert.equal(locationHandle(item), '@teatrodeodoro');
  assert.equal(locationHandle({}), null);
  assert.equal(locationHandle({ sourceUsername: '   ' }), null);

  const line = eventLine(item);

  assert.equal(
    line,
    '• 12/12 19h Um show com um nome absurdamente comprido para a legenda @teatrodeodoro',
  );
  assert.doesNotMatch(line, /…/);
});

test('sem perfil de origem a linha cai para o nome do local', () => {
  const item = event('2026-12-11T18:00:00', 'Forró', 0);
  item.location = 'Mercado das Artes 31';

  assert.equal(eventLine(item), '• 11/12 18h Forró · Mercado das Artes 31');
});

test('local entra inteiro, mas não quando é genérico ou repete o título', () => {
  const item = event('2026-12-11T18:00:00', 'Forró', 0);
  item.location = 'Mercado das Artes 31';

  const withLocation = eventLine(item);
  assert.match(withLocation, /· Mercado das Artes 31$/);

  assert.ok(isGenericLocation('Maceió - AL'));
  assert.ok(isGenericLocation('Alagoas, Maceió'));
  assert.ok(isGenericLocation('Maceió, Alagoas, Brasil'));
  assert.equal(isGenericLocation('Mercado das Artes 31'), false);

  assert.equal(eventLine({ ...item, location: 'Maceió - AL' }).includes('·'), false);
  assert.equal(
    eventLine({ ...item, title: 'Forró no Mercado', location: 'Mercado' }).includes('·'),
    false,
  );
});

test('título longo não é cortado e convive com o local', () => {
  const item = event('2026-12-11T18:00:00', 'Forró do Mercado com a Banda X', 0);
  item.location = 'Mercado das Artes 31';

  assert.equal(
    eventLine(item),
    '• 11/12 18h Forró do Mercado com a Banda X · Mercado das Artes 31',
  );
});

test('evento multi-dia usa o intervalo como prefixo', () => {
  const item = {
    ...event('2026-12-11T19:00:00', 'Festival Ffortissimum', 0),
    carouselDates: ['2026-12-11', '2026-12-12', '2026-12-13'],
  };

  assert.match(eventLine(item), /^• 11–13\/12 19h Festival Ffortissimum/);
});

test('ordena multi-dia e eventos com horário antes dos sem horário', () => {
  const multi = {
    ...event('2026-12-11T20:00:00', 'Festival', 0),
    carouselDates: ['2026-12-11', '2026-12-12'],
  };
  const withTime = event('2026-12-12T19:00:00', 'Show da noite', 1);
  const withoutTime = event('2026-12-12', 'Feira sem horário', 2);

  const caption = buildCaption({
    events: [withoutTime, withTime, multi],
    siteUrl: 'https://agenda.maceio.br',
  });
  const lines = caption.text.split('\n').filter((line) => line.startsWith('• '));
  const position = (needle) => lines.findIndex((line) => line.includes(needle));

  assert.ok(position('Festival') < position('Show da noite'));
  assert.ok(position('Show da noite') < position('Feira sem horário'));
});

test('título com reticências não duplica o sinal', () => {
  const item = event(
    '2026-12-12T20:00:00',
    'A chama está quase acendendo… e a semana do Lamparina finalmente começou…',
    0,
  );

  const line = eventLine(item);

  assert.equal((line.match(/…/g) || []).length, 1);
  assert.match(line, /finalmente começou/);
  assert.doesNotMatch(line, /……/);
});

test('alt text descreve capa, eventos e CTA no limite do Instagram', () => {
  const cover = coverAltText({ label: '11 a 13 de dezembro', count: 21 });
  assert.match(cover, /Fim de semana em Maceió/);
  assert.match(cover, /21 eventos/);
  assert.ok(cover.length <= ALT_TEXT_MAX_CHARS, `${cover} (${cover.length})`);

  const item = event('2026-12-11T19:00:00', 'Forró do Mercado', 0);
  item.location = 'Mercado das Artes 31';
  const alt = eventAltText(item);
  assert.match(alt, /^Flyer do evento Forró do Mercado/);
  assert.match(alt, /11\/12, 19h/);
  assert.match(alt, /Mercado das Artes 31/);
  assert.ok(alt.length <= ALT_TEXT_MAX_CHARS, `${alt} (${alt.length})`);
  assert.match(eventAltText(item, { hasFlyer: false }), /^Card do evento/);

  const cta = ctaAltText({ count: 21, siteUrl: 'https://agenda.maceio.br' });
  assert.match(cta, /QR code/);
  assert.match(cta, /agenda\.maceio\.br\/eventos\/fim-de-semana\//);
  assert.match(cta, /21 eventos/);
  assert.ok(cta.length <= ALT_TEXT_MAX_CHARS, `${cta} (${cta.length})`);
});

test('alt text omite local genérico e encurta título longo', () => {
  const generic = event('2026-12-11T19:00:00', 'Forró', 0);
  generic.location = 'Maceió - AL';
  assert.doesNotMatch(eventAltText(generic), /Maceió - AL/);

  const long = event(
    '2026-12-12T20:00:00',
    'Um título de evento absurdamente comprido que não caberia inteiro no texto alternativo',
    0,
  );
  long.location = 'Teatro de Arena';
  const alt = eventAltText(long);

  assert.ok(alt.length <= ALT_TEXT_MAX_CHARS, `${alt} (${alt.length})`);
  assert.match(alt, /Um título de evento/);
  assert.ok(alt.endsWith('…'));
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
