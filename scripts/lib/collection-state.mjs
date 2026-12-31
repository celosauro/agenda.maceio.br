/**
 * Estado da coleta por perfil (`scripts/ingest/collection-state.json`).
 *
 * `profiles[usuário].checkedAt` é o início da última leitura concluída, de onde
 * a próxima busca parte. `retries` guarda o link dos posts que falharam e o
 * momento da primeira falha: eles são tentados de novo pelo link, sem depender
 * de a busca do perfil devolvê-los outra vez.
 *
 * Só funções puras; quem lê e grava o arquivo é o planejador e o merge.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const WINDOW_SLACK_MS = 15 * MINUTE_MS;
export const DEFAULT_WINDOW_MS = 24 * HOUR_MS;
export const MAX_WINDOW_MS = 7 * 24 * HOUR_MS;
// Um post que falha é tentado de novo por até 48h desde a primeira falha.
export const RETRY_MS = 48 * HOUR_MS;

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
    frequent: Array.isArray(raw.frequent) ? raw.frequent : null,
    quotaUsd: Number.isFinite(raw.quotaUsd) ? raw.quotaUsd : null,
    overBudget: raw.overBudget === true,
  };
}

/** Estado ausente ou corrompido nunca impede a coleta: vira estado vazio. */
export function normalizeState(raw) {
  const source = isObject(raw) ? raw : {};
  const profiles = {};

  for (const [username, entry] of Object.entries(isObject(source.profiles) ? source.profiles : {})) {
    if (isDate(entry?.checkedAt)) profiles[username] = { checkedAt: entry.checkedAt };
  }

  return {
    version: 1,
    lastRound: typeof source.lastRound === 'string' ? source.lastRound : null,
    dayPlan: normalizeDayPlan(source.dayPlan),
    profiles,
    retries: Object.fromEntries(
      Object.entries(isObject(source.retries) ? source.retries : {}).filter(([, at]) => isDate(at)),
    ),
  };
}

/** Início da busca de um perfil, com folga e teto de 7 dias. */
export function windowStart(state, username, now) {
  const checkedAt = state.profiles[username]?.checkedAt;
  if (!checkedAt) return new Date(now.getTime() - DEFAULT_WINDOW_MS);
  return new Date(
    Math.max(Date.parse(checkedAt) - WINDOW_SLACK_MS, now.getTime() - MAX_WINDOW_MS),
  );
}

/** A busca cobriu tudo desde a última leitura? Um `since` manual curto não cobre. */
function coversGap(report, checkedAt) {
  const startedAt = Date.parse(report.startedAt);
  const needed = checkedAt
    ? Math.max(Date.parse(checkedAt), startedAt - MAX_WINDOW_MS)
    : startedAt - DEFAULT_WINDOW_MS;
  return Date.parse(report.since) <= needed;
}

/**
 * Avança o estado com os relatórios dos lotes. A rodada só é concluída se pelo
 * menos um lote terminou; perfis de lotes com falha mantêm o ponto anterior.
 */
export function advanceState(state, { round = null, dayPlan = null, reports = [] }) {
  const profiles = { ...state.profiles };
  const retries = { ...state.retries };
  const done = reports.filter((report) => report?.ok);

  for (const report of done) {
    for (const username of report.usernames) {
      if (coversGap(report, state.profiles[username]?.checkedAt)) {
        profiles[username] = { checkedAt: report.startedAt };
      }
    }
    for (const url of report.retriedUrls || []) delete retries[url];
  }

  for (const report of done) {
    for (const url of report.failedUrls || []) {
      const firstFailure = state.retries[url] || report.startedAt;
      if (Date.parse(report.startedAt) - Date.parse(firstFailure) <= RETRY_MS) {
        retries[url] = firstFailure;
      }
    }
  }

  return {
    ...state,
    lastRound: round && done.length > 0 ? round : state.lastRound,
    dayPlan: dayPlan ?? state.dayPlan,
    profiles,
    retries,
  };
}
