import assert from 'node:assert/strict';
import test from 'node:test';

import { buildRunQuery, defaultMaxItems, runActor } from '../../lib/apify-client.js';

const TOKEN = 'apify_test_token';
const ACTOR = 'actor1';

const POSTS_INPUT = {
  directUrls: ['https://www.instagram.com/a'],
  resultsType: 'posts',
  resultsLimit: 3,
  onlyPostsNewerThan: '375 minutes',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status, type, message) {
  return jsonResponse({ error: { type, message } }, status);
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

function syncTimeoutRoute() {
  return (url) =>
    url.includes('/run-sync-get-dataset-items?')
      ? apiError(408, 'run-timeout-exceeded', 'Actor run exceeded the timeout of 300 seconds')
      : null;
}

function runsListRoute(runs) {
  return (url) =>
    url.includes('/runs?desc=true&limit=10') ? jsonResponse({ data: { items: runs } }) : null;
}

function startRunRoute(run, onStart = () => {}) {
  return (url, options) => {
    if (!url.includes('/runs?') || options.method !== 'POST' || url.includes('desc=true')) {
      return null;
    }
    onStart();
    return jsonResponse({ data: run }, 201);
  };
}

function runStatusRoute(runId, status, datasetId) {
  return (url) =>
    url.includes(`/actor-runs/${runId}`)
      ? jsonResponse({ data: { id: runId, status, defaultDatasetId: datasetId } })
      : null;
}

function datasetRoute(datasetId, items) {
  return (url) =>
    url.includes(`/datasets/${datasetId}/items`) ? jsonResponse(items) : null;
}

function inputRoute(keyValueStoreId, input) {
  return (url) =>
    url.includes(`/key-value-stores/${keyValueStoreId}/records/INPUT`)
      ? jsonResponse(input)
      : null;
}

test('monta a query com memória, timeout, teto de gasto e maxItems', () => {
  const params = new URLSearchParams(
    buildRunQuery({
      memoryMbytes: 1024,
      timeoutSecs: 300,
      maxChargeUsd: 0.25,
      maxItems: 75,
    }),
  );

  assert.equal(params.get('memory'), '1024');
  assert.equal(params.get('timeout'), '300');
  assert.equal(params.get('maxTotalChargeUsd'), '0.25');
  assert.equal(params.get('maxItems'), '75');
});

test('defaultMaxItems usa resultsLimit x quantidade de URLs', () => {
  assert.equal(defaultMaxItems({ resultsLimit: 3, directUrls: ['a', 'b'] }), 6);
  assert.equal(defaultMaxItems({ resultsType: 'details', directUrls: ['a'] }), null);
  assert.equal(defaultMaxItems({}), null);
  assert.equal(defaultMaxItems({ resultsLimit: 3, username: ['a', 'b'] }), 6);
  assert.equal(defaultMaxItems({ username: ['u1', 'u2'] }), 2);
});

test('lotes com perfis diferentes no actor de posts não reaproveitam o mesmo run', async () => {
  const input = { username: ['a'], resultsLimit: 3, dataDetailLevel: 'basicData' };
  let started = 0;
  const { fetchImpl } = createFetchMock([
    syncTimeoutRoute(),
    runsListRoute([
      {
        id: 'r1',
        status: 'SUCCEEDED',
        startedAt: new Date().toISOString(),
        defaultDatasetId: 'd1',
        defaultKeyValueStoreId: 'k1',
      },
    ]),
    inputRoute('k1', { ...input, username: ['b'] }),
    startRunRoute({ id: 'r2', defaultDatasetId: 'd2' }, () => {
      started += 1;
    }),
    runStatusRoute('r2', 'SUCCEEDED', 'd2'),
    datasetRoute('d1', [{ id: 'errado' }]),
    datasetRoute('d2', [{ id: 'certo' }]),
  ]);

  const items = await runActor({
    token: TOKEN, actorId: ACTOR, input, fetchImpl, sleepFn: async () => {},
  });
  assert.equal(started, 1);
  assert.deepEqual(items, [{ id: 'certo' }]);
});

test('runActor usa o endpoint síncrono e devolve os itens', async () => {
  const { fetchImpl, calls } = createFetchMock([
    (url) => (url.includes('/run-sync-get-dataset-items?') ? jsonResponse([{ id: 'p1' }]) : null),
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: {
      ...POSTS_INPUT,
      directUrls: ['https://www.instagram.com/a', 'https://www.instagram.com/b'],
    },
    maxChargeUsd: 0.25,
    fetchImpl,
    sleepFn: async () => {},
  });

  assert.deepEqual(items, [{ id: 'p1' }]);
  assert.equal(calls.length, 1);

  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get('memory'), '1024');
  assert.equal(params.get('timeout'), '300');
  assert.equal(params.get('maxTotalChargeUsd'), '0.25');
  assert.equal(params.get('maxItems'), '6');
});

