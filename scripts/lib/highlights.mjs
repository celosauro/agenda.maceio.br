/**
 * Regras de destaques do carrossel da home.
 *
 * A janela é sempre o fim de semana em curso em America/Maceio:
 * - sexta 00:00 → domingo 23:59;
 * - na madrugada de segunda (até 06:00) ainda vale o fim de semana encerrado,
 *   espelhando `isThisWeekend` de src/utils/date.ts;
 * - eventos já encerrados ficam de fora (`isUpcomingDate`).
 *
 * Mantenha esta regra em sincronia com src/utils/weekendHighlights.ts. A versão
 * do navegador usa o relógio local; aqui usamos explicitamente o fuso de
 * Maceió para que a coleta no CI (UTC) produza o mesmo resultado.
 */
import { isMadrugada, isUpcomingDate, parseLocalDate, todayISO } from './events.mjs';

/** Limite de slides do carrossel (mesmo valor de src/utils/weekendHighlights.ts). */
export const WEEKEND_HIGHLIGHTS_LIMIT = 8;

function datePart(value) {
  return String(value || '').slice(0, 10);
}

function addDaysISO(dateISO, days) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function byProximity(a, b) {
  const delta = parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime();
  if (delta !== 0) return delta;
  return a.title.localeCompare(b.title, 'pt-BR');
}

/**
 * Uma data está na janela de sexta a domingo do fim de semana em curso.
 * `now` é injetável para testes; em produção usa o relógio do processo.
 */
export function isWeekendDate(value, now = new Date()) {
  const date = datePart(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

  const today = todayISO(now);
  // Na madrugada o "dia efetivo" ainda é ontem: segunda 00:30 continua
  // enxergando o fim de semana que acabou de terminar.
  const reference = isMadrugada(now) ? addDaysISO(today, -1) : today;
  const day = new Date(`${reference}T12:00:00Z`).getUTCDay();

  let offset;
  if (day === 5) offset = 0; // sexta
  else if (day === 6) offset = -1; // sábado
  else if (day === 0) offset = -2; // domingo
  else offset = (5 - day + 7) % 7; // próxima sexta

  const start = addDaysISO(reference, offset);
  const end = addDaysISO(start, 2);
  return date >= start && date <= end;
}

/**
 * Eventos que ainda não encerraram e caem no fim de semana em curso.
 * Usada pela coleta para decidir quais eventos viram destaque.
 */
export function selectUpcomingWeekend(events, now = new Date()) {
  const today = todayISO(now);
  return events.filter(
    (event) => isUpcomingDate(event, today, now) && isWeekendDate(event.date, now),
  );
}

/**
 * Destaques do próximo fim de semana, na mesma forma da SPA:
 * - eventos passados fora;
 * - se houver eventos com `destaque === "sim"` na janela, só eles entram;
 * - sem curadoria na janela, entram todos os eventos do fim de semana;
 * - ordem de proximidade (data + hora), título como desempate;
 * - limitado a `WEEKEND_HIGHLIGHTS_LIMIT`.
 */
export function selectWeekendHighlights(
  events,
  now = new Date(),
  limit = WEEKEND_HIGHLIGHTS_LIMIT,
) {
  const weekend = selectUpcomingWeekend(events, now);
  const curated = weekend.filter((event) => event.destaque === 'sim');

  return (curated.length > 0 ? curated : weekend).sort(byProximity).slice(0, limit);
}

/**
 * Processa os destaques de uma coleta: eventos do fim de semana em curso
 * recebem `destaque: "sim"`; todos os demais, `destaque: "nao"`.
 *
 * Retorna uma nova lista (sem mutar a recebida), preservando ordem e demais
 * campos. O limite de 8 é aplicado apenas na seleção do carrossel.
 */
export function markWeekendHighlights(events, now = new Date()) {
  const today = todayISO(now);

  return events.map((event) => {
    const isWeekend =
      isUpcomingDate(event, today, now) && isWeekendDate(event.date, now);

    return { ...event, destaque: isWeekend ? 'sim' : 'nao' };
  });
}
