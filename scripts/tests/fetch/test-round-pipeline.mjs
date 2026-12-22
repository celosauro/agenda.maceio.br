import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { runPipeline } from '../../ingest/instagram-pipeline.js';

const MERGE = fileURLToPath(new URL('../../ingest/merge-chunks.mjs', import.meta.url));
// Endereço local sem serviço: a imagem falha na hora, sem sair da máquina.
const NO_IMAGE = 'http://127.0.0.1:9';

process.env.APIFY_TOKEN ||= 'token-de-teste';

const profiles = [
  {
    username: 'bar_teste', category: 'BARZINHO', name: 'Bar Teste',
    defaultLocation: 'Bar Teste', defaultAddress: 'Jatiúca, Maceió - AL',
  },
  {
    username: 'teatro_teste', category: 'TEATRO', name: 'Teatro Teste', culturalVenue: true,
    defaultLocation: 'Teatro Teste', defaultAddress: 'Centro, Maceió - AL',
  },
  { username: 'outro_lote', category: 'BARZINHO', name: 'Outro', defaultLocation: 'Outro', defaultAddress: 'Maceió - AL' },
];

const imagePost = {
  id: '9000000000000000001',
  shortCode: 'TESTE1',
  url: 'https://www.instagram.com/p/TESTE1/',
  type: 'Image',
  ownerUsername: 'bar_teste',
  timestamp: '2026-11-27T22:52:02.000Z',
  caption: 'SEXTOU NO BAR! 🎶\n\nPagode e muita resenha! Hoje às 21h tem...',
};
const carousel = {
  ...imagePost,
  id: '9000000000000000002',
  shortCode: 'TESTE2',
  url: 'https://www.instagram.com/p/TESTE2/',
  type: 'Sidecar',
  ownerUsername: 'teatro_teste',
  caption: 'Programação da semana',
  childPosts: [
    { id: 'a', type: 'Image', displayUrl: `${NO_IMAGE}/a.jpg` },
    { id: 'b', type: 'Image', displayUrl: `${NO_IMAGE}/b.jpg` },
  ],
};

const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf-8'));
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rodada-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const run = (chunkOut, items, extra = {}) =>
  runPipeline({
    detect: true,
    profiles,
    profileNames: ['bar_teste', 'teatro_teste'],
    since: '2026-11-27T20:00:00.000Z',
    limit: 3,
    chunkOut,
    geminiKey: null,
    runActorImpl: async () => {
      if (items instanceof Error) throw items;
      return items;
    },
    ...extra,
  });

test('modo detect grava eventos, cache e relatório', async (t) => {
  const dir = tempDir(t);
  await run(dir, [imagePost]);

  const events = readJson(dir, 'events.json');
  assert.equal(events.length, 1);
  assert.equal(events[0].sourceUsername, 'bar_teste');

  const entry = readJson(dir, 'cache.json')[imagePost.id];
  assert.equal(entry.postedAt, imagePost.timestamp);
  assert.equal(entry.sameDay, true);

  const report = readJson(dir, 'report.json');
  assert.equal(report.ok, true);
  assert.deepEqual(report.usernames, ['bar_teste', 'teatro_teste']);
  assert.deepEqual([report.fresh, report.known, report.rows, report.detailed], [1, 0, 1, 1]);
  assert.equal(report.lagMinutes.length, 1);
  assert.deepEqual(report.failedUrls, []);
  assert.equal(report.since, '2026-11-27T20:00:00.000Z');
});

test('perfil sem linha conta como lido', async (t) => {
  const dir = tempDir(t);
  await run(dir, []);
  const report = readJson(dir, 'report.json');
  assert.equal(report.ok, true);
  assert.deepEqual(report.usernames, ['bar_teste', 'teatro_teste']);
});

test('falha na detecção deixa ok: false', async (t) => {
  const dir = tempDir(t);
  await assert.rejects(run(dir, new Error('actor fora do ar')), /fora do ar/);
  assert.equal(readJson(dir, 'report.json').ok, false);
});

test('sem Gemini, o carrossel fica pendente para nova tentativa', async (t) => {
  const dir = tempDir(t);
  await run(dir, [carousel]);
  assert.equal(readJson(dir, 'cache.json')[carousel.id].method, 'pending-gemini');
  assert.deepEqual(readJson(dir, 'report.json').failedUrls, [carousel.url]);
});

test('nova tentativa publica o post que já tinha falhado', async (t) => {
  const dir = tempDir(t);
  await run(dir, [], {
    retryUrls: [imagePost.url],
    runActorImpl: async ({ input }) => (input.dataDetailLevel === 'basicData' ? [] : [imagePost]),
  });
  assert.equal(readJson(dir, 'events.json').length, 1);
  assert.deepEqual(readJson(dir, 'report.json').retriedUrls, [imagePost.url]);
});

test('modo detect exige perfis, janela e saída do lote', async (t) => {
  await assert.rejects(run(tempDir(t), [], { since: null }), /--since/);
  await assert.rejects(run(null, []), /--chunk-out/);
  await assert.rejects(run(tempDir(t), [], { profileNames: null }), /--profiles/);
});

