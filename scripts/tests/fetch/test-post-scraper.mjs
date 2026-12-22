import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attributeProfile,
  collectRound,
  detailsInput,
  detectionInput,
} from '../../lib/post-scraper.js';

const SINCE = '2026-12-23T11:45:00.000Z';
const profiles = [
  { username: 'rexjazzbar', name: 'REX BAR', defaultLocation: 'REX BAR' },
  { username: 'artepajucara', name: 'Arte Pajuçara', defaultLocation: 'Centro Cultural Arte Pajuçara' },
];

const post = (id, extra = {}) => ({
  id,
  shortCode: `S${id}`,
  url: `https://www.instagram.com/p/S${id}/`,
  type: 'Image',
  ownerUsername: 'rexjazzbar',
  ownerFullName: 'Rex',
  caption: '',
  timestamp: '2026-12-23T12:30:00.000Z',
  ...extra,
});

/** Actor falso: devolve `basic` na detecção e `details` na busca por URL. */
function fakeActor({ basic = [], details = [] }) {
  const inputs = [];
  const runActorImpl = async ({ input }) => {
    inputs.push(input);
    const result = input.dataDetailLevel === 'basicData' ? basic : details;
    if (result instanceof Error) throw result;
    return result;
  };
  return { inputs, runActorImpl };
}

const collect = (actor, extra = {}) =>
  collectRound({
    token: 't',
    usernames: ['rexjazzbar', 'artepajucara'],
    since: SINCE,
    limit: 3,
    profiles,
    cache: {},
    geminiAvailable: true,
    runActorImpl: actor.runActorImpl,
    ...extra,
  });

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);

test('entrada da detecção pula fixados e usa o modo básico', () => {
  assert.deepEqual(detectionInput({ usernames: ['a'], since: SINCE, limit: 3 }), {
    username: ['a'],
    resultsLimit: 3,
    onlyPostsNewerThan: SINCE,
    skipPinnedPosts: true,
    dataDetailLevel: 'basicData',
  });
  assert.deepEqual(detailsInput(['https://www.instagram.com/p/X/']), {
    username: ['https://www.instagram.com/p/X/'],
    dataDetailLevel: 'detailedData',
  });
});

test('conhecido não gera segunda chamada', async () => {
  const actor = fakeActor({ basic: [post('1', { type: 'Sidecar' })] });
  const result = await collect(actor, { cache: { 1: { method: 'gemini' } } });

  assert.equal(actor.inputs.length, 1);
  assert.equal(result.known, 1);
  assert.deepEqual(result.posts, []);
});

test('imagem nova também é detalhada, para não perder o local marcado', async () => {
  const actor = fakeActor({
    basic: [post('1')],
    details: [post('1', { locationName: 'Sítio Guaruçá' })],
  });
  const result = await collect(actor);

  assert.equal(actor.inputs.length, 2);
  assert.equal(result.posts[0].item.locationName, 'Sítio Guaruçá');
  assert.equal(result.posts[0].profile.username, 'rexjazzbar');
  near(result.costUsd, 0.0015 + 0.0023);
});

test('posts novos são detalhados numa só chamada', async () => {
  const carousel = post('1', { type: 'Sidecar' });
  const collab = post('2', { ownerUsername: 'banda' });
  const actor = fakeActor({
    basic: [carousel, collab, post('3')],
    details: [
      { ...collab, locationName: 'REX BAR' },
      { ...carousel, childPosts: [{ id: 'a' }, { id: 'b' }] },
      post('3'),
    ],
  });
  const result = await collect(actor);

  assert.equal(actor.inputs.length, 2);
  assert.deepEqual(actor.inputs[1].username, [carousel.url, collab.url, post('3').url]);
  assert.deepEqual(
    result.posts.map(({ item, profile }) => [item.id, profile.username]),
    [['1', 'rexjazzbar'], ['2', 'rexjazzbar'], ['3', 'rexjazzbar']],
  );
  assert.equal(result.posts[0].item.childPosts.length, 2);
  assert.equal(result.detailed, 3);
  near(result.costUsd, 3 * 0.0015 + 3 * 0.0023);
});

test('mesmo post devolvido por dois perfis é processado uma vez', async () => {
  const result = await collect(fakeActor({ basic: [post('1'), post('1')], details: [post('1')] }));
  assert.equal(result.posts.length, 1);
  assert.equal(result.rows, 2);
});

