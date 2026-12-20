import test from 'node:test';
import assert from 'node:assert/strict';

import { dedupeEvents } from '../../lib/normalize.js';

function makeEvent(overrides = {}) {
  return {
    id: 'ig-maikaimaceio-1-0',
    title: 'Evento',
    category: 'BARZINHO',
    thumbnail: '/images/instagram/flyer.jpg',
    date: '2026-12-04',
    time: null,
    description: 'Descrição do evento.',
    location: 'MAIKAI',
    address: 'Maceió - AL',
    price: null,
    priceNote: null,
    ticketUrl: null,
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: 'maikaimaceio',
    sourceUrl: null,
    mediaType: 'Image',
    extraction: 'heuristic',
    ...overrides,
  };
}

const videoEvent = makeEvent({
  id: 'ig-maikaimaceio-4042075578674826320-0',
  title: 'Varandinha do Maikai com e Hipnotiza com Fogo & Gasolina e a melhor vibe da nossa',
  date: '2026-12-04',
  time: null,
  description:
    'É nessa sexta, Varandinha do Maikai com @diggoficial @cantoralanaraujo e @djalexx_ 🌟 Hipnotiza com Fogo & Gasolina e a melhor vibe da nossa Varandinha abrindo o verão!',
  sourceUrl: 'https://www.instagram.com/p/DgYVlKuMcxQ/',
  mediaType: 'Video',
});

const imageEvent = makeEvent({
  id: 'ig-maikaimaceio-4011643446550219837-0',
  title: 'Tão sentindo? É o clima de Varandinha no ar!',
  date: '2026-12-04',
  time: '22:00',
  description:
    'Tão sentindo? É o clima de Varandinha no ar! Dia 4 de dezembro, @diggoficial chega direto da Bahia pra sua primeira vez no Maikai! @cantoralanaraujo abre a noite e @djalexx_ completa o som! Sexta, 04 de dezembro, às 22h.',
  sourceUrl: 'https://www.instagram.com/p/DesOHXFJkw9/',
  mediaType: 'Image',
});

test('junta vídeo e imagem do mesmo evento e prefere a imagem', () => {
  const result = dedupeEvents([videoEvent, imageEvent]);

  assert.equal(result.length, 1);
  assert.equal(result[0].id, imageEvent.id);
  assert.equal(result[0].mediaType, 'Image');
  assert.equal(result[0].time, '22:00');
});

test('mantém o vídeo quando ele é a única fonte', () => {
  const result = dedupeEvents([videoEvent]);

  assert.equal(result.length, 1);
  assert.equal(result[0].id, videoEvent.id);
  assert.equal(result[0].mediaType, 'Video');
});

test('junta quando há duas menções em comum mesmo com títulos diferentes', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Noite de Pagode',
    description: 'Com @diggoficial e @cantoralanaraujo no Maikai.',
  });
  const b = makeEvent({
    id: 'b',
    title: 'Varandinha especial',
    description: 'Atrações: @diggoficial, @cantoralanaraujo e @djalexx_.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
});

test('junta com uma menção em comum e título parcialmente parecido', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Varandinha do Maikai',
    description: 'Com @diggoficial.',
  });
  const b = makeEvent({
    id: 'b',
    title: 'Festa de Verão no Maikai',
    description: 'Participação de @diggoficial.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
});

test('junta posts do mesmo evento com títulos diferentes e descrição parecida', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Claudia Leitte, Timbalada, Bell Marques e Ivete Sangalo',
    date: '2026-12-26',
    location: 'Sítio Guaruçá',
    description:
      'ESCANDURRAS! Dia 26 de dezembro, eu trago o dono da caneta pra uma participação especial no meu Pré-Réveillon de Abertura de Verão, no Sítio Guaruçá. Por terra, pela lagoa, todos os caminhos levam ao Lugar Nenhum.',
  });
  const b = makeEvent({
    id: 'b',
    title: 'Ô, meu nego, minha nega, vamos pra beira do cais?',
    date: '2026-12-26',
    location: 'Sítio Guaruçá',
    description:
      'Dia 26 de dezembro, a partir das 15h, eu te espero no Sítio Guaruçá pra minha Abertura de Verão com Escandurras. Por terra, pela lagoa, todos os caminhos levam ao Lugar Nenhum.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
});

