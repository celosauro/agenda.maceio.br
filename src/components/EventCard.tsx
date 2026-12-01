import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Share2 } from 'lucide-react';
import type { Event } from '../types/event';
import { CategoryBadge } from './CategoryBadge';
import { EventImage } from './EventImage';
import { shareEvent } from '../utils/share';
import {
  formatShortDate,
  formatEventTime,
  getISODate,
  formatEventPrice,
  generateEventSlug,
} from '../utils/date';

interface EventCardProps {
  event: Event;
  variant?: 'compact' | 'default' | 'wide';
  /** Marca como candidato a LCP (primeiro item visível). */
  priority?: boolean;
}

function shareUrlFor(eventUrl: string): string {
  return `${window.location.origin}${eventUrl}`;
}

export function EventCard({ event, variant = 'default', priority = false }: EventCardProps) {
  const eventSlug = generateEventSlug(event.date, event.title);
  const eventUrl = `/evento/${eventSlug}`;

  // Card compacto (mobile < sm): horizontal, denso, um toque para abrir.
  // O compartilhar fica na página de detalhes para não virar alvo pequeno demais.
  if (variant === 'compact') {
    return (
      <article className="group bg-white rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 border border-gray-100 hover:border-sky-200">
        <Link to={eventUrl} className="flex gap-3 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 rounded-2xl">
          <div className="relative w-24 flex-none overflow-hidden rounded-xl bg-gradient-to-br from-sky-100 to-sky-50">
            <EventImage
              src={event.thumbnail}
              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
              priority={priority}
              aspectRatio="3 / 4"
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-gray-900 group-hover:text-sky-600 transition-colors line-clamp-2">
                {event.title}
              </h3>
              <div className="flex-none">
                <CategoryBadge category={event.category} size="sm" />
              </div>
            </div>

            <div className="flex items-center gap-2 text-gray-600">
              <CalendarDays className="h-4 w-4 flex-none text-sky-600" aria-hidden="true" />
              <time dateTime={getISODate(event.date)} className="text-sm font-medium">
                {formatShortDate(event.date)} • {formatEventTime(event)}
              </time>
            </div>

            <div className="flex items-center gap-2 text-gray-500">
              <MapPin className="h-4 w-4 flex-none text-sky-600" aria-hidden="true" />
              <span className="truncate text-sm">{event.location}</span>
            </div>

            <div className="mt-auto flex items-center justify-between pt-1">
              <span className={`text-sm font-bold ${event.price === null && !event.priceNote ? 'text-emerald-600' : 'text-gray-800'}`}>
                {formatEventPrice(event)}
              </span>
              <span className="text-sm font-semibold text-sky-600">
                Ver detalhes →
              </span>
            </div>
          </div>
        </Link>
      </article>
    );
  }

  // Card horizontal (wide) - estilo Open Event
  if (variant === 'wide') {
    return (
      <article className="group bg-white rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden border border-gray-100 hover:border-sky-200">
        <div className="flex flex-col sm:flex-row">
          {/* Imagem lateral */}
          <div className="relative sm:w-48 aspect-[3/4] sm:aspect-auto overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50 flex-shrink-0">
            <Link to={eventUrl} className="block w-full h-full">
              <EventImage
                src={event.thumbnail}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                priority={priority}
              />
            </Link>
          </div>

          {/* Conteúdo */}
          <div className="flex-1 p-5 flex flex-col justify-between">
            <div>
              <Link to={eventUrl} className="block group/link">
                <h3 className="text-lg font-bold text-gray-900 group-hover/link:text-sky-600 transition-colors line-clamp-2 mb-2">
                  {event.title}
                </h3>
              </Link>
              
              <div className="flex items-center gap-2 text-gray-600 mb-2">
                <CalendarDays className="w-4 h-4 text-sky-600" />
                <time dateTime={getISODate(event.date)} className="text-sm font-medium">
                  {formatShortDate(event.date)} às {formatEventTime(event)}
                </time>
              </div>

              <div className="flex items-center gap-2 text-gray-500 mb-3">
                <MapPin className="w-4 h-4 text-sky-600" />
                <address className="text-sm not-italic truncate">{event.location}</address>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-gray-100">
              <div className="flex items-center gap-3">
                <CategoryBadge category={event.category} size="sm" />
                <span className={`text-sm font-bold ${event.price === null && !event.priceNote ? 'text-emerald-600' : 'text-gray-800'}`}>
                  {formatEventPrice(event)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    void shareEvent({ title: event.title, url: shareUrlFor(eventUrl) });
                  }}
                  className="tap-zone rounded-full text-gray-400 hover:text-sky-500 hover:bg-sky-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  aria-label="Compartilhar evento"
                >
                  <Share2 className="w-5 h-5" aria-hidden="true" />
                </button>
                <Link
                  to={eventUrl}
                  className="flex min-h-11 items-center px-4 bg-sky-500 hover:bg-sky-600 text-white text-sm font-medium rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
                >
                  Ver detalhes
                </Link>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }

  // Card padrão (vertical) - grid de 3 colunas
  return (
    <article className="group bg-white rounded-2xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden border border-gray-100 hover:border-sky-200 flex flex-col h-full">
      <Link to={eventUrl} className="block flex-1 flex flex-col">
        {/* Imagem */}
        <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50">
          <EventImage
            src={event.thumbnail}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            priority={priority}
          />
          {/* Badge sobreposto */}
          <div className="absolute top-3 left-3">
            <CategoryBadge category={event.category} size="sm" />
          </div>
          {/* Preço no canto */}
          <div className="absolute bottom-3 right-3">
            <span className={`px-3 py-1 rounded-full text-sm font-bold shadow-lg ${
              event.price === null && !event.priceNote
                ? 'bg-emerald-500 text-white' 
                : 'bg-white text-gray-900'
            }`}>
              {formatEventPrice(event)}
            </span>
          </div>
        </div>

        {/* Conteúdo */}
        <div className="p-4 flex-1 flex flex-col">
          <h3 className="text-base font-bold text-gray-900 group-hover:text-sky-600 transition-colors line-clamp-2 min-h-[2.6em] mb-3">
            {event.title}
          </h3>

          <div className="space-y-2 mt-auto">
            <div className="flex items-center gap-2 text-gray-600">
              <CalendarDays className="w-4 h-4 text-sky-600 flex-shrink-0" />
              <time dateTime={getISODate(event.date)} className="text-sm">
                {formatShortDate(event.date)} • {formatEventTime(event)}
              </time>
            </div>

            <div className="flex items-center gap-2 text-gray-500">
              <MapPin className="w-4 h-4 text-sky-600 flex-shrink-0" />
              <address className="text-sm not-italic truncate">{event.location}</address>
            </div>
          </div>
        </div>
      </Link>

      {/* Footer com ações */}
      <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            void shareEvent({ title: event.title, url: shareUrlFor(eventUrl) });
          }}
          className="tap-zone -my-3 -ml-4 rounded-full text-gray-400 hover:text-sky-500 hover:bg-white transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          aria-label="Compartilhar evento"
        >
          <Share2 className="w-5 h-5" aria-hidden="true" />
        </button>
        <Link
          to={eventUrl}
          className="flex min-h-11 items-center px-2 text-sky-600 hover:text-sky-700 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 rounded-lg"
        >
          Ver detalhes →
        </Link>
      </div>
    </article>
  );
}
