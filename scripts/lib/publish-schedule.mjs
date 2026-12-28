/**
 * Decide se um cron de publicação do Instagram deve seguir.
 *
 * O GitHub atrasa os crons por horas, então publish-today.yml e
 * publish-weekend.yml agendam várias tentativas por dia. A primeira que começar
 * dentro da janela publica; as demais são puladas aqui.
 *
 * Só usa módulos sem dependências npm: roda no workflow antes de `npm ci`.
 */

import { todayISO } from './events.mjs';

const TIME_ZONE = 'America/Maceio';
const FRIDAY = 5;

export const TODAY_START_HOUR = 7;
export const WEEKEND_START_HOUR = 9;

// Nomes do job e do passo em .github/workflows/publish-instagram.yml.
export const PUBLISH_JOB = 'publish';
export const PUBLISH_STEP = 'Publish to Instagram';

const HOUR = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

function windowReason(kind, now, date) {
  const hour = Number(HOUR.format(now));

  if (kind === 'today') return hour < TODAY_START_HOUR ? 'too-early' : '';
  if (kind === 'weekend') {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    return weekday !== FRIDAY || hour < WEEKEND_START_HOUR ? 'outside-window' : '';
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
  const skip = (reason) => ({ run: false, reason });

  const outside = windowReason(kind, now, date);
  if (outside) return skip(outside);
  // Na sexta, a data de referência do fim de semana é o próprio dia.
  if (state[`${kind}:${date}`]) return skip('already-published');
  if (publishAttemptedOn(jobs, date)) return skip('already-attempted');

  return { run: true, reason: 'ok' };
}