test('não junta eventos diferentes no mesmo local e data', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Pagode do Diggo',
    description: 'Com @diggoficial.',
  });
  const b = makeEvent({
    id: 'b',
    title: 'Noite de Rock',
    description: 'Com @bandamagnificos.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('não junta eventos em datas diferentes', () => {
  const a = makeEvent({ id: 'a', date: '2026-12-04', title: 'Varandinha do Maikai' });
  const b = makeEvent({ id: 'b', date: '2026-12-05', title: 'Varandinha do Maikai' });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('não junta eventos em locais diferentes', () => {
  const a = makeEvent({ id: 'a', title: 'Show X', location: 'Boteco do Cervejeiro' });
  const b = makeEvent({ id: 'b', title: 'Show X', location: 'Hype House' });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('não colapsa dois eventos distintos do mesmo post', () => {
  const sourceUrl = 'https://www.instagram.com/p/mesmo-post/';
  const a = makeEvent({ id: 'ig-x-1-0', sourceUrl, title: 'Evento da sexta' });
  const b = makeEvent({ id: 'ig-x-1-1', sourceUrl, title: 'Evento do sábado' });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('mantém sessões do mesmo dia em horários diferentes', () => {
  const a = makeEvent({
    id: 'sessao-9h',
    title: 'Vivências Culturais',
    date: '2026-12-10T09:00:00',
    time: '09:00',
    sourceUrl: 'https://www.instagram.com/p/carrossel/',
  });
  const b = makeEvent({
    id: 'sessao-14h',
    title: 'Vivências Culturais',
    date: '2026-12-10T14:00:00',
    time: '14:00',
    sourceUrl: 'https://www.instagram.com/p/outro-post/',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('mantém a versão mais completa quando o tipo é igual', () => {
  const a = makeEvent({ id: 'a', description: '', time: null });
  const b = makeEvent({
    id: 'b',
    description: 'Descrição bem mais completa do evento.',
    time: '22:00',
    price: 30,
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'b');
});

test('imagem nova vence evento antigo sem mediaType', () => {
  const legacy = makeEvent({
    id: 'legacy',
    title: 'Varandinha do Maikai',
    mediaType: null,
    description: 'Com @diggoficial e @cantoralanaraujo.',
  });
  const image = makeEvent({
    id: 'image',
    title: 'Varandinha no Maikai',
    mediaType: 'Image',
    description: 'Com @diggoficial e @cantoralanaraujo.',
  });

  const result = dedupeEvents([legacy, image]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'image');
});

test('evento antigo sem mediaType vence vídeo novo', () => {
  const legacy = makeEvent({
    id: 'legacy',
    title: 'Varandinha do Maikai',
    mediaType: null,
    description: 'Com @diggoficial e @cantoralanaraujo.',
  });
  const video = makeEvent({
    id: 'video',
    title: 'Varandinha no Maikai',
    mediaType: 'Video',
    description: 'Com @diggoficial e @cantoralanaraujo.',
  });

  const result = dedupeEvents([legacy, video]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'legacy');
});

test('junta o mesmo evento anunciado com sigla e nome completo do espaço', () => {
  const antigo = makeEvent({
    id: 'ig-teatrodeodoro-antigo-0',
    title: 'UNA — Um Mergulho Profundo nos Rios da Solidão',
    date: '2026-12-17T19:30:00',
    time: '19:30',
    location: 'DITEAL',
    sourceUsername: 'teatrodeodoro',
    sourceUrl: 'https://www.instagram.com/p/DgQBSQchFde/',
    description:
      'A Galeria de Artes do Complexo Cultural Teatro Deodoro recebe, no dia 17 de dezembro, às 19h30, a abertura da exposição UNA, do historiador e fotoartista Roger Silva, com curadoria do jornalista Wilson Smith. Selecionada pelo Edital da Diretoria de Teatros do Estado de Alagoas (Diteal), a mostra reúne fotografias em grandes formatos e instalações.',
  });
  const carrossel = makeEvent({
    id: 'ig-teatrodeodoro-carrossel-8',
    title: 'Exposição UNA - Roger Silva',
    date: '2026-12-17T19:30:00',
    time: '19:30',
    location: 'Galeria de Artes do Complexo Cultural Teatro Deodoro',
    sourceUsername: 'teatrodeodoro',
    sourceUrl: 'https://www.instagram.com/p/DgZ7gFfqPiF/',
    description:
      "Abertura da exposição de autorretratos autorais, performáticos e híbridos 'UNA - Um mergulho profundo nos rios da solidão' por Roger Silva, com curadoria de Wilson Smith.",
  });

  const result = dedupeEvents([antigo, carrossel]);
  assert.equal(result.length, 1);
  assert.equal(result[0].location, 'Galeria de Artes do Complexo Cultural Teatro Deodoro');
});

test('junta quando um dos locais é só a cidade e o título é parecido', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Festa da Patroa: Festejos do Brasil na Hype House',
    location: 'Maceió, Alagoas, Brasil',
    date: '2026-12-05',
    description: 'Festa da Patroa na Hype House.',
  });
  const b = makeEvent({
    id: 'b',
    title: 'É FESTEJOS DO BRASIL, É FESTA DA PATROA!',
    location: 'Hype House',
    date: '2026-12-05',
    time: '22:00',
    description: 'Festejos do Brasil e Festa da Patroa na Hype House.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
  assert.equal(result[0].location, 'Hype House');
});

test('não junta eventos diferentes do mesmo perfil no mesmo horário', () => {
  const a = makeEvent({
    id: 'a',
    title: 'Márcio Desantt - MPB / Pop',
    location: 'Kanoa Beach Bar Maceió',
    time: '13:30',
    description: 'Show de MPB e Pop com Márcio Desantt',
  });
  const b = makeEvent({
    id: 'b',
    title: 'Fabio Zani no Kanoa Beach Bar',
    location: 'Kanoa Beach Bar Maceió',
    time: '13:30',
    description: 'Show de MPB / POP com Fabio Zani',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 2);
});

test('junta o mesmo evento em posts diferentes do mesmo perfil (Mutum / Só Tem no Brasil)', () => {
  const a = makeEvent({
    id: 'ig-mutum-br-4044824071874563361-0',
    title: 'Tem som novo chegando pra deixar essa festa ainda mais completa',
    date: '2026-12-07T20:00:00',
    time: '20:00',
    location: 'Mutum',
    sourceUsername: 'mutum.br',
    sourceUrl: 'https://www.instagram.com/p/DgiGhAfCE0h/',
    description:
      'Dia 07/12, véspera de feriado, a Mutum ocupa o Carambola Lab com a Só Tem no Brasil. De São Paulo, Pensa Nuvem. Da Bahia, Nate Monaco. De Alagoas, Clariar. Carambola Lab - Jaraguá, Maceió. Ingressos pela Shotgun.',
  });
  const b = makeEvent({
    id: 'ig-mutum-br-4047041845430725140-0',
    title: 'Daqui a pouco a gente se encontra pra viver uma noite daquelas que só fazem sentido',
    date: '2026-12-07T20:00:00',
    time: '20:00',
    location: 'Mutum',
    sourceUsername: 'mutum.br',
    sourceUrl: 'https://www.instagram.com/p/Dgp-x3ECioU/',
    description:
      'É hoje. Daqui a pouco a gente se encontra pra viver uma noite daquelas que só fazem sentido quando acontecem ao vivo: música, pista, encontro e tudo aquilo que só tem no Brasil. Hoje Só Tem no Brasil. 07/12 • 20h. Carambola Lab — Jaraguá • Maceió/AL. Ingressos: Shotgun.',
  });

  const result = dedupeEvents([a, b]);
  assert.equal(result.length, 1);
});

test('não junta noite de rock e noite de vinil do mesmo perfil/local/horário de abertura', () => {
  const rock = makeEvent({
    id: 'rock',
    title: 'cerveja gelada e bons encontros no Lorde',
    date: '2026-12-05T20:00:00',
    time: '20:00',
    location: 'Lorde Nelson',
    sourceUsername: 'lordenelson',
    description:
      'Hoje é noite de rock, cerveja gelada e bons encontros no Lorde. A partir das 20h.',
  });
  const vinil = makeEvent({
    id: 'vinil',
    title: 'Som de Vinil',
    date: '2026-12-05T20:00:00',
    time: '20:00',
    location: 'Lorde Nelson Pub',
    sourceUsername: 'lordenelson',
    description: 'Som de vinil no Lorde Nelson Pub. A casa abre às 20h.',
  });

  const result = dedupeEvents([rock, vinil]);
  assert.equal(result.length, 2);
});

test('não junta show transferido e karaokê do mesmo perfil/local/horário de abertura', () => {
  const show = makeEvent({
    id: 'show',
    title: 'Show transferido para o Lorde Nelson!',
    date: '2026-12-04',
    time: '20:00',
    location: 'Lorde Nelson Pub',
    sourceUsername: 'lordenelson',
    description:
      'Show transferido para o Lorde Nelson! Galera, nesta sexta-feira(04), a Cheiro tocaria no Beco do Rock. Por motivo de programação natalina na região, tivemos que mudar de local. A gente se encontra no Lorde neste sextou.',
  });
  const karaoke = makeEvent({
    id: 'karaoke',
    title: 'Karaokê',
    date: '2026-12-04T20:00:00',
    time: '20:00',
    location: 'Lorde Nelson Pub',
    sourceUsername: 'lordenelson',
    description: 'Noite de karaokê no Lorde Nelson Pub. A casa abre às 20h.',
  });

  const result = dedupeEvents([show, karaoke]);
  assert.equal(result.length, 2);
});

test('une posts do mesmo perfil e horário com nomes diferentes do mesmo local cadastrado', () => {
  const older = makeEvent({
    id: 'ig-rexjazzbar-4046440179907405582-0',
    title: 'ALMA RASTA ESTÁ DE VOLTA!',
    date: '2026-12-20T18:00:00',
    time: '18:00',
    location: 'REX BAR',
    sourceUsername: 'rexjazzbar',
    sourceUrl: 'https://www.instagram.com/p/Dgn1-eYP6cO/',
    description:
      '| ATRAÇÃO CONFIRMADA | @mavibrown_ 🔥 Alma Rasta volta aos palcos na Domingueira do Reggae.',
  });
  const newer = makeEvent({
    id: 'ig-rexjazzbar-4054462319152211615-0',
    title: 'domingo e Rex Jazz Bar',
    category: 'DANCA',
    date: '2026-12-20T18:00:00',
    time: '18:00',
    location: 'Rex Jazz Bar - Jaraguá',
    sourceUsername: 'rexjazzbar',
    sourceUrl: 'https://www.instagram.com/p/DhEV_9wRiaf/',
    description:
      'Reggae, domingo e Rex Jazz Bar. ALMA RASTA, ÍTALO JOHN, MYRRA e MAVI BROWN a partir das 18h.',
  });

  const result = dedupeEvents([older, newer]);

  assert.equal(result.length, 1);
});

test('mantém separados eventos do mesmo perfil e horário em locais distintos sem alias', () => {
  const a = makeEvent({
    id: 'ig-perfilteste-1-0',
    title: 'Noite de reggae',
    date: '2026-12-20T18:00:00',
    time: '18:00',
    location: 'Bar do Centro',
    sourceUsername: 'perfilteste',
    sourceUrl: 'https://www.instagram.com/p/AAA/',
    description: 'Noite de reggae com Alma Rasta.',
  });
  const b = makeEvent({
    id: 'ig-perfilteste-2-0',
    title: 'Noite de reggae',
    date: '2026-12-20T18:00:00',
    time: '18:00',
    location: 'Quiosque da Praia',
    sourceUsername: 'perfilteste',
    sourceUrl: 'https://www.instagram.com/p/BBB/',
    description: 'Noite de reggae com Alma Rasta.',
  });

  assert.equal(dedupeEvents([a, b]).length, 2);
});
