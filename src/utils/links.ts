import type { Event } from '../types/event';
import { parseLocalDate } from './date';

/**
 * Deep link para rota no Google Maps a partir do endereço do evento.
 * Usar `directions` para abrir direto no modo navegação (padrão em mobile).
 */
export function mapsDirectionsUrl(event: Pick<Event, 'address' | 'location'>): string {
  const query = event.address?.trim() || `${event.location}, Maceió - AL`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Converte Date para o formato compacto do Google Calendar (YYYYMMDDTHHMMSS). */
function toGoogleCalendarStamp(date: Date): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}${pad2(date.getMinutes())}00`
  );
}

/** Converte Date para o formato all-day do Google Calendar (YYYYMMDD). */
function toGoogleCalendarDay(date: Date): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

/**
 * Link "Adicionar ao calendário" do Google Calendar.
 * Eventos com horário definido duram 2h; sem horário, entra como all-day.
 */
export function googleCalendarUrl(event: Event): string {
  const start = parseLocalDate(event.date);
  const hasTime = /\d{2}:\d{2}/.test(event.date) || Boolean(event.time);

  const dates = hasTime
    ? `${toGoogleCalendarStamp(start)}/${toGoogleCalendarStamp(
        new Date(start.getTime() + 2 * 60 * 60 * 1000),
      )}`
    : `${toGoogleCalendarDay(start)}/${toGoogleCalendarDay(
        new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1),
      )}`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates,
    location: event.address || event.location,
    details: event.description.slice(0, 500),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
