import assert from 'node:assert/strict';
import test from 'node:test';

import { InstagramApiError } from '../../lib/instagram-api.mjs';
import {
  METRICS_BY_PRODUCT,
  parseInsights,
  recordSnapshot,
  trackedMedia,
} from '../../lib/sponsor-insights.mjs';
import { collectMedia } from '../../marketing/sponsor-insights.mjs';

const campaigns = [
  { id: 'ativa', start: '2027-01-01', end: '2027-01-31', instagramMediaIds: ['111'] },
  { id: 'encerrada', start: '2026-12-01', end: '2026-12-10', instagramMediaIds: ['222'] },
];
const posts = {
  'today:2027-01-05': { mediaId: '333', campaignId: 'ativa' },
  'today:2027-01-06': { mediaId: '444' },
};

test('trackedMedia junta cadastro e posts do pipeline marcados com campanha', () => {
  assert.deepEqual(trackedMedia(campaigns, posts, { today: '2027-01-10' }), [
    { mediaId: '111', campaignId: 'ativa' },
    { mediaId: '333', campaignId: 'ativa' },
  ]);
  assert.equal(trackedMedia(campaigns, posts).length, 3);
});

test('parseInsights lê values e total_value', () => {
  assert.deepEqual(
    parseInsights({
      data: [
        { name: 'reach', values: [{ value: 120 }] },
        { name: 'navigation', values: [{ value: 25 }], total_value: { value: 25 } },
        { name: 'sem_valor', values: [] },
      ],
    }),
    { reach: 120, navigation: 25 },
  );
});

test('collectMedia escolhe métricas pelo tipo de mídia', async () => {
  let requested;
  const result = await collectMedia({
    mediaId: '1',
    token: 't',
    api: {
      getMediaInfo: async () => ({ media_product_type: 'STORY', permalink: 'p' }),
      getMediaInsights: async ({ metrics }) => {
        requested = metrics;
        return { data: [{ name: 'reach', values: [{ value: 9 }] }] };
      },
    },
  });
  assert.deepEqual(requested, METRICS_BY_PRODUCT.STORY);
  assert.deepEqual(result.metrics, { reach: 9 });
  assert.equal(result.status, 'ok');
});

test('story com poucos viewers e erro de API viram status, sem lançar', async () => {
  const fewViewers = await collectMedia({
    mediaId: '1',
    api: {
      getMediaInfo: async () => ({ media_product_type: 'STORY' }),
      getMediaInsights: async () => {
        throw new InstagramApiError('Not enough viewers', { code: 10 });
      },
    },
  });
  assert.equal(fewViewers.status, 'insufficient_viewers');

  const denied = await collectMedia({
    mediaId: '1',
    api: {
      getMediaInfo: async () => {
        throw new InstagramApiError('Instagram: permissão ausente (HTTP 403)', { status: 403 });
      },
    },
  });
  assert.match(denied.status, /^error: .*permissão/);
});

test('recordSnapshot guarda um registro por dia e não apaga dados com coleta vazia', () => {
  let state = {};
  state = recordSnapshot(state, {
    mediaId: '1',
    campaignId: 'ativa',
    info: { media_product_type: 'STORY', permalink: 'p' },
    metrics: { reach: 10 },
    at: '2027-01-05T06:00:00.000Z',
  });
  state = recordSnapshot(state, {
    mediaId: '1',
    campaignId: 'ativa',
    metrics: { reach: 30 },
    at: '2027-01-05T12:00:00.000Z',
  });
  // Story expirou: a coleta seguinte não traz métricas.
  state = recordSnapshot(state, {
    mediaId: '1',
    campaignId: 'ativa',
    metrics: null,
    status: 'error: expirou',
    at: '2027-01-06T06:00:00.000Z',
  });
  const entry = state['1'];
  assert.equal(entry.history.length, 1);
  assert.deepEqual(entry.latest.metrics, { reach: 30 });
  assert.equal(entry.productType, 'STORY');
  assert.equal(entry.lastStatus, 'error: expirou');
});