test('runActor retenta 402 de memória simultânea com backoff', async () => {
  let syncCalls = 0;
  const delays = [];

  const { fetchImpl } = createFetchMock([
    (url) => {
      if (!url.includes('/run-sync-get-dataset-items?')) return null;

      syncCalls += 1;
      if (syncCalls === 1) {
        return apiError(
          402,
          'actor-memory-limit-exceeded',
          'By launching this job you will exceed the memory limit of 8192MB',
        );
      }

      return jsonResponse([{ id: 'ok' }]);
    },
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: POSTS_INPUT,
    fetchImpl,
    retryDelaysMs: [1_000, 2_000],
    sleepFn: async (ms) => {
      delays.push(ms);
    },
  });

  assert.deepEqual(items, [{ id: 'ok' }]);
  assert.equal(syncCalls, 2);
  assert.deepEqual(delays, [1_000]);
});

test('runActor trata 402 de uso esgotado como fatal, sem retry', async () => {
  let calls = 0;

  const { fetchImpl } = createFetchMock([
    () => {
      calls += 1;
      return apiError(402, 'usage-exhausted', 'Monthly usage limit exceeded');
    },
  ]);

  await assert.rejects(
    () =>
      runActor({
        token: TOKEN,
        actorId: ACTOR,
        input: POSTS_INPUT,
        fetchImpl,
        retryDelaysMs: [1_000],
        sleepFn: async () => {},
      }),
    /limite de uso da conta|billing/i,
  );

  assert.equal(calls, 1);
});

test('fallback reaproveita run SUCCEEDED com o mesmo input', async () => {
  const run = {
    id: 'runOk',
    status: 'SUCCEEDED',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsOk',
    defaultKeyValueStoreId: 'kvOk',
  };
  let startRunCalls = 0;

  const { fetchImpl } = createFetchMock([
    syncTimeoutRoute(),
    runsListRoute([run]),
    inputRoute('kvOk', POSTS_INPUT),
    datasetRoute('dsOk', [{ id: 'reused' }]),
    startRunRoute(run, () => {
      startRunCalls += 1;
    }),
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: POSTS_INPUT,
    fetchImpl,
    sleepFn: async () => {},
  });

  assert.deepEqual(items, [{ id: 'reused' }]);
  assert.equal(startRunCalls, 0);
});

test('fallback aguarda run RUNNING reaproveitado', async () => {
  const run = {
    id: 'runRunning',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsRunning',
    defaultKeyValueStoreId: 'kvRunning',
  };
  let startRunCalls = 0;

  const { fetchImpl } = createFetchMock([
    syncTimeoutRoute(),
    runsListRoute([run]),
    inputRoute('kvRunning', POSTS_INPUT),
    runStatusRoute('runRunning', 'SUCCEEDED', 'dsRunning'),
    datasetRoute('dsRunning', [{ id: 'polled' }]),
    startRunRoute(run, () => {
      startRunCalls += 1;
    }),
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: POSTS_INPUT,
    fetchImpl,
    sleepFn: async () => {},
  });

  assert.deepEqual(items, [{ id: 'polled' }]);
  assert.equal(startRunCalls, 0);
});

test('fallback ignora run recente de outro lote e inicia um novo', async () => {
  const otherRun = {
    id: 'runOther',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsOther',
    defaultKeyValueStoreId: 'kvOther',
  };
  const newRun = {
    id: 'runNew',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsNew',
    defaultKeyValueStoreId: 'kvNew',
  };
  let startRunCalls = 0;

  const { fetchImpl } = createFetchMock([
    syncTimeoutRoute(),
    runsListRoute([otherRun]),
    inputRoute('kvOther', { ...POSTS_INPUT, directUrls: ['https://www.instagram.com/outro'] }),
    startRunRoute(newRun, () => {
      startRunCalls += 1;
    }),
    runStatusRoute('runNew', 'SUCCEEDED', 'dsNew'),
    datasetRoute('dsNew', [{ id: 'correct' }]),
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: POSTS_INPUT,
    fetchImpl,
    sleepFn: async () => {},
  });

  assert.deepEqual(items, [{ id: 'correct' }]);
  assert.equal(startRunCalls, 1);
});

test('se o run reaproveitado falhar, inicia um run novo', async () => {
  const oldRun = {
    id: 'runOld',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsOld',
    defaultKeyValueStoreId: 'kvOld',
  };
  const newRun = {
    id: 'runFresh',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    defaultDatasetId: 'dsFresh',
    defaultKeyValueStoreId: 'kvFresh',
  };
  let startRunCalls = 0;

  const { fetchImpl } = createFetchMock([
    syncTimeoutRoute(),
    runsListRoute([oldRun]),
    inputRoute('kvOld', POSTS_INPUT),
    runStatusRoute('runOld', 'TIMED-OUT', 'dsOld'),
    startRunRoute(newRun, () => {
      startRunCalls += 1;
    }),
    runStatusRoute('runFresh', 'SUCCEEDED', 'dsFresh'),
    datasetRoute('dsFresh', [{ id: 'fresh' }]),
  ]);

  const items = await runActor({
    token: TOKEN,
    actorId: ACTOR,
    input: POSTS_INPUT,
    fetchImpl,
    sleepFn: async () => {},
  });

  assert.deepEqual(items, [{ id: 'fresh' }]);
  assert.equal(startRunCalls, 1);
});
