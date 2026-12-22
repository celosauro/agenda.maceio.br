/**
 * Estado da coleta por perfil (`scripts/ingest/collection-state.json`).
 *
 * `checkedAt` é o início da última leitura concluída; `since` é o ponto de onde
 * a próxima busca parte. Os dois diferem quando um post falhou: a leitura
 * terminou, mas a janela precisa voltar até ele.
 *
 * Só funções puras; quem lê e grava o arquivo é o planejador e o merge.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const WINDOW_SLACK_MS = 15 * MINUTE_MS;
export const DEFAULT_WINDOW_MS = 24 * HOUR_MS;
export const MAX_WINDOW_MS = 7 * 24 * HOUR_MS;
// Um post que falha é tentado de novo por até 48h; depois a janela segue.
export const FAILED_POST_HOLD_MS = 48 * HOUR_MS;

const isObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

function normalizeDayPlan(raw) {
  if (!isObject(raw) || typeof raw.date !== 'string') return null;
  if (!Array.isArray(raw.rounds) || !Array.isArray(raw.priority)) return null;
  return {
    date: raw.date,
    rounds: raw.rounds,
    priority: raw.priority,
    quotaUsd: Number.isFinite(raw.quotaUsd) ? raw.quotaUsd : null,
  };
}

/** Estado ausente ou corrompido nunca impede a coleta: vira estado vazio. */
export function normalizeState(raw) {
  const source = isObject(raw) ? raw : {};
  const profiles = {};

  for (const [username, entry] of Object.entries(isObject(source.profiles) ? source.profiles : {})) {
    if (!isDate(entry?.checkedAt) || !isDate(entry?.since)) continue;
    profiles[username] = { checkedAt: entry.checkedAt, since: entry.since };
  }

  return {
    version: 1,
    lastRound: typeof source.lastRound === 'string' ? source.lastRound : null,
    dayPlan: normalizeDayPlan(source.dayPlan),
    profiles,
  };
}

/** Início da busca de um perfil, com folga e teto de 7 dias. */
export function windowStart(state, username, now) {
  const since = state.profiles[username]?.since;
  if (!since) return new Date(now.getTime() - DEFAULT_WINDOW_MS);
  return new Date(
    Math.max(Date.parse(since) - WINDOW_SLACK_MS, now.getTime() - MAX_WINDOW_MS),
  );
}

/**
 * Avança o estado com os relatórios dos lotes. A rodada só é concluída se pelo
 * menos um lote terminou; perfis de lotes com falha mantêm o ponto anterior.
 */
export function advanceState(state, { round = null, dayPlan = null, reports = [] }) {
  const profiles = { ...state.profiles };
  const done = reports.filter((report) => report?.ok);

  for (const report of done) {
    const startedAt = Date.parse(report.startedAt);

    for (const username of report.usernames) {
      const pending = (report.failedPosts || [])
        .filter((post) => post.username === username)
        .map((post) => Date.parse(post.postedAt))
        .filter((time) => Number.isFinite(time) && startedAt - time <= FAILED_POST_HOLD_MS);

      profiles[username] = {
        checkedAt: report.startedAt,
        since: new Date(Math.min(startedAt, ...pending)).toISOString(),
      };
    }
  }

  return {
    ...state,
    lastRound: round && done.length > 0 ? round : state.lastRound,
    dayPlan: dayPlan ?? state.dayPlan,
    profiles,
  };
}
