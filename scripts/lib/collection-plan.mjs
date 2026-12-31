/**
 * Planejamento das rodadas de coleta. Só funções puras, sem chamar a Apify:
 * qual rodada é devida, quem é prioritário, quantos cabem na cota do dia e de
 * onde parte a busca de cada perfil.
 *
 * Regras e motivos em docs/COLETA_RODADAS.md.
 */
import { chunkArray, DEFAULT_CHUNK_SIZE } from './chunk.js';
import { windowStart } from './collection-state.mjs';

const TIMEZONE = 'America/Maceio';
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

// Prioritários são lidos em todas as rodadas; os ativos, só nestas duas; os
// parados, uma vez a cada IDLE_INTERVAL_DAYS.
export const FULL_ROUNDS = [9, 12, 15, 18, 21];
export const DAILY_READ_HOURS = [12, 15];
// O cron do GitHub é só a reserva: espera o gatilho da planilha agir antes.
export const SCHEDULE_GRACE_MINUTES = 20;

// Preços do instagram-post-scraper no plano Starter.
export const BASIC_ROW_USD = 0.0015;
export const DETAILED_ROW_USD = 0.0023;
// Custo médio de um post novo: detalhe mais as linhas extras da busca básica.
export const NEW_POST_USD = 0.003;
// Reserva diária de um perfil novo, de quem ainda não se sabe quanto posta.
export const UNKNOWN_PROFILE_RESERVE_USD = 0.0012;

// Orçamento fixo: sobra não vira leitura. Aumentar é decisão do dono do projeto.
export const DAILY_BUDGET_USD = 0.52;
export const CYCLE_BUDGET_USD = 16.2;

export const HISTORY_DAYS = 21;
export const NEW_PROFILE_DAYS = 14;
export const NEW_PROFILE_SHARE = 0.2;
export const RESTRICTED_INTERVAL_DAYS = 7;
// Sem post há mais de 14 dias, o perfil é parado e é lido a cada 2 dias.
export const ACTIVE_DAYS = 14;
export const IDLE_INTERVAL_DAYS = 2;
const VOLUME_DAYS = 7;

const MAX_BAND_HOURS = [4, 16, 30, Infinity];
const LONG_WINDOW_MS = 6 * HOUR_MS;

const localFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function localParts(date) {
  const parts = Object.fromEntries(
    localFormat.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** Dia (YYYY-MM-DD) em Maceió. */
export const localDay = (date) => localParts(date).day;

/** Identificador ordenável de dia e hora locais: 2026-12-23T09. */
const roundId = (day, hour) => `${day}T${String(hour).padStart(2, '0')}`;

const isActive = (profile) => profile.enabled !== false && profile.restricted !== true;

/** Perfis lidos todo dia: ativos e não restritos. */
export const activeProfiles = (profiles) => profiles.filter(isActive);

/** O id de mídia do Instagram carrega a data de publicação. */
export function postedAtFromMediaId(id) {
  if (!/^\d{10,}$/.test(String(id))) return null;
  return new Date(Number((BigInt(id) >> 23n) + 1314220021721n));
}

export function resolveRound({ state, now, origin }) {
  const { day, hour: currentHour, minute } = localParts(now);
  const rounds = state.dayPlan?.date === day ? state.dayPlan.rounds : FULL_ROUNDS;
  const hour = rounds.filter((value) => value <= currentHour).at(-1);
  if (hour === undefined) return null;

  const elapsed = (currentHour - hour) * 60 + minute;
  if (origin === 'schedule' && elapsed < SCHEDULE_GRACE_MINUTES) return null;

  const round = roundId(day, hour);
  // Comparação por ordem: o plano do dia pode ter outros horários e uma rodada
  // mais recente já concluída.
  if (origin !== 'manual' && state.lastRound && state.lastRound >= round) return null;
  return round;
}

/** Usuário, data e tipo de um post do cache, inclusive no formato antigo. */
function readHistory(id, entry, eventDays) {
  const eventIds = entry?.eventIds || [];
  const username =
    entry?.username ||
    eventIds.map((eventId) => /^ig-(.+)-\d+-\d+$/.exec(eventId)?.[1]).find(Boolean) ||
    null;
  const postedAt = entry?.postedAt ? new Date(entry.postedAt) : postedAtFromMediaId(id);
  if (!username || !postedAt || Number.isNaN(postedAt.getTime())) return null;

  const sameDay =
    typeof entry.sameDay === 'boolean'
      ? entry.sameDay
      : eventIds.some((eventId) => eventDays.get(eventId) === localDay(postedAt));

  return { username, postedAt, sameDay, hasEvent: eventIds.length > 0 };
}

const NO_POSTS = { sameDay: 0, withEvent: 0, total: 0, recent: 0, lastPostAt: 0 };

function historyByProfile({ cache, events, now }) {
  const eventDays = new Map(events.map((event) => [event.id, String(event.date).slice(0, 10)]));
  const stats = new Map();

  for (const [id, entry] of Object.entries(cache)) {
    const post = readHistory(id, entry, eventDays);
    if (!post || now - post.postedAt > HISTORY_DAYS * DAY_MS) continue;

    const current = stats.get(post.username) || { ...NO_POSTS };
    current.total += 1;
    if (now - post.postedAt <= VOLUME_DAYS * DAY_MS) current.recent += 1;
    current.lastPostAt = Math.max(current.lastPostAt, post.postedAt.getTime());
    if (post.hasEvent) current.withEvent += 1;
    if (post.sameDay) current.sameDay += 1;
    stats.set(post.username, current);
  }

  return stats;
}

const isNewProfile = (profile, now) => {
  const age = now - Date.parse(profile.addedAt || '');
  return age >= 0 && age < NEW_PROFILE_DAYS * DAY_MS;
};

/** Quem mais anuncia no mesmo dia; depois, mais eventos, mais posts e nome. */
const byRelevance = (statOf) => (a, b) => {
  const x = statOf(a);
  const y = statOf(b);
  return (
    y.sameDay - x.sameDay ||
    y.withEvent - x.withEvent ||
    y.total - x.total ||
    a.username.localeCompare(b.username)
  );
};

/**
 * Escolhe os prioritários do dia: marcados à mão, novos (até 20% das vagas),
 * quem anuncia no mesmo dia e, se sobrar vaga, os demais novos.
 */
export function selectPriority({ profiles, cache, events, now, maxPriority }) {
  const stats = historyByProfile({ cache, events, now });
  const statOf = (profile) => stats.get(profile.username) || NO_POSTS;

  const candidates = activeProfiles(profiles).filter((profile) => profile.priority !== false);
  const manual = candidates.filter((profile) => profile.priority === true);
  const others = candidates.filter((profile) => profile.priority !== true);

  const fresh = others
    .filter((profile) => isNewProfile(profile, now))
    .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
  const reserved = fresh.slice(0, Math.floor(NEW_PROFILE_SHARE * maxPriority));

  const sameDay = others
    .filter((profile) => !reserved.includes(profile) && statOf(profile).sameDay > 0)
    .sort(byRelevance(statOf));
  const extra = fresh.filter(
    (profile) => !reserved.includes(profile) && !sameDay.includes(profile),
  );

  const tag = (list, reason) => list.map(({ username }) => ({ username, reason }));
  const queue = [
    ...tag(manual, 'manual'),
    ...tag(reserved, 'novo'),
    ...tag(sameDay, 'mesmo dia'),
    ...tag(extra, 'novo'),
  ];

  return {
    selected: queue.slice(0, maxPriority),
    leftOut: queue.slice(maxPriority).map((entry) => entry.username),
  };
}

/** Candidatos a duas leituras por dia, do mais ao menos relevante. */
function activeQueue({ profiles, stats, now }) {
  const statOf = (profile) => stats.get(profile.username) || NO_POSTS;
  const posted = (profile) => now - statOf(profile).lastPostAt <= ACTIVE_DAYS * DAY_MS;
  const enabled = activeProfiles(profiles);
  const manual = enabled.filter((profile) => profile.priority === true);
  const others = enabled.filter((profile) => profile.priority !== true);

  return [
    ...manual,
    ...others.filter(posted).sort(byRelevance(statOf)),
    ...others.filter((profile) => !posted(profile) && isNewProfile(profile, now)),
  ];
}

/** Números que a cota usa: perfis, ativos, novos sem histórico e posts por dia. */
export function profileActivity({ profiles, cache, events, now }) {
  const stats = historyByProfile({ cache, events, now });
  const enabled = activeProfiles(profiles);
  const recent = enabled.reduce(
    (total, { username }) => total + (stats.get(username)?.recent || 0),
    0,
  );

  return {
    profiles: enabled.length,
    active: activeQueue({ profiles, stats, now }).length,
    unknown: enabled.filter((profile) => isNewProfile(profile, now) && !stats.has(profile.username))
      .length,
    postsPerDay: recent / VOLUME_DAYS,
  };
}

/** Perfis com duas leituras por dia; os prioritários estão sempre entre eles. */
export function selectFrequent({ profiles, cache, events, now, priority, maxFrequent }) {
  const stats = historyByProfile({ cache, events, now });
  const queue = activeQueue({ profiles, stats, now }).map((profile) => profile.username);
  return [...new Set([...priority, ...queue])].slice(0, maxFrequent);
}

/**
 * Cota do dia: um valor fixo, menor só quando o que resta do ciclo não o
 * comporta. Paga, nesta ordem: os posts novos, uma leitura de cada perfil a cada
 * 2 dias (nunca cortada), as duas leituras diárias dos ativos e os prioritários.
 */
export function planQuota({
  usageUsd,
  limitUsd,
  cycleEnd,
  now,
  profiles,
  active,
  unknown = 0,
  postsPerDay = 0,
  stopRatio = 0.9,
  cycleBudgetUsd = CYCLE_BUDGET_USD,
}) {
  const end = Date.parse(cycleEnd || '');
  const known =
    Number.isFinite(usageUsd) && Number.isFinite(limitUsd) && limitUsd > 0 && Number.isFinite(end);

  let quotaUsd = DAILY_BUDGET_USD;
  if (known) {
    const cycleBudget = Math.min(
      cycleBudgetUsd > 0 ? cycleBudgetUsd : CYCLE_BUDGET_USD,
      stopRatio * limitUsd,
    );
    const days = Math.max(1, Math.ceil((end - now) / DAY_MS));
    quotaUsd = Math.min(DAILY_BUDGET_USD, Math.max(0, (cycleBudget - usageUsd) / days));
  }

  const idleRate = 1 / IDLE_INTERVAL_DAYS;
  const extraRounds = FULL_ROUNDS.filter((hour) => !DAILY_READ_HOURS.includes(hour)).length;
  const frequentUsd = BASIC_ROW_USD * (DAILY_READ_HOURS.length - idleRate);
  const priorityUsd = BASIC_ROW_USD * extraRounds;
  const fits = (usd, unit, max) => Math.min(max, Math.max(0, Math.floor(usd / unit)));

  const available =
    quotaUsd -
    postsPerDay * NEW_POST_USD -
    unknown * UNKNOWN_PROFILE_RESERVE_USD -
    profiles * BASIC_ROW_USD * idleRate;
  const maxFrequent = fits(available, frequentUsd, active);

  return {
    quotaUsd,
    maxFrequent,
    maxPriority: fits(available - maxFrequent * frequentUsd, priorityUsd, maxFrequent),
    rounds: FULL_ROUNDS,
    overBudget: available < 0,
  };
}

/** Metade dos perfis em cada paridade, para não ler todos os parados no mesmo dia. */
const parity = (username) =>
  [...username].reduce((sum, char) => sum + char.charCodeAt(0), 0) % IDLE_INTERVAL_DAYS;

/**
 * Prioritários mais quem ainda não foi lido desde o último horário de leitura
 * geral já alcançado hoje. Assim, uma rodada perdida ou um lote com falha é
 * recuperado na rodada seguinte. Parados só entram a cada 2 dias. Sem a lista
 * `frequent`, todos são tratados como ativos.
 */
export function selectRoundProfiles({ profiles, state, dayPlan, now }) {
  const { day, hour } = localParts(now);
  const enabled = profiles.filter((profile) => profile.enabled !== false);
  const known = new Set(activeProfiles(profiles).map((profile) => profile.username));
  const priority = (dayPlan?.priority || []).filter((username) => known.has(username));
  const frequent = dayPlan?.frequent ? new Set(dayPlan.frequent) : null;
  const chosen = new Set(priority);

  const readHour = DAILY_READ_HOURS.filter((value) => value <= hour).at(-1);
  if (readHour === undefined) return [...chosen];

  const readRound = roundId(day, readHour);
  const today = Date.parse(day) / DAY_MS;

  const isDue = ({ username, restricted }) => {
    const checkedAt = state.profiles[username]?.checkedAt;
    if (!checkedAt) return true;
    if (restricted) return now - Date.parse(checkedAt) >= RESTRICTED_INTERVAL_DAYS * DAY_MS;

    const last = localParts(new Date(checkedAt));
    if (!frequent || frequent.has(username)) return roundId(last.day, last.hour) < readRound;

    const days = today - Date.parse(last.day) / DAY_MS;
    return (
      days >= IDLE_INTERVAL_DAYS || (days >= 1 && today % IDLE_INTERVAL_DAYS === parity(username))
    );
  };

  for (const profile of enabled) if (isDue(profile)) chosen.add(profile.username);
  return [...chosen];
}

/** Agrupa por idade da janela, para um perfil atrasado não encarecer os outros. */
export function groupByWindow({ usernames, state, now, size = DEFAULT_CHUNK_SIZE }) {
  const bands = MAX_BAND_HOURS.map(() => []);

  for (const username of usernames) {
    const start = windowStart(state, username, now);
    const age = now - start;
    bands[MAX_BAND_HOURS.findIndex((hours) => age <= hours * HOUR_MS)].push({ username, start });
  }

  return bands
    .flatMap((band) => chunkArray(band, size))
    .map((chunk) => {
      const since = new Date(Math.min(...chunk.map((entry) => entry.start.getTime())));
      return {
        profiles: chunk.map((entry) => entry.username),
        since: since.toISOString(),
        limit: now - since > LONG_WINDOW_MS ? 5 : 3,
      };
    });
}
