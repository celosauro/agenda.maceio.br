/**
 * Título e description de evento usados em `<title>` e nas metatags.
 *
 * Espelho de `buildEventMetaTitle`/`buildEventMetaDescription` em
 * `scripts/lib/events.mjs`: a SPA e o HTML estático precisam produzir o mesmo
 * texto para o Google não ver duas versões da mesma página. O teste
 * `scripts/tests/parity/test-events-parity.mjs` compara os dois lados evento a evento.
 *
 * As datas são formatadas em UTC de propósito: o texto não pode mudar conforme
 * o fuso da máquina de build ou do visitante.
 */
import type { Event } from '../types/event';

type MetaEvent = Pick<Event, 'title' | 'date' | 'time' | 'description' | 'editorial'>;

const metaDayFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const metaFullDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const metaDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Limite prático do título; acima disso o Google trunca na SERP. */
export const EVENT_META_TITLE_MAX = 78;

/** Limite da description. */
export const EVENT_META_DESCRIPTION_MAX = 160;

function metaDate(value: string): Date {
  const [year, month, day] = String(value || '')
    .slice(0, 10)
    .split('-')
    .map(Number);
  return new Date(Date.UTC(year, (month || 1) - 1, day || 1));
}

/** "19 de dezembro" — usado no title do evento. */
export function formatMetaDay(value: string): string {
  return metaDayFormatter.format(metaDate(value));
}

/** "sábado, 19 de dezembro de 2026" — usado na description. */
export function formatMetaFullDate(value: string): string {
  return metaFullDateFormatter.format(metaDate(value));
}

/** "15 de dezembro de 2026" — usado em "Atualizado em". */
export function formatMetaDate(value: string): string {
  return metaDateFormatter.format(metaDate(value));
}

function truncate(text: string, max = EVENT_META_DESCRIPTION_MAX): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/** Evita "… em Maceió" duplicado quando o título já cita a cidade. */
function withCity(title: string): string {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  return /macei[oó]/i.test(clean) ? clean : `${clean} em Maceió`;
}

function eventTime(event: Pick<Event, 'date' | 'time'>): string | null {
  return event.time || event.date.match(/T(\d{2}:\d{2})/)?.[1] || null;
}

export function buildEventMetaTitle(event: Pick<Event, 'title' | 'date'>): string {
  const base = withCity(event.title);
  // A data fica sempre no título: dois eventos de mesmo nome em dias
  // diferentes precisam de titles distintos.
  const suffix = ` — ${formatMetaDay(event.date)} | Agenda Maceió`;
  const budget = EVENT_META_TITLE_MAX - suffix.length;
  return `${clampMetaTitle(base, budget)}${suffix}`;
}

/**
 * Corta o nome do evento sem deixar preposição solta antes da reticência
 * ("… Peças em…" vira "… Peças…").
 */
function clampMetaTitle(text: string, max: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean
    .slice(0, max - 1)
    .replace(/\s+\S*$/, '')
    .replace(/\s+(a|as|o|os|de|da|das|do|dos|em|na|nas|no|nos|com|e|para|por)$/i, '')}…`;
}

export function buildEventMetaDescription(
  event: MetaEvent,
  venueName: string | null = null,
): string {
  const summary = String(event.editorial || event.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  const time = eventTime(event);
  const lead = `${withCity(event.title)}, ${formatMetaFullDate(event.date)}${
    time ? `, às ${time}` : ''
  }${venueName ? ` — ${String(venueName).replace(/\s+/g, ' ').trim()}` : ''}.`;

  if (!summary) return truncate(lead);
  return truncate(`${lead} ${summary}`);
}
