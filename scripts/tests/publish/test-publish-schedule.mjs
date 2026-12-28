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

test('today: só a partir das 07:00 de Maceió', () => {
  assert.deepEqual(decideScheduledRun({ kind: 'today', now: at('2026-12-29T09:59:59Z') }), {
    run: false,
    reason: 'too-early',
  });
  assert.deepEqual(decideScheduledRun({ kind: 'today', now: at('2026-12-29T10:00:00Z') }), {
    run: true,
    reason: 'ok',
  });
});

test('today: run atrasado que começa depois da meia-noite espera a manhã', () => {
  assert.equal(
    decideScheduledRun({ kind: 'today', now: at('2026-12-30T03:10:00Z') }).reason,
    'too-early',
  );
});

test('weekend: só na sexta de Maceió, a partir das 09:00', () => {
  const reason = (iso) => decideScheduledRun({ kind: 'weekend', now: at(iso) }).reason;

  // Já é sexta em UTC, ainda quinta à noite em Maceió.
  assert.equal(reason('2027-01-01T01:47:00Z'), 'outside-window');
  assert.equal(reason('2027-01-01T11:59:59Z'), 'outside-window');
  assert.equal(reason('2027-01-01T12:00:00Z'), 'ok');
  // Já é sábado em UTC, ainda sexta à noite em Maceió.
  assert.equal(reason('2027-01-02T01:00:00Z'), 'ok');
  assert.equal(reason('2027-01-02T12:00:00Z'), 'outside-window');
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
