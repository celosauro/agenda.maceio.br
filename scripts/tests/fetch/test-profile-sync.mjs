import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractAddress,
  inferCategory,
  inferCulturalVenue,
  inferProfileDefaults,
  mergeMetadata,
  mergeProfiles,
  normalizeUsername,
  parseProfileUrls,
} from '../../lib/profile-sync.js';

test('normaliza URLs, @handles e usernames', () => {
  assert.equal(normalizeUsername('https://www.instagram.com/maikaimaceio/'), 'maikaimaceio');
  assert.equal(normalizeUsername('https://instagram.com/DiCordeiro_?hl=pt'), 'dicordeiro_');
  assert.equal(normalizeUsername('@botecolugarnenhum'), 'botecolugarnenhum');
  assert.equal(normalizeUsername('botecodabola77'), 'botecodabola77');
  assert.equal(normalizeUsername('usuário inválido'), '');
});

test('lê a lista markdown, deduplica e ignora linhas inválidas', () => {
  const source = `
https://www.instagram.com/alpha/
@beta
gamma
https://www.instagram.com/alpha
linha inválida
# comentário
  `;

  const { usernames, ignored } = parseProfileUrls(source);

  assert.deepEqual(usernames, ['alpha', 'beta', 'gamma']);
  assert.deepEqual(ignored, ['linha inválida']);
});

test('infere bar/boteco a partir do nome e extrai endereço da bio', () => {
  const details = {
    fullName: '🇸🇦BOTECO DA BOLA 77🇸🇦',
    biography: 'Seu melhor momento é aqui! ⭐️⚽️\n📍Rua Prof. Maria Esther da Costa Barros, 306, Jatiúca',
    businessCategoryName: '',
  };

  const defaults = inferProfileDefaults(details, 'botecodabola77');

  assert.equal(defaults.name, 'BOTECO DA BOLA 77');
  assert.equal(defaults.category, 'BARZINHO');
  assert.equal(defaults.needsReview, false);
  assert.match(defaults.defaultAddress, /Rua Prof\. Maria Esther/);
  assert.match(defaults.defaultAddress, /Maceió - AL$/);
});

test('infere SHOW para boate e mantém endereço com Maceió', () => {
  const details = {
    fullName: 'Hype House | Boate em Maceió',
    biography: 'Todos os momentos, um só Hype.\nR. Barão de Jaraguá, 725 - Jaraguá, Maceió/AL. 📍',
    businessCategoryName: '',
  };

  const defaults = inferProfileDefaults(details, 'hypehousemaceio');

  assert.equal(defaults.name, 'Hype House');
  assert.equal(defaults.category, 'SHOW');
  assert.match(defaults.defaultAddress, /Barão de Jaraguá/);
});

test('cai para Maceió - AL quando a bio não traz endereço', () => {
  const details = {
    fullName: 'DiCordeiro ®️ Gastrobar Ponta Verde',
    biography: '🔥 Cortes nobres na brasa em Maceió!\n📍 Almoço e Jantar na Ponta Verde',
    businessCategoryName: 'Restaurant',
  };

  const defaults = inferProfileDefaults(details, 'dicordeiro_');

  assert.equal(defaults.name, 'DiCordeiro Gastrobar Ponta Verde');
  assert.equal(defaults.category, 'BARZINHO');
  assert.equal(defaults.defaultAddress, 'Maceió - AL');
});

test('infere teatro, exposição e categoria desconhecida', () => {
  assert.equal(inferCategory({ businessCategoryName: 'Theater', biography: '' }).category, 'TEATRO');
  assert.equal(
    inferCategory({ businessCategoryName: 'Museum', biography: 'Nova exposição' }).category,
    'EXPOSICAO',
  );

  const unknown = inferCategory({ fullName: 'Coisa Qualquer', biography: 'Sem palavras-chave' });
  assert.equal(unknown.category, 'SHOW');
  assert.equal(unknown.needsReview, true);
});

test('infere espaço cultural pela categoria, nome e bio', () => {
  assert.equal(inferCulturalVenue({ businessCategoryName: 'Theater' }, 'TEATRO'), true);
  assert.equal(inferCulturalVenue({ businessCategoryName: 'Museum' }, 'EXPOSICAO'), true);
  assert.equal(
    inferCulturalVenue({ fullName: 'Centro Cultural X', biography: '' }, 'SHOW'),
    true,
  );
  assert.equal(inferCulturalVenue({ fullName: 'Orquestra Filarmônica' }, 'SHOW'), true);
  assert.equal(inferCulturalVenue({ fullName: 'Boteco Y', biography: 'Bar e petiscos' }, 'BARZINHO'), false);
});

test('extrai endereço mesmo com emoji colado na rua', () => {
  assert.equal(
    extractAddress({ biography: '📍Rua das Flores, 10' }),
    'Rua das Flores, 10 - Maceió - AL',
  );
});

