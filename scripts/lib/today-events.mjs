/**
 * Seleção dos eventos do dia corrente para o carrossel "Rola hoje".
 *
 * A janela espelha `isToday` de `src/utils/date.ts`:
 * - o dia é sempre o de America/Maceio, para o build/execução em UTC não
 *   escorregar de data;
 * - na madrugada (00:00–05:59) a noite anterior ainda conta como "hoje",
 *   como na página `/eventos-hoje/`;
 * - eventos já encerrados ficam de fora pela regra de `isUpcomingDate`.
 */

import { isMadrugada, isUpcomingDate, todayISO } from './events.mjs';

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });

function datePart(value) {
  return String(value || '').slice(0, 10);
}

function addDaysISO(dateISO, days) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * A data cai no dia corrente em Maceió. `now` é injetável para os testes; em
 * produção usa o relógio do processo.
 */
export function isTodayDate(value, now = new Date()) {
  const date = datePart(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

  const today = todayISO(now);
  if (date === today) return true;

  return isMadrugada(now) && date === addDaysISO(today, -1);
}

/**
 * Eventos de hoje que ainda não encerraram. Na madrugada, os eventos noturnos
 * de ontem continuam válidos (mesma extensão usada pelo site).
 */
export function selectTodayEvents(events, now = new Date()) {
  const today = todayISO(now);
  return events.filter(
    (event) => isUpcomingDate(event, today, now) && isTodayDate(event.date, now),
  );
}

/**
 * Rótulo do dia, ex.: "Sexta, 11 de dezembro". A data é montada ao meio-dia
 * UTC para não depender do fuso da máquina.
 */
export function todayLabel(now = new Date()) {
  const today = todayISO(now);
  const date = new Date(`${today}T12:00:00Z`);
  const weekday = WEEKDAY.format(date).replace(/-feira$/i, '');
  const month = MONTH.format(date);

  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${date.getUTCDate()} de ${month}`;
}
