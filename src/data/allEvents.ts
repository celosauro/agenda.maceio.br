import type { Event } from '../types/event';
import sheetsEvents from './events.json';
import instagramEvents from './instagram-events.json';
import editorialNotes from './editorial-notes.json';
import editorialTitles from './editorial-titles.json';
import hiddenEventIds from './hidden-event-ids.json';

// Atenção: scripts/lib/events.mjs replica esta normalização/dedupe para as
// páginas estáticas e para os cards de compartilhamento. Mantenha em sincronia.
const EDITORIAL_NOTES = editorialNotes as Record<string, string>;
const EDITORIAL_TITLES = editorialTitles as Record<string, string>;
const HIDDEN_EVENT_IDS = new Set(hiddenEventIds as string[]);

function normalizeDate(date: string, time?: string | null): string {
  if (!date) return date;

  // Já tem horário embutido.
  if (/T\d{2}:\d{2}/.test(date)) return date;

  // Data pura + campo time separado (formato antigo do Google Sheets).
  if (time && /^\d{2}:\d{2}/.test(time)) {
    return `${date}T${time.slice(0, 5)}:00`;
  }

  return date;
}

function normalizeEvent(event: Event, source: Event['source']): Event {
  const timeFromDate = event.date.match(/T(\d{2}:\d{2})/)?.[1] ?? null;

  return {
    ...event,
    date: normalizeDate(event.date, event.time),
    time: event.time ?? timeFromDate,
    source: event.source ?? source,
    editorial: EDITORIAL_NOTES[event.id] ?? event.editorial,
  };
}

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function dedupeKey(event: Event): string {
  const date = event.date.slice(0, 10);
  return `${date}|${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
}

const sheets = (sheetsEvents as Event[]).map((event) => normalizeEvent(event, 'sheets'));
const instagram = (instagramEvents as Event[]).map((event) => normalizeEvent(event, 'instagram'));

// Google Sheets tem prioridade: entram primeiro e vencem a deduplicação.
const merged: Event[] = [];
const seen = new Set<string>();

for (const event of [...sheets, ...instagram]) {
  if (HIDDEN_EVENT_IDS.has(event.id)) continue;

  const key = dedupeKey(event);
  if (seen.has(key)) continue;

  seen.add(key);
  merged.push(event);
}

// Títulos editados manualmente vencem o texto extraído do Instagram. Aplicamos
// depois do dedupe para não alterar a chave usada no agrupamento.
const withEditorialTitles = merged.map((event) => ({
  ...event,
  title: EDITORIAL_TITLES[event.id] ?? event.title,
}));

withEditorialTitles.sort((a, b) => {
  const dateA = new Date(a.date).getTime();
  const dateB = new Date(b.date).getTime();
  if (dateA !== dateB) return dateA - dateB;
  return a.title.localeCompare(b.title, 'pt-BR');
});

export const allEvents: Event[] = withEditorialTitles;
