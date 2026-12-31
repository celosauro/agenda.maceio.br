import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectCategory,
  extractDate,
  extractPrice,
  extractTime,
  parseCaption,
} from '../../lib/caption-parser.js';
import { isChurchLocation } from '../../lib/church-location.js';
import { carryMergedIds, dedupeEvents, pruneEvents } from '../../lib/normalize.js';

const maikai = {
  username: 'maikaimaceio',
  category: 'BARZINHO',
  name: 'Maikai Maceió',
  defaultLocation: 'Maikai',
  defaultAddress: 'Av. Eng. Paulo Brandão Nogueira - Jatiúca, Maceió - AL',
};

const boteco = {
  username: 'botecolugarnenhum',
  category: 'BARZINHO',
  name: 'Boteco Lugar Nenhum',
  defaultLocation: 'Boteco Lugar Nenhum',
  defaultAddress: 'Maceió - AL',
};

test('extrai data relativa, horário, título e categoria de um post do Maikai', () => {
  const result = parseCaption(
    {
      id: '4039952374576925771',
      timestamp: '2026-11-27T22:52:02.000Z',
      locationName: 'MAIKAI',
      url: 'https://www.instagram.com/p/DU8gy3aDjzz/',
      caption:
        'SEXTOU NO MAIKAI! 🎶\n\nO sábado é de pagode, forró e muita resenha no Tooomaaa! Hoje às 21h tem...',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 1);

  const event = result.events[0];
  assert.equal(event.date, '2026-11-27T21:00:00');
  assert.equal(event.time, '21:00');
  assert.equal(event.category, 'PAGODE');
  assert.equal(event.location, 'MAIKAI');
  assert.match(event.title, /^SEXTOU NO MAIKAI/);
  assert.equal(event.price, null);
  assert.equal(event.priceNote, 'Consulte');
});

test('resolve "Domingooo" para o próximo domingo', () => {
  const result = parseCaption(
    {
      id: '4040375386230865848',
      timestamp: '2026-11-28T12:51:43.000Z',
      locationName: 'Boteco Lugar Nenhum',
      caption:
        'Domingooo é aquela delícia de dia onde eu tenho um PAGODINHO e um SAMBA RAIZ',
    },
    boteco,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].date, '2026-11-29');
  assert.equal(result.events[0].category, 'PAGODE');
  assert.match(result.events[0].title, /^Domingooo/);
});

test('marca como needsGemini quando não encontra data', () => {
  const result = parseCaption(
    {
      id: '4037749596773377313',
      timestamp: '2026-11-24T21:56:29.000Z',
      locationName: 'MAIKAI',
      caption:
        '10 dias pro clima da Varandinha do Maikai, especial demais com @diggoficial, @cantor',
    },
    maikai,
  );

  assert.equal(result.needsGemini, true);
  assert.equal(result.reason, 'missing-date');
});