test('pendente do Gemini só volta quando há chave', async () => {
  const cache = { 1: { method: 'pending-gemini' } };
  const withKey = await collect(fakeActor({ basic: [post('1')], details: [post('1')] }), { cache });
  const without = await collect(fakeActor({ basic: [post('1')] }), { cache, geminiAvailable: false });

  assert.equal(withKey.posts.length, 1);
  assert.equal(without.posts.length, 0);
  assert.equal(without.known, 1);
});

test('linha de erro conta no custo e não vira post', async () => {
  const result = await collect(fakeActor({ basic: [{ error: 'no_items', inputUrl: 'x' }] }));
  assert.deepEqual(result.posts, []);
  assert.deepEqual(result.failedUrls, []);
  near(result.costUsd, 0.0015);
});

test('detalhe ausente vira falha com o link do post', async () => {
  const result = await collect(fakeActor({ basic: [post('1', { type: 'Sidecar' })] }));
  assert.deepEqual(result.posts, []);
  assert.deepEqual(result.failedUrls, [post('1').url]);
});

test('erro na chamada de detalhe não derruba o lote e segura os posts', async () => {
  const result = await collect(
    fakeActor({ basic: [post('1'), post('2')], details: new Error('falhou') }),
  );
  assert.deepEqual(result.posts, []);
  assert.equal(result.failedUrls.length, 2);
});

test('detalhe de um post não depende dos outros', async () => {
  const result = await collect(fakeActor({ basic: [post('1'), post('2')], details: [post('2')] }));
  assert.deepEqual(result.posts.map(({ item }) => item.id), ['2']);
  assert.equal(result.failedUrls.length, 1);
});

test('limite de uso esgotado no detalhe interrompe o lote', async () => {
  const fatal = Object.assign(new Error('402'), { fatal: true });
  await assert.rejects(
    collect(fakeActor({ basic: [post('1', { type: 'Sidecar' })], details: fatal })),
    /402/,
  );
});

test('erro na detecção é propagado', async () => {
  await assert.rejects(collect(fakeActor({ basic: new Error('fora do ar') })), /fora do ar/);
});

test('colaboração: local, menção única e, sem correspondência, o próprio autor', () => {
  const who = (extra) =>
    attributeProfile(post('1', { ownerUsername: 'banda', ownerFullName: 'Banda X', ...extra }), profiles);

  assert.equal(who({ locationName: 'Rex Bar' }).username, 'rexjazzbar');
  assert.equal(who({ mentions: ['artepajucara', 'outro'] }).username, 'artepajucara');
  assert.equal(who({ caption: 'Hoje no @rexjazzbar.' }).username, 'rexjazzbar');

  assert.equal(
    who({ locationName: 'Maceió, Alagoas, Brasil', mentions: ['rexjazzbar'] }).username,
    'rexjazzbar',
    'cidade não é um local',
  );

  for (const extra of [
    { mentions: ['rexjazzbar', 'artepajucara'] },
    { locationName: 'Bar do Zé', mentions: ['rexjazzbar'] },
    {},
  ]) {
    assert.deepEqual(who(extra), {
      username: 'banda',
      category: 'SHOW',
      name: 'Banda X',
      defaultLocation: 'Banda X',
      defaultAddress: 'Maceió - AL',
      enabled: true,
    });
  }
});

test('post que falhou antes é detalhado pelo link, mesmo fora da busca', async () => {
  const old = post('9', { ownerUsername: 'artepajucara' });
  const actor = fakeActor({ basic: [post('1')], details: [post('1'), old] });
  const result = await collect(actor, { usernames: ['rexjazzbar'], retryUrls: [old.url] });

  assert.deepEqual(actor.inputs[1].username, [post('1').url, old.url]);
  assert.deepEqual(result.posts.map(({ item }) => item.id), ['1', '9']);
  assert.deepEqual([result.retriedUrls, result.failedUrls], [[old.url], []]);

  const again = await collect(fakeActor({}), { retryUrls: [old.url] });
  assert.deepEqual(again.failedUrls, [old.url]);
});

test('nova tentativa não paga por post já resolvido nem por pendente sem chave', async () => {
  const { url } = post('9');
  const run = async (method) => {
    const actor = fakeActor({});
    const result = await collect(actor, {
      retryUrls: [url], cache: { 9: { method, permalink: url } }, geminiAvailable: false,
    });
    assert.equal(actor.inputs.length, 1);
    return result.retriedUrls;
  };
  assert.deepEqual(await run('gemini'), [url]);
  assert.deepEqual(await run('pending-gemini'), [], 'continua na lista');
});