const report = (usernames, ok) => ({
  usernames, ok, startedAt: '2026-12-23T14:00:00.000Z', rows: 3, known: 1, fresh: 2, detailed: 1,
  costUsd: 0.01, lagMinutes: [30, 60], failedUrls: [], retriedUrls: [],
  since: '2026-12-22T14:00:00.000Z',
});
const event = {
  id: 'ig-rex-1-0', title: 'Show no Rex', category: 'SHOW', date: '2026-12-23T21:00:00', time: '21:00',
  location: 'REX BAR', address: 'Maceió - AL', description: '', source: 'instagram', mediaType: 'Image',
  sourceUsername: 'rex', thumbnail: '',
};

function mergeFixture(t) {
  const dir = tempDir(t);
  const files = {
    chunks: path.join(dir, 'chunks'),
    plan: path.join(dir, 'plan.json'),
    state: path.join(dir, 'state.json'),
    events: path.join(dir, 'events.json'),
    cache: path.join(dir, 'cache.json'),
    summary: path.join(dir, 'summary.md'),
  };
  const dayPlan = { date: '2026-12-23', rounds: [9, 11], priority: ['a'], quotaUsd: 0.5 };
  writeJson(files.plan, {
    shouldRun: true, round: '2026-12-23T11', dayPlan, chunks: [],
    priorityChanges: { entered: [{ username: 'a', reason: 'novo' }], left: ['z'], leftOut: ['w'] },
  });
  writeJson(path.join(files.chunks, 'chunk-0', 'events.json'), [event]);
  writeJson(path.join(files.chunks, 'chunk-0', 'cache.json'), {});
  writeJson(path.join(files.chunks, 'chunk-0', 'report.json'), report(['a'], true));
  writeJson(path.join(files.chunks, 'chunk-1', 'events.json'), [event]);
  writeJson(path.join(files.chunks, 'chunk-1', 'cache.json'), {});
  writeJson(path.join(files.chunks, 'chunk-1', 'report.json'), report(['b'], false));

  const merge = (...extra) =>
    spawnSync(
      process.execPath,
      [
        MERGE, '--chunks-dir', files.chunks, '--events', files.events, '--cache', files.cache,
        '--images-dir', path.join(dir, 'images'), '--state', files.state, ...extra,
      ],
      { env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: files.summary }, encoding: 'utf-8' },
    );
  return { files, dayPlan, merge };
}

test('merge avança o estado só dos lotes concluídos', (t) => {
  const { files, dayPlan, merge } = mergeFixture(t);
  const result = merge('--round-plan', files.plan);
  assert.equal(result.status, 0, result.stderr);

  const state = readJson(files.state);
  assert.deepEqual(Object.keys(state.profiles), ['a']);
  assert.equal(state.lastRound, '2026-12-23T11');
  assert.deepEqual(state.dayPlan, dayPlan);
  assert.match(fs.readFileSync(files.summary, 'utf-8'), /Rodada/);
});

test('mesma colaboração em dois lotes gera um evento', (t) => {
  const { files, merge } = mergeFixture(t);
  merge('--round-plan', files.plan);
  assert.equal(readJson(files.events).length, 1);
});

test('extrações diferentes do mesmo post não se somam entre lotes nem com a base', (t) => {
  const { files, merge } = mergeFixture(t);
  const make = (n, title, time) => ({
    ...event, id: `ig-rex-1-${n}`, title, time, date: `2026-12-23T${time}:00`,
  });
  const entry = { method: 'gemini', eventIds: ['ig-rex-1-0', 'ig-rex-1-1'] };
  const lots = [
    [make(0, 'Samba da Ana', '18:00'), make(1, 'Rock do Beto', '20:00')],
    [make(0, 'Rock do Beto', '21:00'), make(1, 'Samba da Ana', '19:00')],
  ];
  writeJson(files.events, [make(0, 'Título antigo', '17:00')]);
  writeJson(files.cache, { 1: { method: 'gemini', eventIds: ['ig-rex-1-0'] } });
  lots.forEach((events, index) => {
    writeJson(path.join(files.chunks, `chunk-${index}`, 'events.json'), events);
    writeJson(path.join(files.chunks, `chunk-${index}`, 'cache.json'), { 1: entry });
  });

  merge('--round-plan', files.plan);
  assert.deepEqual(
    readJson(files.events).map(({ title, time }) => [title, time]).sort(),
    [['Rock do Beto', '21:00'], ['Samba da Ana', '19:00']],
  );
});

test('merge sem plano não toca no estado; dry-run não grava nada', (t) => {
  const { files, merge } = mergeFixture(t);
  assert.equal(merge('--round-plan', files.plan, '--dry-run').status, 0);
  assert.equal(fs.existsSync(files.state), false);
  assert.equal(fs.existsSync(files.events), false);

  assert.equal(merge().status, 0);
  assert.equal(fs.existsSync(files.state), false);
  assert.equal(fs.existsSync(files.events), true);
});