test('mescla novos perfis preservando ajustes manuais', () => {
  const existing = [
    {
      username: 'old',
      category: 'TEATRO',
      name: 'Old',
      defaultLocation: 'Old',
      defaultAddress: 'Rua A',
      enabled: true,
      maxPosts: 3,
    },
  ];

  const detailsByUsername = {
    newone: {
      fullName: 'Novo Bar',
      biography: 'Rua B, 10',
      businessCategoryName: 'Bar',
    },
  };

  const result = mergeProfiles({
    existing,
    detailsByUsername,
    sourceUsernames: ['old', 'newone'],
  });

  assert.equal(result.profiles.length, 2);
  assert.deepEqual(result.added, ['newone']);

  const old = result.profiles.find((profile) => profile.username === 'old');
  assert.equal(old.category, 'TEATRO');
  assert.equal(old.maxPosts, 3);

  const added = result.profiles.find((profile) => profile.username === 'newone');
  assert.equal(added.category, 'BARZINHO');
  assert.equal(added.culturalVenue, false);
  assert.equal(added.enabled, true);
  assert.equal(added.scrapeStories, false);
  assert.equal(added.maxPosts, 3);
  assert.equal(added.autoAdded, true);
  assert.match(added.addedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test('política aditiva mantém perfis fora da lista', () => {
  const result = mergeProfiles({
    existing: [{ username: 'old', enabled: true }],
    detailsByUsername: {},
    sourceUsernames: ['newone'],
  });

  assert.equal(result.profiles.find((profile) => profile.username === 'old').enabled, true);
  assert.deepEqual(result.pruned, []);
});

test('--prune desativa sem apagar perfis fora da lista', () => {
  const result = mergeProfiles({
    existing: [{ username: 'old', enabled: true }],
    detailsByUsername: {},
    sourceUsernames: ['newone'],
    options: { prune: true },
  });

  assert.equal(result.profiles.length, 2);
  assert.equal(result.profiles.find((profile) => profile.username === 'old').enabled, false);
  assert.deepEqual(result.pruned, ['old']);
});

test('respeita o limite de novos perfis por execução', () => {
  const result = mergeProfiles({
    existing: [],
    detailsByUsername: {},
    sourceUsernames: ['a', 'b'],
    options: { maxNewPerRun: 1 },
  });

  assert.deepEqual(result.added, ['a']);
  assert.deepEqual(result.skippedNew, ['b']);
});

test('aborta quando o total de perfis passa do limite', () => {
  assert.throws(
    () =>
      mergeProfiles({
        existing: [{ username: 'x' }],
        detailsByUsername: {},
        sourceUsernames: ['y'],
        options: { maxProfiles: 1 },
      }),
    /Limite de 1 perfis excedido/,
  );
});

test('adiciona perfil sem detalhes com padrões e aviso', () => {
  const result = mergeProfiles({
    existing: [],
    detailsByUsername: {},
    sourceUsernames: ['ghost'],
  });

  const profile = result.profiles[0];
  assert.equal(profile.name, 'ghost');
  assert.equal(profile.category, 'SHOW');
  assert.equal(profile.culturalVenue, false);
  assert.equal(profile.needsReview, true);
  assert.match(result.warnings[0], /detalhes não encontrados/);
});

test('deduplica usernames com diferença de caixa', () => {
  const result = mergeProfiles({
    existing: [{ username: 'Old' }],
    detailsByUsername: {},
    sourceUsernames: ['old', 'new', 'NEW'],
  });

  assert.equal(result.profiles.filter((profile) => profile.username.toLowerCase() === 'old').length, 1);
  assert.deepEqual(result.added, ['new']);
});

test('mescla metadados sem guardar URLs de CDN', () => {
  const existing = {
    old: { fullName: 'Old', lastSyncedAt: '2026-01-01T00:00:00.000Z' },
  };

  const details = {
    newone: {
      fullName: 'Novo',
      biography: 'bio',
      followersCount: 10,
      followsCount: 2,
      postsCount: 3,
      verified: true,
      private: false,
      businessCategoryName: 'Bar',
      url: 'https://www.instagram.com/newone',
      profilePicUrl: 'https://scontent.cdninstagram.com/expirado.jpg',
    },
  };

  const merged = mergeMetadata(existing, details, { now: '2026-12-01T00:00:00.000Z' });

  assert.equal(merged.old.fullName, 'Old');
  assert.equal(merged.newone.followersCount, 10);
  assert.equal(merged.newone.lastSyncedAt, '2026-12-01T00:00:00.000Z');
  assert.equal('profilePicUrl' in merged.newone, false);
});

test('infere perfil gospel sem confundir ministério público nem endereço', () => {
  for (const details of [
    { businessCategoryName: 'Church', fullName: 'PIB Maceió' },
    { fullName: 'Festival Gospel MCZ' },
    { fullName: 'Igreja Batista do Farol' },
    { fullName: 'Shalom', biography: 'Comunidade Católica' },
    { fullName: 'Tronos', biography: 'Ministério de louvor' },
    { fullName: 'Luau com Cristo', biography: 'Luau com Cristo Festival' },
    { fullName: 'Vem pra Cristo • Evento Católico' },
  ]) {
    assert.equal(inferCategory(details).category, 'GOSPEL', JSON.stringify(details));
  }
  assert.notEqual(inferCategory({ fullName: 'Ministério da Cultura' }).category, 'GOSPEL');
  assert.equal(
    inferCategory({ fullName: 'Bar do Zé', biography: 'Em frente à igreja' }).category,
    'BARZINHO',
  );
});