test('extrai data explícita, horário, preço e categoria de um show', () => {
  const result = parseCaption(
    {
      id: 'teatro-1',
      timestamp: '2026-11-24T12:00:00.000Z',
      caption:
        'Sexta, 28/11, às 20h30, show com Banda X no Teatro Deodoro. Ingressos R$ 40.',
    },
    { ...maikai, category: 'SHOW' },
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-11-28T20:30:00');
  assert.equal(event.time, '20:30');
  assert.equal(event.price, 40);
  // O Teatro Deodoro é o espaço: um show com banda continua sendo show.
  assert.equal(event.category, 'SHOW');
  assert.match(event.title, /Banda X/);
});

test('"espetáculo" na divulgação de show musical não vira Teatro', () => {
  const elporteno = {
    username: 'elportenopub',
    category: 'BARZINHO',
    name: 'El Porteño Pub',
    defaultLocation: 'El Porteño Pub',
    defaultAddress: 'Maceió - AL',
  };

  const result = parseCaption(
    {
      id: 'royal-garden',
      timestamp: '2026-12-03T12:00:00.000Z',
      caption:
        'Prepare-se para a ROYAL GARDEN!\n\n' +
        'Uma banda que chega trazendo uma proposta musical diferenciada, passeando por Pop, Rock e Indie.\n\n' +
        'A banda chega a Maceió para apresentar esse espetáculo em uma nova etapa da sua trajetória.\n\n' +
        '📍 El Portenho Pub\n📅 11 de dezembro\n⏰ A partir das 20h',
    },
    elporteno,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events[0].category, 'BARZINHO');
});

test('"peça" (verbo pedir) não vira Teatro', () => {
  assert.equal(
    detectCategory('nao perca tempo e ja peca as suas tortas para a familia', 'BARZINHO'),
    'BARZINHO',
  );
  assert.equal(detectCategory('peca de teatro no teatro deodoro', 'SHOW'), 'TEATRO');
  assert.equal(detectCategory('espetaculo teatral as 20h', 'SHOW'), 'TEATRO');
});

test('exposição e show no Teatro X não herdam a categoria do espaço', () => {
  assert.equal(
    detectCategory('exposicao una na galeria do teatro deodoro', 'SHOW'),
    'EXPOSICAO',
  );
  assert.equal(
    detectCategory('show da banda x ao vivo no teatro gustavo leite', 'SHOW'),
    'SHOW',
  );
});

test('não coleta post de encomenda como evento', () => {
  const result = parseCaption(
    {
      id: 'encomenda-natal',
      timestamp: '2026-12-07T12:00:00.000Z',
      caption:
        'Atenção : últimas dias para a sua encomenda de Natal e ano novo ! ' +
        'A sua ceia precisa ter uma torta ou bolo da amor e sabor. ' +
        'Não perca tempo e já peça as suas tortas para se deliciar com a família dia 24,25 - 31 e 01. ' +
        'Clica no link da bio e vai no número do whats, estamos te aguardando !!!',
    },
    { ...maikai, category: 'BARZINHO' },
  );

  assert.equal(result.events.length, 0);
  assert.equal(result.needsGemini, false);
  assert.equal(result.reason, 'commerce-post');
});

test('não coleta promoção de cardápio como evento', () => {
  const result = parseCaption(
    {
      id: 'espetinho',
      timestamp: '2026-12-04T12:00:00.000Z',
      caption:
        'Sextou com cerveja gelada e aquele espetinho de moela que não pode faltar! 🍻\n\n' +
        'No Escritório Botequim, nossa moela combina perfeitamente com a cerveja de sexta-feira.\n' +
        'Chame os amigos, escolha sua cerveja e peça nosso espetinho de moela para completar a noite.\n' +
        'Sexta-feira combina com Escritório Botequim!',
    },
    { ...maikai, category: 'BARZINHO' },
  );

  assert.equal(result.events.length, 0);
  assert.equal(result.reason, 'commerce-post');
});

test('post com cardápio e atração continua sendo evento', () => {
  const result = parseCaption(
    {
      id: 'combo-show',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption:
        'Sexta tem show com Banda X às 21h! E já sabe: peça o seu combo no balcão. Ingressos R$ 30.',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].date, '2026-11-27T21:00:00');
});

test('reconhece entrada franca e exposição', () => {
  const result = parseCaption(
    {
      id: 'expo-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Entrada franca, dia 05/12 às 19h, exposição no Centro Cultural.',
    },
    { ...maikai, category: 'SHOW' },
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-12-05T19:00:00');
  assert.equal(event.category, 'EXPOSICAO');
  assert.equal(event.price, null);
  assert.equal(event.priceNote, null);
});

test('usa o menor lote e cria priceNote', () => {
  const result = parseCaption(
    {
      id: 'lotes-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Show dia 12/12 às 21h. Lote 1 R$ 30, lote 2 R$ 40.',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.price, 30);
  assert.match(event.priceNote, /^A partir de/);
});

test('pede Gemini quando a legenda só aponta para o flyer', () => {
  const result = parseCaption(
    {
      id: 'flyer-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Confira a programação no flyer!',
    },
    maikai,
  );

  assert.equal(result.needsGemini, true);
  assert.equal(result.reason, 'missing-date');
});

test('ignora saudação sem evento', () => {
  const result = parseCaption(
    {
      id: 'greeting-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Bom dia!',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 0);
  assert.equal(result.reason, 'no-event-signal');
});

test('helpers de data, horário, preço e categoria', () => {
  assert.equal(extractDate('dia 05/12', '2026-11-30')?.date, '2026-12-05');
  assert.equal(extractTime('sexta as 21h30') , '21:30');
  assert.deepEqual(extractPrice('entrada franca'), { price: null, priceNote: null });
  assert.equal(detectCategory('peca de teatro', 'SHOW'), 'TEATRO');
});

test('deduplica mantendo o evento mais completo', () => {
  const events = [
    {
      id: 'a',
      title: 'Show X',
      date: '2026-12-01T20:00:00',
      location: 'Local',
      description: 'Descrição completa do evento',
      time: '20:00',
      price: 30,
      address: 'Rua 1',
      thumbnail: '/images/instagram/a.jpg',
    },
    {
      id: 'b',
      title: 'Show X',
      date: '2026-12-01',
      location: 'Local',
      description: '',
      time: null,
      price: null,
      address: '',
      thumbnail: '',
    },
  ];

  const deduped = dedupeEvents(events);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, 'a');
});

test('dedupe guarda os ids absorvidos, inclusive em merges encadeados', () => {
  const show = {
    title: 'Noite da Rainha',
    date: '2026-12-19',
    location: 'Boteco do Cervejeiro',
    description: 'Noite da Rainha com Raquel dos Teclados',
  };

  const [first] = dedupeEvents([{ ...show, id: 'antigo' }, { ...show, id: 'novo', time: '20:00' }]);
  assert.equal(first.id, 'novo');
  assert.deepEqual(first.mergedIds, ['antigo']);

  const [second] = dedupeEvents([first, { ...show, id: 'mais-novo', time: '20:00', price: 42, address: 'Rua 1' }]);
  assert.equal(second.id, 'mais-novo');
  assert.deepEqual([...second.mergedIds].sort(), ['antigo', 'novo']);
});

test('dedupe não cria mergedIds sem fusão nem aponta o evento para si', () => {
  const event = { id: 'a', title: 'Show X', date: '2026-12-01', location: 'Local' };

  assert.equal('mergedIds' in dedupeEvents([event])[0], false);
  assert.equal('mergedIds' in dedupeEvents([event, { ...event }])[0], false);
});

test('reprocessar um post preserva os ids absorvidos pelo evento', () => {
  const replaced = [{ id: 'a', mergedIds: ['antigo'] }, { id: 'b' }];
  const fresh = carryMergedIds(replaced, [{ id: 'a', title: 'A' }, { id: 'c', title: 'C' }]);

  assert.deepEqual(fresh, [{ id: 'a', title: 'A', mergedIds: ['antigo'] }, { id: 'c', title: 'C' }]);
});

test('remove eventos antigos', () => {
  const pruned = pruneEvents(
    [{ date: '2099-01-01' }, { date: '2000-01-01' }],
    2,
  );
  assert.equal(pruned.length, 1);
  assert.equal(pruned[0].date, '2099-01-01');
});

test('mantém título com dia da semana e extrai o local da linha com 📍', () => {
  const choro = {
    username: 'rodadechorodealagoas',
    category: 'SHOW',
    name: 'Roda de Choro de Alagoas',
    defaultLocation: 'rodadechorodealagoas',
    defaultAddress: 'Maceió - AL',
  };

  const result = parseCaption(
    {
      id: '4046814471038099926',
      timestamp: '2026-12-07T10:04:59.000Z',
      url: 'https://www.instagram.com/p/DgpLFIKIuHW/',
      caption:
        '☀️🎶 DOMINGO TEM CHORO NA PRAÇA!\n\n' +
        'No dia 13 de dezembro, a Roda de Choro de Alagoas convida você para uma manhã especial de música, alegria e celebração da cultura brasileira!\n\n' +
        '📅 Domingo, 13 de dezembro\n⏰ Das 9h às 12h\n📍 Praça das Aroeiras – Ponta Verde, Maceió.\n\n' +
        '#RodaDeChoroDeAlagoas #ChoroNaPraça',
    },
    choro,
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-12-13T09:00:00');
  assert.equal(event.time, '09:00');
  assert.equal(event.location, 'Praça das Aroeiras – Ponta Verde, Maceió');
  assert.match(event.title, /^DOMINGO TEM CHORO NA PRAÇA/);
});


test('detecta Natal quando o tema natalino é forte', () => {
  for (const text of [
    'cantata de natal na catedral',
    'coral natalino no parque',
    'missa do galo na matriz',
    'chegada do papai noel no shopping',
    'auto de natal no teatro deodoro',
    'natal das luzes na orla',
    'encontro natalino da comunidade',
    'baile nao: acendimento da arvore de natal',
  ]) {
    assert.equal(detectCategory(text, 'SHOW'), 'NATAL', text);
  }
});

test('não trata como Natal o especial de bar, o show e a venda', () => {
  assert.equal(detectCategory('domingao especial de natal no boteco', 'BARZINHO'), 'BARZINHO');
  assert.equal(detectCategory('show de natal com samba ao vivo', 'BARZINHO'), 'SAMBA');
  assert.equal(detectCategory('ultimos dias para a sua encomenda de natal', 'BARZINHO'), 'BARZINHO');
  assert.equal(detectCategory('cardapio da festa de natal', 'BARZINHO'), 'BARZINHO');
  assert.equal(detectCategory('apresentacao do coral. proximo do natal tem mais', 'SHOW'), 'SHOW');
});

test('29/02 sem ano vai para o próximo ano bissexto ou é ignorado', () => {
  assert.equal(extractDate('dia 29/02', '2027-12-19')?.date, '2028-02-29');
  assert.equal(extractDate('29/02', '2026-02-20'), null);
});

const POST_DATE = '2026-12-07T12:00:00.000Z';
const casaDeShow = {
  username: 'casa',
  category: 'SHOW',
  defaultLocation: 'Casa de Show',
  defaultAddress: 'Maceió - AL',
};
const igreja = {
  username: 'igreja',
  category: 'GOSPEL',
  defaultLocation: 'Igreja Batista do Farol',
  defaultAddress: 'Maceió - AL',
};

function parsePost(caption, profile) {
  return parseCaption({ id: 'gospel', timestamp: POST_DATE, caption }, profile);
}

test('detecta Gospel em música cristã evangélica e católica e em grandes encontros', () => {
  for (const text of [
    'festival massayo gospel na orla',
    'samba gospel no jaragua',
    'noite de louvor com convidados',
    'worship night',
    'louvor e adoracao na praia',
    'marcha para jesus 2027',
    'luau com cristo no estacionamento',
    'show de musica catolica',
    'congresso de jovens cristaos',
    'encontro da renovacao carismatica',
  ]) {
    assert.equal(detectCategory(text, 'SHOW'), 'GOSPEL', text);
  }
});

test('não trata como Gospel a menção religiosa de passagem', () => {
  assert.equal(detectCategory('gracas a deus sextou no boteco', 'BARZINHO'), 'BARZINHO');
  assert.equal(detectCategory('show na praca da igreja', 'SHOW'), 'SHOW');
  assert.equal(detectCategory('samba de sao jorge', 'SHOW'), 'SAMBA');
  assert.equal(detectCategory('noite de blues, soul e gospel', 'BARZINHO'), 'BARZINHO');
  assert.equal(detectCategory('show de cristiano e cristina', 'SHOW'), 'SHOW');
});

test('perfil gospel mantém a categoria, e Natal continua vencendo fora de igreja', () => {
  assert.equal(detectCategory('festival de verao com teatro e danca', 'GOSPEL'), 'GOSPEL');
  assert.equal(detectCategory('cantata de natal gospel no parque', 'SHOW'), 'NATAL');
});

test('evento dentro de igreja é sempre Gospel', () => {
  for (const caption of [
    'Roda de samba especial\nSábado, 12/12, às 19h\n📍 Igreja Nossa Senhora Mãe do Povo, Jaraguá',
    'Cantata de Natal\nSábado, 12/12, às 19h\n📍 Catedral Metropolitana de Maceió',
    'Baile de forró com aula de dança\nSábado, 12/12, às 19h\n📍 Salão da Igreja São José',
  ]) {
    const [event] = parsePost(caption, casaDeShow).events;
    assert.equal(event.category, 'GOSPEL', caption);
    assert.deepEqual(event.danceStyles, []);
    assert.equal(event.danceFormat, null);
  }

  const [outside] = parsePost(
    'Roda de samba especial\nSábado, 12/12, às 19h\n📍 Praça da Igreja, Jaraguá',
    casaDeShow,
  ).events;
  assert.equal(outside.category, 'SAMBA');
});

test('culto e missa de rotina não viram evento em perfil gospel', () => {
  for (const caption of [
    'Culto da Família\nDomingo, 13/12, às 18h\nLouvor e adoração com a nossa igreja',
    'Santa Missa\nDomingo, 13/12, às 19h',
    'Grupo de oração\nTerça, 15/12, às 19h30',
  ]) {
    const result = parsePost(caption, igreja);
    assert.equal(result.events.length, 0, caption);
    assert.equal(result.needsGemini, false, caption);
    assert.equal(result.reason, 'routine-worship', caption);
  }
});

test('mantém show, congresso e missa do galo de perfil gospel', () => {
  for (const caption of [
    'Conferência Ecoar\nSábado, 12/12, às 19h30\nCultos com convidados. Faça seu pedido de oração',
    'Show de encerramento após a missa\nSábado, 12/12, às 20h',
    'Missa do Galo\nQuinta, 24/12, às 22h',
  ]) {
    const result = parsePost(caption, igreja);
    assert.equal(result.events.length, 1, caption);
    assert.equal(result.events[0].category, 'GOSPEL', caption);
  }

  assert.notEqual(
    parsePost('Missa em ação de graças\nDomingo, 13/12, às 19h', casaDeShow).reason,
    'routine-worship',
  );
});

test('encontro semanal na igreja não vira evento em perfil gospel', () => {
  for (const caption of [
    'Quintas Proféticas\nQuinta, 10/12, às 19h30\nProfetizando 2027',
    'Quarta da Vitória\nDia 09/12, às 19h\nToda quarta na nossa igreja',
    'Encontro com Deus\nDia 13/12, às 18h\nTodos os domingos com a família',
  ]) {
    const result = parsePost(caption, igreja);
    assert.equal(result.events.length, 0, caption);
    assert.equal(result.needsGemini, false, caption);
    assert.equal(result.reason, 'routine-worship', caption);
  }
});

test('repetição semanal não derruba grande encontro nem evento fora da igreja', () => {
  for (const caption of [
    'Conferência Ecoar\nSábado, 12/12, às 19h30\nEnsaios todas as quintas',
    'Acampamento de Jovens\nSábado, 12/12, às 8h\nInscrições todos os domingos',
    'Cantata de Natal\nSábado, 12/12, às 19h\nEnsaios às quintas',
    'Quinta Profética especial de aniversário\nQuinta, 10/12, às 19h30',
    'Quintas de Adoração\nQuinta, 10/12, às 19h30\n📍 Praça Multieventos',
  ]) {
    assert.equal(parsePost(caption, igreja).events.length, 1, caption);
  }

  assert.equal(
    parsePost('Quintas do Forró\nQuinta, 10/12, às 20h', casaDeShow).events.length,
    1,
  );
});

test('reconhece igreja só quando o local é a própria igreja', () => {
  for (const location of [
    'Igreja Nossa Senhora Mãe do Povo, Jaraguá',
    'Primeira Igreja Batista de Maceió',
    '1ª Igreja Batista',
    'Paróquia São Pedro',
    'Catedral Metropolitana',
    'Santuário Virgem dos Pobres',
    'Auditório da Igreja Batista',
    'Salão Paroquial',
    'PIB Maceió',
    'Assembleia de Deus',
  ]) {
    assert.equal(isChurchLocation(location), true, location);
  }
  for (const location of [
    '',
    null,
    'Praça da Igreja',
    'Rua da Matriz, 10',
    'Em frente à Igreja São José',
    'Bar da Capela',
    'Capela - AL',
    'Templo da Cerveja',
    'Teatro Deodoro',
  ]) {
    assert.equal(isChurchLocation(location), false, String(location));
  }
});
