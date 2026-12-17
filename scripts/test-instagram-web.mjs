/**
 * Testes da PoC builtin: cliente web, mapper e corte de janela local.
 * Roda isolado do npm test atual: node --test scripts/test-instagram-web.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildProfileInfoUrl,
  buildRequestHeaders,
  checkSession,
  classifyHttpError,
  fetchProfileJson,
  fetchProfiles,
  IG_APP_ID,
  isRateLimitError,
  isSessionError,
  isTransientError,
  nextRequestDelayMs,
} from './lib/instagram-web-client.js';
import {
  mapTimelineNodeToItem,
  mapUserToPostItems,
  mapUserToProfileDetails,
} from './lib/instagram-web-mapper.js';
import { filterItemsByWindow, windowToCutoffDate } from './lib/collection-cutoff.js';
import { collectMediaSlides } from './lib/instagram-media.js';
import { compareItemSets } from './compare-providers.mjs';

const SESSION = 'test-session-id';
const USERNAME = 'maikaimaceio';

function jsonResponse(body, status = 200, contentType = 'application/json') {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': contentType },
  });
}

function htmlResponse(status = 200) {
  return new Response('<html><body>login</body></html>', {
    status,
    headers: { 'Content-Type': 'text/html' },
  });
}

function createFetchMock(routes) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    for (const route of routes) {
      const response = await route(url, options);
      if (response) return response;
    }
    throw new Error(`Chamada inesperada: ${options.method || 'GET'} ${url}`);
  };
  return { fetchImpl, calls };
}

// ---------------------------------------------------------------------------
// Fixtures no formato real do web_profile_info
// ---------------------------------------------------------------------------

const IMAGE_NODE = {
  id: '3489123456789012345',
  shortcode: 'Cabc123',
  __typename: 'GraphImage',
  is_video: false,
  display_url: 'https://scontent.example/capa.jpg',
  thumbnail_src: 'https://scontent.example/capa-thumb.jpg',
  taken_at_timestamp: 1765000000,
  edge_media_to_caption: { edges: [{ node: { text: 'SEXTOU! Hoje às 21h 🎶' } }] },
  owner: { id: '111', username: USERNAME, full_name: 'Maikai Maceió' },
  location: { name: 'Maikai Show Bar' },
};

const SIDECAR_NODE = {
  id: '3489123456789099999',
  shortcode: 'Cdef456',
  __typename: 'GraphSidecar',
  is_video: false,
  display_url: 'https://scontent.example/sidecar-capa.jpg',
  taken_at_timestamp: 1765003600,
  edge_media_to_caption: { edges: [{ node: { text: 'Programação da semana' } }] },
  owner: { id: '111', username: USERNAME, full_name: 'Maikai Maceió' },
  edge_sidecar_to_children: {
    edges: [
      {
        node: {
          id: 'child-1',
          shortcode: 'Cchild1',
          __typename: 'GraphImage',
          is_video: false,
          display_url: 'https://scontent.example/slide1.jpg',
        },
      },
      {
        node: {
          id: 'child-2',
          shortcode: 'Cchild2',
          __typename: 'GraphVideo',
          is_video: true,
          display_url: 'https://scontent.example/slide2.jpg',
        },
      },
      {
        node: {
          id: 'child-3',
          shortcode: 'Cchild3',
          __typename: 'GraphImage',
          is_video: false,
          display_url: 'https://scontent.example/slide3.jpg',
        },
      },
    ],
  },
};

const VIDEO_NODE = {
  id: '3489123456789077777',
  shortcode: 'Cghi789',
  __typename: 'GraphVideo',
  is_video: true,
  display_url: 'https://scontent.example/reel-capa.jpg',
  taken_at_timestamp: 1764990000,
  edge_media_to_caption: { edges: [] },
  owner: { id: '111', username: USERNAME, full_name: 'Maikai Maceió' },
};

const USER_FIXTURE = {
  id: '111',
  username: USERNAME,
  full_name: 'Maikai Maceió',
  biography: '📍 Av. Eng. Paulo Brandão Nogueira, 540 - Jatiúca\nShow bar',
  is_verified: true,
  is_private: false,
  business_category_name: 'Bar',
  edge_followed_by: { count: 25000 },
  edge_follow: { count: 300 },
  edge_owner_to_timeline_media: {
    count: 1200,
    edges: [{ node: IMAGE_NODE }, { node: SIDECAR_NODE }],
  },
  edge_felix_video_timeline: {
    edges: [{ node: VIDEO_NODE }],
  },
};

function profilePayload(user = USER_FIXTURE) {
  return { data: { user }, status: 'ok' };
}

// ---------------------------------------------------------------------------
// Cliente: headers, URL e classificação de erros
// ---------------------------------------------------------------------------

test('headers incluem x-ig-app-id e cookie de sessão', () => {
  const headers = buildRequestHeaders(SESSION);
  assert.equal(headers['x-ig-app-id'], IG_APP_ID);
  assert.equal(headers.Cookie, `sessionid=${SESSION}`);
  assert.match(headers['User-Agent'], /Mozilla/);
  assert.equal(headers.Referer, 'https://www.instagram.com/');
});

test('URL do web_profile_info codifica o username', () => {
  const url = buildProfileInfoUrl('a.b');
  assert.match(url, /web_profile_info\/?\?username=a\.b/);
});

test('401/403 são erro de sessão (fatal)', () => {
  for (const status of [401, 403]) {
    const error = classifyHttpError(status, '');
    assert.equal(isSessionError(error), true);
  }
});

test('400 com login no corpo é erro de sessão', () => {
  const error = classifyHttpError(400, '{"message": "login_required"}');
  assert.equal(isSessionError(error), true);
});

test('429 é rate limit e não erro de sessão', () => {
  const error = classifyHttpError(429, 'slow down');
  assert.equal(isRateLimitError(error), true);
  assert.equal(isSessionError(error), false);
});

test('404 é erro comum (perfil inexistente), não sessão', () => {
  const error = classifyHttpError(404, 'not found');
  assert.equal(isSessionError(error), false);
  assert.equal(error.status, 404);
});

test('erros transitórios reconhecidos', () => {
  assert.equal(isTransientError({ status: 503 }), true);
  assert.equal(isTransientError({ name: 'TimeoutError' }), true);
  assert.equal(isTransientError({ message: 'fetch failed' }), true);
  assert.equal(isTransientError({ status: 404 }), false);
});

test('jitter fica dentro da faixa configurada', () => {
  assert.equal(nextRequestDelayMs([5000, 15000], () => 0), 5000);
  assert.equal(nextRequestDelayMs([5000, 15000], () => 1), 15000);
  assert.equal(nextRequestDelayMs([5000, 15000], () => 0.5), 10000);
});

// ---------------------------------------------------------------------------
// Cliente: fetchProfileJson com mock
// ---------------------------------------------------------------------------

test('fetchProfileJson devolve o payload e usa os headers corretos', async () => {
  const { fetchImpl, calls } = createFetchMock([
    (url) => (url.includes('web_profile_info') ? jsonResponse(profilePayload()) : null),
  ]);

  const payload = await fetchProfileJson(USERNAME, { sessionId: SESSION, fetchImpl });
  assert.equal(payload.data.user.username, USERNAME);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers['x-ig-app-id'], IG_APP_ID);
  assert.equal(calls[0].options.headers.Cookie, `sessionid=${SESSION}`);
});

test('resposta HTML (login wall) é erro de sessão fatal', async () => {
  const { fetchImpl } = createFetchMock([() => htmlResponse()]);

  await assert.rejects(
    fetchProfileJson(USERNAME, { sessionId: SESSION, fetchImpl }),
    (error) => isSessionError(error),
  );
});

test('status "fail" no JSON é erro de sessão', async () => {
  const { fetchImpl } = createFetchMock([
    () => jsonResponse({ status: 'fail', message: 'login_required' }),
  ]);

  await assert.rejects(
    fetchProfileJson(USERNAME, { sessionId: SESSION, fetchImpl }),
    (error) => isSessionError(error),
  );
});

test('429 retenta com backoff e depois sucede', async () => {
  const sleeps = [];
  let attempt = 0;
  const { fetchImpl } = createFetchMock([
    () => {
      attempt += 1;
      return attempt === 1 ? jsonResponse({ message: 'rate' }, 429) : jsonResponse(profilePayload());
    },
  ]);

  const payload = await fetchProfileJson(USERNAME, {
    sessionId: SESSION,
    fetchImpl,
    sleepFn: async (ms) => sleeps.push(ms),
    retryDelaysMs: [10, 20],
  });

  assert.equal(payload.data.user.username, USERNAME);
  assert.deepEqual(sleeps, [10]);
});

test('erro de sessão não é retentado', async () => {
  const sleeps = [];
  let calls = 0;
  const { fetchImpl } = createFetchMock([
    () => {
      calls += 1;
      return jsonResponse({ message: 'checkpoint_required' }, 403);
    },
  ]);

  await assert.rejects(
    fetchProfileJson(USERNAME, {
      sessionId: SESSION,
      fetchImpl,
      sleepFn: async (ms) => sleeps.push(ms),
      retryDelaysMs: [10, 20],
    }),
    (error) => isSessionError(error),
  );
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);
});

test('sessão ausente falha cedo', async () => {
  await assert.rejects(
    fetchProfileJson(USERNAME, { sessionId: '', fetchImpl: async () => jsonResponse({}) }),
    (error) => isSessionError(error),
  );
});

// ---------------------------------------------------------------------------
// Cliente: fetchProfiles (lote) e checkSession
// ---------------------------------------------------------------------------

test('fetchProfiles percorre perfis com jitter e isola falha por perfil', async () => {
  const sleeps = [];
  const { fetchImpl, calls } = createFetchMock([
    (url) => {
      if (url.includes('username=ok1')) return jsonResponse(profilePayload({ ...USER_FIXTURE, username: 'ok1' }));
      if (url.includes('username=fail')) return jsonResponse({ message: 'not found' }, 404);
      if (url.includes('username=ok2')) return jsonResponse(profilePayload({ ...USER_FIXTURE, username: 'ok2' }));
      return null;
    },
  ]);

  const { usersByUsername, errors } = await fetchProfiles(['ok1', 'fail', 'ok2'], {
    sessionId: SESSION,
    fetchImpl,
    sleepFn: async (ms) => sleeps.push(ms),
    delayRangeMs: [100, 200],
    randomFn: () => 0,
    retryDelaysMs: [],
  });

  assert.deepEqual(Object.keys(usersByUsername), ['ok1', 'ok2']);
  assert.equal(errors.fail.status, 404);
  assert.equal(calls.length, 3);
  // Jitter entre perfis (2 pausas para 3 perfis), nunca antes do primeiro.
  assert.deepEqual(sleeps, [100, 100]);
});

test('fetchProfiles interrompe tudo em erro de sessão', async () => {
  const { fetchImpl, calls } = createFetchMock([
    (url) => {
      if (url.includes('username=ok1')) return jsonResponse(profilePayload());
      return jsonResponse({ message: 'checkpoint' }, 403);
    },
  ]);

  await assert.rejects(
    fetchProfiles(['ok1', 'bad', 'ok2'], {
      sessionId: SESSION,
      fetchImpl,
      sleepFn: async () => {},
      retryDelaysMs: [],
    }),
    (error) => isSessionError(error),
  );
  // Parou no segundo perfil; não chegou ao terceiro.
  assert.equal(calls.length, 2);
});

test('resposta sem data.user vira erro notFound, não fatal', async () => {
  const { fetchImpl } = createFetchMock([() => jsonResponse({ data: { user: null }, status: 'ok' })]);

  const { usersByUsername, errors } = await fetchProfiles([USERNAME], {
    sessionId: SESSION,
    fetchImpl,
    sleepFn: async () => {},
    retryDelaysMs: [],
  });

  assert.deepEqual(usersByUsername, {});
  assert.equal(errors[USERNAME].notFound, true);
});

test('checkSession valida com um único request', async () => {
  const { fetchImpl, calls } = createFetchMock([() => jsonResponse(profilePayload())]);
  const ok = await checkSession(USERNAME, { sessionId: SESSION, fetchImpl });
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
});

// ---------------------------------------------------------------------------
// Mapper: posts
// ---------------------------------------------------------------------------

test('mapper de post simples produz o contrato esperado pelo pipeline', () => {
  const item = mapTimelineNodeToItem(IMAGE_NODE, { username: USERNAME });

  assert.equal(item.id, '3489123456789012345');
  assert.equal(item.shortCode, 'Cabc123');
  assert.equal(item.type, 'Image');
  assert.equal(item.caption, 'SEXTOU! Hoje às 21h 🎶');
  assert.equal(item.url, 'https://www.instagram.com/p/Cabc123/');
  assert.equal(item.displayUrl, 'https://scontent.example/capa.jpg');
  assert.deepEqual(item.images, ['https://scontent.example/capa.jpg']);
  assert.deepEqual(item.childPosts, []);
  assert.equal(item.timestamp, new Date(1765000000 * 1000).toISOString());
  assert.equal(item.ownerUsername, USERNAME);
  assert.equal(item.ownerFullName, 'Maikai Maceió');
  assert.equal(item.inputUrl, `https://www.instagram.com/${USERNAME}`);
  assert.equal(item.locationName, 'Maikai Show Bar');
});

test('mapper de carrossel preserva slides na ordem para collectMediaSlides', () => {
  const item = mapTimelineNodeToItem(SIDECAR_NODE, { username: USERNAME });

  assert.equal(item.type, 'Sidecar');
  assert.equal(item.childPosts.length, 3);
  assert.deepEqual(
    item.childPosts.map((child) => child.id),
    ['child-1', 'child-2', 'child-3'],
  );
  assert.deepEqual(
    item.childPosts.map((child) => child.type),
    ['Image', 'Video', 'Image'],
  );

  // O coletor de slides existente deve enxergar os 3 slides na ordem.
  const slides = collectMediaSlides(item);
  assert.equal(slides.length, 3);
  assert.deepEqual(
    slides.map((slide) => slide.url),
    [
      'https://scontent.example/slide1.jpg',
      'https://scontent.example/slide2.jpg',
      'https://scontent.example/slide3.jpg',
    ],
  );
  assert.deepEqual(
    slides.map((slide) => slide.mediaType),
    ['Image', 'Video', 'Image'],
  );
});

test('mapper de vídeo/reel usa is_video e caption vazia', () => {
  const item = mapTimelineNodeToItem(VIDEO_NODE, { username: USERNAME });
  assert.equal(item.type, 'Video');
  assert.equal(item.caption, '');
  assert.equal(item.isVideo, true);
});

test('node sem id/shortcode é descartado', () => {
  assert.equal(mapTimelineNodeToItem({ shortcode: 'X' }, { username: USERNAME }), null);
  assert.equal(mapTimelineNodeToItem({ id: '1' }, { username: USERNAME }), null);
  assert.equal(mapTimelineNodeToItem(null, {}), null);
});

test('mapUserToPostItems une feed + reels, deduplica e ordena por data', () => {
  const items = mapUserToPostItems(USER_FIXTURE, { username: USERNAME });

  assert.equal(items.length, 3);
  // Mais recente primeiro: sidecar (1765003600) > image (1765000000) > video (1764990000).
  assert.deepEqual(
    items.map((item) => item.shortCode),
    ['Cdef456', 'Cabc123', 'Cghi789'],
  );
});

test('mapUserToPostItems não duplica post presente nas duas timelines', () => {
  const user = {
    ...USER_FIXTURE,
    edge_felix_video_timeline: { edges: [{ node: IMAGE_NODE }] },
  };
  const items = mapUserToPostItems(user, { username: USERNAME });
  assert.equal(items.filter((item) => item.id === IMAGE_NODE.id).length, 1);
});

test('usuário sem posts devolve lista vazia', () => {
  assert.deepEqual(mapUserToPostItems({}, { username: USERNAME }), []);
  assert.deepEqual(mapUserToPostItems(null, {}), []);
});

// ---------------------------------------------------------------------------
// Mapper: details de perfil (contrato do sync)
// ---------------------------------------------------------------------------

test('mapper de details produz os campos consumidos por profile-sync', () => {
  const details = mapUserToProfileDetails(USER_FIXTURE, { username: USERNAME });

  assert.equal(details.username, USERNAME);
  assert.equal(details.fullName, 'Maikai Maceió');
  assert.match(details.biography, /Jatiúca/);
  assert.equal(details.followersCount, 25000);
  assert.equal(details.followsCount, 300);
  assert.equal(details.postsCount, 1200);
  assert.equal(details.verified, true);
  assert.equal(details.private, false);
  assert.equal(details.businessCategoryName, 'Bar');
  assert.equal(details.url, `https://www.instagram.com/${USERNAME}/`);
});

test('mapper de details tolera usuário parcial', () => {
  const details = mapUserToProfileDetails({ username: 'x' }, {});
  assert.equal(details.fullName, '');
  assert.equal(details.followersCount, null);
  assert.equal(details.verified, false);
  assert.equal(details.private, false);
});

// ---------------------------------------------------------------------------
// Corte de janela local
// ---------------------------------------------------------------------------

test('janela relativa vira corte correto', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const cutoff = windowToCutoffDate('375 minutes', { now });
  assert.equal(cutoff.toISOString(), '2026-12-08T05:45:00.000Z');

  const twoDays = windowToCutoffDate('2 days', { now });
  assert.equal(twoDays.toISOString(), '2026-12-06T12:00:00.000Z');
});

test('data ISO sem hora é meia-noite em America/Maceio (03:00 UTC)', () => {
  const cutoff = windowToCutoffDate('2026-12-01');
  assert.equal(cutoff.toISOString(), '2026-12-01T03:00:00.000Z');
});

test('data ISO completa é respeitada', () => {
  const cutoff = windowToCutoffDate('2026-12-01T10:30:00Z');
  assert.equal(cutoff.toISOString(), '2026-12-01T10:30:00.000Z');
});

test('janela inválida lança erro', () => {
  assert.throws(() => windowToCutoffDate('banana'), /inválida/);
});

test('filtro de janela mantém posts recentes e descarta antigos/sem data', () => {
  const cutoff = new Date('2026-12-08T06:00:00Z');
  const items = [
    { id: 'novo', timestamp: '2026-12-08T08:00:00Z' },
    { id: 'borda', timestamp: '2026-12-08T06:00:00Z' },
    { id: 'velho', timestamp: '2026-12-08T05:59:59Z' },
    { id: 'sem-data', timestamp: null },
    { id: 'invalida', timestamp: 'não-data' },
  ];

  const kept = filterItemsByWindow(items, cutoff);
  assert.deepEqual(
    kept.map((item) => item.id),
    ['novo', 'borda'],
  );
});

// ---------------------------------------------------------------------------
// Comparação de paridade
// ---------------------------------------------------------------------------

test('compareItemSets calcula cobertura, faltantes, extras e divergências', () => {
  const reference = [
    { id: '1', shortCode: 'A', ownerUsername: 'u', caption: 'Olá', timestamp: '2026-12-08T08:00:00Z', type: 'Image', childPosts: [] },
    { id: '2', shortCode: 'B', ownerUsername: 'u', caption: 'Show', timestamp: '2026-12-08T09:00:00Z', type: 'Sidecar', childPosts: [{ id: 'c1', type: 'Image', displayUrl: 'https://x/1.jpg' }, { id: 'c2', type: 'Image', displayUrl: 'https://x/2.jpg' }] },
    { id: '3', shortCode: 'C', ownerUsername: 'u', caption: 'Festa', timestamp: '2026-12-08T10:00:00Z', type: 'Image', childPosts: [] },
  ];
  const builtin = [
    { id: '1', shortCode: 'A', ownerUsername: 'u', caption: 'olá', timestamp: '2026-12-08T08:00:00Z', type: 'Image', childPosts: [] },
    { id: '2', shortCode: 'B', ownerUsername: 'u', caption: 'Show', timestamp: '2026-12-08T09:00:00Z', type: 'Sidecar', childPosts: [{ id: 'c1', type: 'Image', displayUrl: 'https://y/1.jpg' }] },
    { id: '4', shortCode: 'D', ownerUsername: 'u', caption: 'Extra', timestamp: '2026-12-08T11:00:00Z', type: 'Image', childPosts: [] },
  ];

  const report = compareItemSets(reference, builtin);
  assert.equal(report.referenceCount, 3);
  assert.equal(report.builtinCount, 3);
  assert.equal(report.matched, 2);
  assert.equal(report.coverage, 2 / 3);
  assert.deepEqual(report.missing.map((m) => m.id), ['3']);
  assert.deepEqual(report.extra.map((e) => e.id), ['4']);
  // id 2 perdeu um slide; caption normalizada de id 1 não diverge.
  assert.deepEqual(report.divergences.map((d) => d.id), ['2']);
  assert.deepEqual(report.divergences[0].diffs, ['slideCount']);
});

test('compareItemSets com referência vazia tem cobertura 1', () => {
  const report = compareItemSets([], [{ id: '1' }]);
  assert.equal(report.coverage, 1);
  assert.equal(report.matched, 0);
});
