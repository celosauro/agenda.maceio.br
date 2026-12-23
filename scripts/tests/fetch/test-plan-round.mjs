import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeState } from '../../lib/collection-state.mjs';
import { buildRoundPlan } from '../../ingest/plan-round.mjs';

const SCRIPT = fileURLToPath(new URL('../../ingest/plan-round.mjs', import.meta.url));
const at = (hm, day = '2026-12-23') => new Date(`${day}T${hm}:00-03:00`);
const read = (time) => ({ checkedAt: time.toISOString() });
const budget = { usageUsd: 0, limitUsd: 19, cycleEnd: '2027-01-20T23:59:59Z', stopRatio: 0.9 };
const profiles = [{ username: 'prio' }, { username: 'b' }, { username: 'c' }];
const sameDay = (username) => ({
  username, postedAt: '2026-12-22T15:00:00.000Z', sameDay: true, eventIds: ['x'],
});

const plan = (extra = {}) =>
  buildRoundPlan({
    profiles,
    cache: { 1: sameDay('prio') },
    events: [],
    state: normalizeState(null),
    now: at('12:01'),
    origin: 'trigger',
    budget,
    ...extra,
  });
const usernames = (result) => result.chunks.flatMap((chunk) => chunk.profiles).sort();

function stateAfter(time, dayPlan) {
  return {
    ...normalizeState(null),
    lastRound: '2026-12-23T12',
    dayPlan,
    profiles: Object.fromEntries(profiles.map(({ username }) => [username, read(time)])),
  };
}

test('primeira rodada cria o plano e inclui todos', () => {
  const result = plan();
  assert.equal(result.shouldRun, true);
  assert.equal(result.round, '2026-12-23T12');
  assert.equal(result.dayPlan.overBudget, false);
  assert.equal(result.dayPlan.date, '2026-12-23');
  assert.deepEqual(result.dayPlan.priority, ['prio']);
  assert.deepEqual(result.dayPlan.frequent, ['prio']);
  assert.deepEqual(usernames(result), ['b', 'c', 'prio']);
});

test('9h cria o plano e lê só os prioritários; sem nenhum, não coleta', () => {
  const result = plan({ now: at('09:01') });
  assert.equal(result.round, '2026-12-23T09');
  assert.deepEqual(result.dayPlan.priority, ['prio']);
  assert.deepEqual(usernames(result), ['prio']);

  const none = plan({ now: at('09:01'), cache: {} });
  assert.equal(none.shouldRun, false);
  assert.deepEqual(none.chunks, []);
});

test('às 18h usa só o prioritário e mantém o plano', () => {
  const { dayPlan } = plan();
  const result = plan({ now: at('18:01'), state: stateAfter(at('15:01'), dayPlan), cache: {} });
  assert.deepEqual(usernames(result), ['prio']);
  assert.deepEqual(result.dayPlan, dayPlan);
  assert.deepEqual(result.priorityChanges, { entered: [], left: [], leftOut: [] });
});

test('12h perdida: 15h cria o plano e inclui todos', () => {
  const result = plan({ now: at('15:01') });
  assert.equal(result.round, '2026-12-23T15');
  assert.deepEqual(usernames(result), ['b', 'c', 'prio']);
});

test('rodada concluída não coleta', () => {
  const result = plan({ now: at('12:30'), state: stateAfter(at('12:01'), plan().dayPlan) });
  assert.equal(result.shouldRun, false);
  assert.deepEqual(result.chunks, []);
});

test('manual antes das 9h coleta sem marcar rodada', () => {
  const result = plan({ now: at('07:00'), origin: 'manual' });
  assert.equal(result.shouldRun, true);
  assert.equal(result.round, null);
});

test('rodada sem nenhum perfil a ler não abre lotes', () => {
  const dayPlan = { ...plan().dayPlan, priority: [] };
  const result = plan({ now: at('18:01'), state: stateAfter(at('15:01'), dayPlan) });
  assert.equal(result.shouldRun, false);
});

test('mudanças de prioridade mostram quem entrou e quem saiu', () => {
  const state = {
    ...normalizeState(null),
    dayPlan: { date: '2026-12-22', rounds: [9], priority: ['a', 'b'], quotaUsd: 0.5 },
  };
  const result = plan({ state, cache: { 1: sameDay('b'), 2: sameDay('c') } });
  assert.deepEqual(result.priorityChanges.entered, [{ username: 'c', reason: 'mesmo dia' }]);
  assert.deepEqual(result.priorityChanges.left, ['a']);
});

test('sem cota, avisa quem ficou de fora', () => {
  // Depois de posts (0,0009), base (0,0023) e duas leituras de b e c (0,0045),
  // sobram 0,0048 = 1 prioritário.
  const tight = { ...budget, usageUsd: 16.2 - 0.0125 * 29 };
  const result = plan({ budget: tight, cache: { 1: sameDay('b'), 2: sameDay('c') } });
  assert.deepEqual(result.dayPlan.priority, ['b']);
  assert.deepEqual(result.priorityChanges.leftOut, ['c']);
});

test('since manual cobre todos e recusa valor inválido', () => {
  const state = stateAfter(at('12:01'), plan().dayPlan);
  const result = plan({
    now: at('14:01'), origin: 'manual', since: '2 days', state,
    profiles: [...profiles, { username: 'r', restricted: true }],
  });
  assert.deepEqual(usernames(result), ['b', 'c', 'prio']);
  assert.deepEqual(result.chunks.map(({ since, limit }) => [since, limit]), [[at('14:01', '2026-12-21').toISOString(), 5]]);
  assert.throws(() => plan({ origin: 'manual', since: 'ontem' }), /inválida/);
  assert.throws(() => plan({ origin: 'trigger', since: '2 days' }), /manuais/);
});

test('posts a tentar de novo vão no primeiro lote', () => {
  const state = { ...normalizeState(null), retries: { u1: at('08:00').toISOString() } };
  const result = plan({ state, size: 2 });
  assert.deepEqual(result.chunks.map((chunk) => chunk.retry), [['u1'], []]);
});

test('CLI grava o plano e as saídas do GitHub', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plano-'));
  const out = path.join(dir, 'plan.json');
  const githubOutput = path.join(dir, 'output');
  const result = spawnSync(
    process.execPath,
    [SCRIPT, '--origin', 'manual', '--out', out, '--github-output'],
    { env: { PATH: process.env.PATH, GITHUB_OUTPUT: githubOutput }, encoding: 'utf-8' },
  );

  assert.equal(result.status, 0, result.stderr);
  const saved = JSON.parse(fs.readFileSync(out, 'utf-8'));
  assert.match(fs.readFileSync(githubOutput, 'utf-8'), new RegExp(`^should_run=${saved.shouldRun}$`, 'm'));
  // Só números: o GitHub descarta a saída que contém trechos de um segredo, e as
  // chaves do JSON das credenciais do Google contam como segredo.
  assert.match(
    fs.readFileSync(githubOutput, 'utf-8'),
    new RegExp(`^chunk_indexes=\\[${saved.chunks.map((_, index) => index).join(',')}\\]$`, 'm'),
  );
  assert.doesNotMatch(fs.readFileSync(githubOutput, 'utf-8'), /[{}]/);
  fs.rmSync(dir, { recursive: true });
});
