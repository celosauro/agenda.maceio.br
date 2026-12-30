/**
 * Decide se um cron de publicação do Instagram deve seguir.
 *
 * O GitHub atrasa os crons por horas, então publish-today.yml e
 * publish-weekend.yml agendam várias tentativas por dia. A primeira que começar
 * dentro da janela, ou que puder esperar por ela, publica; as demais são
 * puladas aqui.
 *
 * Só usa módulos sem dependências npm: roda no workflow antes de `npm ci`.
 */

import { todayISO } from './events.mjs';

const FRIDAY = 5;

export const TODAY_START_HOUR = 7;
export const TODAY_END_HOUR = 20;
export const WEEKEND_START_HOUR = 9;

// Nomes do job e do passo em .github/workflows/publish-instagram.yml.
export const PUBLISH_JOB = 'publish';
export const PUBLISH_STEP = 'Publish to Instagram';

/**
 * Um run que começa antes da janela espera por ela, em vez de contar com outro
 * cron. O limite cabe com folga nas 6 h máximas de um job do GitHub.
 */
export const MAX_WAIT_MS = 5.5 * 3600 * 1000;

/** Instante em que o dia chega à hora cheia em Maceió (UTC-3 o ano todo). */
function atHour(date, hour) {
  return Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00-03:00`);
}

function windowFor(kind, now, date) {
  if (kind === 'today') {
    if (now.getTime() >= atHour(date, TODAY_END_HOUR)) return { reason: 'too-late' };
    return { opensAt: atHour(date, TODAY_START_HOUR) };
  }
  if (kind === 'weekend') {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekday !== FRIDAY) return { reason: 'outside-window' };
    return { opensAt: atHour(date, WEEKEND_START_HOUR) };
  }
  throw new Error(`kind inválido: "${kind}" (use today ou weekend).`);
}

/**
 * Algum destes jobs (API do GitHub Actions) já executou o passo que chama
 * `media_publish` na data informada? O resultado não importa: mesmo uma falha
 * pode ter publicado, e o projeto nunca repete `media_publish` sozinho.
 */
export function publishAttemptedOn(jobs, date) {
  return jobs.some((job) => {
    // Em workflow reutilizável o nome vem como "<job chamador> / publish".
    if (String(job.name).split(' / ').at(-1) !== PUBLISH_JOB) return false;

    return (job.steps || []).some(
      (step) =>
        step.name === PUBLISH_STEP &&
        step.conclusion !== 'skipped' &&
        Boolean(step.started_at) &&
        todayISO(new Date(step.started_at)) === date,
    );
  });
}

export function decideScheduledRun({ kind, now = new Date(), state = {}, jobs = [] }) {
  const date = todayISO(now);
  const skip = (reason) => ({ run: false, reason, waitMs: 0 });

  const { reason, opensAt } = windowFor(kind, now, date);
  if (reason) return skip(reason);
  const waitMs = Math.max(0, opensAt - now.getTime());
  if (waitMs > MAX_WAIT_MS) return skip('too-early');
  // Na sexta, a data de referência do fim de semana é o próprio dia.
  if (state[`${kind}:${date}`]) return skip('already-published');
  if (publishAttemptedOn(jobs, date)) return skip('already-attempted');

  return { run: true, reason: waitMs > 0 ? 'wait' : 'ok', waitMs };
}
