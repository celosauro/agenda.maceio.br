/**
 * Onde um evento aparece na home: lista padrão (próximos 7 dias) e carrossel do
 * fim de semana. Só descreve as regras do site; não muda nenhuma delas.
 */
import { todayISO } from '../../lib/events.mjs';
import {
  isWeekendDate,
  selectUpcomingWeekend,
  selectWeekendHighlights,
} from '../../lib/highlights.mjs';

/** Mesma janela de `isWithinNextDays` (src/utils/date.ts), o filtro padrão da home. */
export const DEFAULT_LIST_DAYS = 7;

const NOWHERE = {
  list: 'none',
  listFrom: null,
  carousel: 'none',
  carouselFrom: null,
};

function addDays(date, days) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** Carrossel de agora, calculado uma vez para todos os eventos. */
export function highlightsContext(events, now) {
  // O fim de semana em curso começa no máximo 3 dias atrás (madrugada de
  // segunda). Descartar os antigos aqui poupa a conta de fuso em cada um.
  const oldest = addDays(todayISO(now), -3);
  const recent = events.filter((event) => String(event.date ?? '').slice(0, 10) >= oldest);
  return {
    ids: new Set(selectWeekendHighlights(recent, now).map((event) => event.id)),
    curated: selectUpcomingWeekend(recent, now).some((event) => event.destaque === 'sim'),
  };
}

function carouselOf(event, date, highlights, now) {
  if (highlights.ids.has(event.id)) return { carousel: 'in', carouselFrom: null };
  if (isWeekendDate(date, now)) {
    const outranked = highlights.curated && event.destaque !== 'sim';
    return { carousel: outranked ? 'not-curated' : 'full', carouselFrom: null };
  }
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday >= 1 && weekday <= 4) return { carousel: 'weekday', carouselFrom: null };
  // A janela de sexta a domingo passa a valer na segunda-feira da mesma semana.
  return { carousel: 'later', carouselFrom: addDays(date, -((weekday + 6) % 7)) };
}

/** `event` é o efetivo (de `buildEvents`), ou null se não está na agenda. */
export function eventVisibility(event, { upcoming, today, now, highlights }) {
  const date = String(event?.date ?? '').slice(0, 10);
  if (!event || !upcoming || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NOWHERE;
  const inList = date <= addDays(today, DEFAULT_LIST_DAYS - 1);
  return {
    list: inList ? 'default' : 'later',
    listFrom: inList ? null : addDays(date, 1 - DEFAULT_LIST_DAYS),
    ...carouselOf(event, date, highlights, now),
  };
}
