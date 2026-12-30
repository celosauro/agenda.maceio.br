import test from 'node:test';
import assert from 'node:assert/strict';

import { decideScheduledRun, publishAttemptedOn } from '../../lib/publish-schedule.mjs';

// America/Maceio é UTC-3: 10:00Z = 07:00 local. 01/01/2027 é sexta-feira.
const at = (iso) => new Date(iso);

function publishJob({ startedAt, conclusion = 'success', status = 'completed', ...rest } = {}) {
  return {
    name: 'publish / publish',
    steps: [
      { name: 'Install dependencies', status: 'completed', conclusion: 'success', started_at: startedAt },
      { name: 'Publish to Instagram', status, conclusion, started_at: startedAt },
    ],
    ...rest,
  };
}

const MINUTE = 60_000;

test('today: de madrugada espera até as 07:00 de Maceió', () => {
  const decide = (iso) => decideScheduledRun({ kind: 'today', now: at(iso) });

  // 05:21 local, início real de 29/12.
  assert.deepEqual(decide('2026-12-29T08:21:00Z'), { run: true, reason: 'wait', waitMs: 99 * MINUTE });
  assert.equal(decide('2026-12-29T09:59:59Z').waitMs, 1000);
  assert.deepEqual(decide('2026-12-29T10:00:00Z'), { run: true, reason: 'ok', waitMs: 0 });
});

test('today: espera no máximo 5h30, para caber no limite de um job', () => {
  const decide = (iso) => decideScheduledRun({ kind: 'today', now: at(iso) });

  assert.deepEqual(decide('2026-12-29T04:29:59Z'), { run: false, reason: 'too-early', waitMs: 0 });
  assert.deepEqual(decide('2026-12-29T04:30:00Z'), {
    run: true,
    reason: 'wait',
    waitMs: 330 * MINUTE,
  });
});

test('today: não publica a partir das 20:00 de Maceió', () => {
  const reason = (iso) => decideScheduledRun({ kind: 'today', now: at(iso) }).reason;

  assert.equal(reason('2026-12-29T22:59:59Z'), 'ok');
  assert.equal(reason('2026-12-29T23:00:00Z'), 'too-late');
  // Primeiro cron do dia UTC: 22:17 da véspera em Maceió.
  assert.equal(reason('2026-12-29T01:17:00Z'), 'too-late');
});

test('weekend: só na sexta de Maceió, a partir das 09:00', () => {
  const decide = (iso) => decideScheduledRun({ kind: 'weekend', now: at(iso) });

  // Já é sexta em UTC, ainda quinta à noite em Maceió.
  assert.equal(decide('2027-01-01T01:47:00Z').reason, 'outside-window');
  assert.equal(decide('2027-01-01T06:29:59Z').reason, 'too-early');
  assert.deepEqual(decide('2027-01-01T11:00:00Z'), { run: true, reason: 'wait', waitMs: 60 * MINUTE });
  assert.equal(decide('2027-01-01T12:00:00Z').reason, 'ok');
  // Já é sábado em UTC, ainda sexta à noite em Maceió: o fim de semana ainda vale.
  assert.equal(decide('2027-01-02T01:00:00Z').reason, 'ok');
  assert.equal(decide('2027-01-02T12:00:00Z').reason, 'outside-window');
});

test('já publicado ou tentado no dia não espera', () => {
  const now = at('2026-12-29T08:21:00Z');
  const state = { 'today:2026-12-29': {} };
  const jobs = [publishJob({ startedAt: '2026-12-29T07:00:00Z' })];

  assert.deepEqual(decideScheduledRun({ kind: 'today', now, state }), {
    run: false,
    reason: 'already-published',
    waitMs: 0,
  });
  assert.equal(decideScheduledRun({ kind: 'today', now, jobs }).reason, 'already-attempted');
});

test('chave já publicada pula; a de outro dia ou tipo não interfere', () => {
  const now = at('2027-01-01T13:00:00Z');
  const state = { 'today:2027-01-01': {}, 'weekend:2026-12-25': {} };

  assert.equal(decideScheduledRun({ kind: 'today', now, state }).reason, 'already-published');
  assert.equal(decideScheduledRun({ kind: 'weekend', now, state }).reason, 'ok');
});

test('tentativa de publicação no dia impede outro cron, com qualquer resultado', () => {
  const now = at('2026-12-29T14:00:00Z');

  for (const conclusion of ['success', 'failure', 'cancelled', 'timed_out']) {
    const jobs = [publishJob({ startedAt: '2026-12-29T11:00:00Z', conclusion })];
    assert.equal(decideScheduledRun({ kind: 'today', now, jobs }).reason, 'already-attempted');
  }

  const running = [
    publishJob({ startedAt: '2026-12-29T13:59:00Z', status: 'in_progress', conclusion: null }),
  ];
  assert.equal(decideScheduledRun({ kind: 'today', now, jobs: running }).reason, 'already-attempted');
});

test('falha antes do passo de publicação deixa o próximo cron tentar', () => {
  const now = at('2026-12-29T14:00:00Z');
  const jobs = [
    {
      name: 'publish / prepare',
      steps: [
        {
          name: 'Wait for public slide URLs',
          status: 'completed',
          conclusion: 'failure',
          started_at: '2026-12-29T11:00:00Z',
        },
      ],
    },
    publishJob({ startedAt: '2026-12-29T11:20:00Z', conclusion: 'skipped' }),
    { name: 'publish / publish', conclusion: 'skipped', steps: [] },
  ];

  assert.equal(decideScheduledRun({ kind: 'today', now, jobs }).reason, 'ok');
});

test('tentativa de ontem não conta, pela data de Maceió', () => {
  const jobs = [publishJob({ startedAt: '2026-12-29T02:30:00Z' })];

  assert.equal(publishAttemptedOn(jobs, '2026-12-28'), true);
  assert.equal(publishAttemptedOn(jobs, '2026-12-29'), false);
});

test('kind desconhecido é erro', () => {
  assert.throws(() => decideScheduledRun({ kind: 'mensal', now: new Date() }), /kind inválido/);
});
