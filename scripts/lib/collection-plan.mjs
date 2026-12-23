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

// Prioritários são lidos em todas as rodadas; os demais, só nestas duas.
export const FULL_ROUNDS = [9, 12, 15, 18, 21];
export const DAILY_READ_HOURS = [12, 15];
// O cron do GitHub é só a reserva: espera o gatilho da planilha agir antes.
export const SCHEDULE_GRACE_MINUTES = 20;

// Preços do instagram-post-scraper no plano Starter.
export const BASIC_ROW_USD = 0.0015;
export const DETAILED_ROW_USD = 0.0023;
// Reserva diária para posts novos, por perfil monitorado.
export const DETAILS_RESERVE_USD = 0.0012;

// Orçamento fixo: sobra não vira leitura. Aumentar é decisão do dono do projeto.
export const DAILY_BUDGET_USD = 0.52;
export const CYCLE_BUDGET_USD = 16.2;

export const HISTORY_DAYS = 21;
export const NEW_PROFILE_DAYS = 14;
export const NEW_PROFILE_SHARE = 0.2;
export const RESTRICTED_INTERVAL_DAYS = 7;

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

function historyByProfile({ cache, events, now }) {
  const eventDays = new Map(events.map((event) => [event.id, String(event.date).slice(0, 10)]));
  const stats = new Map();

  for (const [id, entry] of Object.entries(cache)) {
    const post = readHistory(id, entry, eventDays);
    if (!post || now - post.postedAt > HISTORY_DAYS * DAY_MS) continue;

    const current = stats.get(post.username) || { sameDay: 0, withEvent: 0, total: 0 };
    current.total += 1;
    if (post.hasEvent) current.withEvent += 1;
    if (post.sameDay) current.sameDay += 1;
    stats.set(post.username, current);
  }

  return stats;
}

/**
 * Escolhe os prioritários do dia: marcados à mão, novos (até 20% das vagas),
 * quem anuncia no mesmo dia e, se sobrar vaga, os demais novos.
 */
export function selectPriority({ profiles, cache, events, now, maxPriority }) {
  const stats = historyByProfile({ cache, events, now });
  const statOf = (profile) =>
    stats.get(profile.username) || { sameDay: 0, withEvent: 0, total: 0 };
  const isNew = (profile) => {
    const age = now - Date.parse(profile.addedAt || '');
    return age >= 0 && age < NEW_PROFILE_DAYS * DAY_MS;
  };

  const candidates = activeProfiles(profiles).filter((profile) => profile.priority !== false);
  const manual = candidates.filter((profile) => profile.priority === true);
  const others = candidates.filter((profile) => profile.priority !== true);

  const fresh = others
    .filter(isNew)
    .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
  const reserved = fresh.slice(0, Math.floor(NEW_PROFILE_SHARE * maxPriority));

  const sameDay = others
    .filter((profile) => !reserved.includes(profile) && statOf(profile).sameDay > 0)
    .sort((a, b) => {
      const x = statOf(a);
      const y = statOf(b);
      return (
        y.sameDay - x.sameDay ||
        y.withEvent - x.withEvent ||
        y.total - x.total ||
        a.username.localeCompare(b.username)
      );
    });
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

/**
 * Cota do dia: um valor fixo, menor só quando o que resta do ciclo não o
 * comporta. As duas leituras diárias de todos os perfis não são cortadas; o que
 * sobra depois delas define quantos prioritários cabem.
 */
export function planQuota({
  usageUsd,
  limitUsd,
  cycleEnd,
  now,
  activeProfiles: active,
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

  const base = (BASIC_ROW_USD * DAILY_READ_HOURS.length + DETAILS_RESERVE_USD) * active;
  const extraRounds = FULL_ROUNDS.filter((hour) => !DAILY_READ_HOURS.includes(hour)).length;
  const fits = Math.floor((quotaUsd - base) / (BASIC_ROW_USD * extraRounds));

  return {
    quotaUsd,
    maxPriority: Math.min(active, Math.max(0, fits)),
    rounds: FULL_ROUNDS,
    overBudget: base > quotaUsd,
  };
}

/**
 * Prioritários mais quem ainda não foi lido desde o último horário de leitura
 * geral já alcançado hoje. Assim, uma rodada perdida ou um lote com falha é
 * recuperado na rodada seguinte.
 */
export function selectRoundProfiles({ profiles, state, dayPlan, now }) {
  const { day, hour } = localParts(now);
  const enabled = profiles.filter((profile) => profile.enabled !== false);
  const known = new Set(activeProfiles(profiles).map((profile) => profile.username));
  const priority = (dayPlan?.priority || []).filter((username) => known.has(username));
  const chosen = new Set(priority);

  const readHour = DAILY_READ_HOURS.filter((value) => value <= hour).at(-1);
  if (readHour === undefined) return [...chosen];

  const readRound = roundId(day, readHour);
  for (const { username, restricted } of enabled) {
    const checkedAt = state.profiles[username]?.checkedAt;
    if (!checkedAt) {
      chosen.add(username);
      continue;
    }

    const last = localParts(new Date(checkedAt));
    const due = restricted
      ? now - Date.parse(checkedAt) >= RESTRICTED_INTERVAL_DAYS * DAY_MS
      : roundId(last.day, last.hour) < readRound;
    if (due) chosen.add(username);
  }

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
