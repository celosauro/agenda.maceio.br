import { Link, useLocation } from 'react-router-dom';
import { useState } from 'react';
import type { MouseEvent } from 'react';
import { CalendarDays, MapPin, Share2 } from 'lucide-react';
import type { Event } from '../types/event';
import { CategoryBadge } from './CategoryBadge';
import { SponsorBadge } from './SponsorBadge';
import { EventImage } from './EventImage';
import { getDanceStyle } from '../utils/danceStyles';
import { eventShareImageUrl, shareEvent } from '../utils/share';
import { saveLastVisited } from '../utils/lastVisited';
import { venueNameForEvent, venuePathForEvent } from '../data/venues';
import {
  formatShortDate,
  formatEventTime,
  getISODate,
  formatEventPrice,
  generateEventSlug,
} from '../utils/date';

interface EventCardProps {
  event: Event;
  variant?: 'default' | 'wide';
  /** Marca como candidato a LCP (primeiro item visível). */
  priority?: boolean;
}

function shareUrlFor(eventUrl: string): string {
  return `${window.location.origin}${eventUrl}`;
}

/**
 * Chips de estilo de dança (no máximo dois). Ficam como texto no card: o
 * conteúdo principal já é um link para o evento, e link dentro de link não é
 * válido.
 */
function DanceStyleChips({ styles }: { styles?: string[] }) {
  const resolved = (styles ?? [])
    .map((key) => getDanceStyle(key))
    .filter((style): style is NonNullable<typeof style> => Boolean(style))
    .slice(0, 2);

  if (resolved.length === 0) return null;

  return (
    <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Estilos de dança">
      {resolved.map((style) => (
        <li
          key={style.key}
          className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2 py-0.5 text-[11px] font-medium text-fuchsia-900 dark:border-fuchsia-900/60 dark:bg-fuchsia-950/40 dark:text-fuchsia-100"
        >
          {style.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Registra o card ativado (bubbling cobre imagem, título e "Ver detalhes")
 * para que a home restaure foco/scroll quando o usuário voltar dos detalhes.
 */
function rememberCard(eventSlug: string, search: string): void {
  saveLastVisited(eventSlug, search);
}

export function EventCard({ event, variant = 'default', priority = false }: EventCardProps) {
  const eventSlug = generateEventSlug(event.date, event.title);
  // O GitHub Pages serve cada evento como diretório (index.html); a barra
  // final evita um 301 em todo clique/compartilhamento.
  const eventUrl = `/evento/${eventSlug}/`;
  const venuePath = venuePathForEvent(event);
  const venueLabel = venueNameForEvent(event);

  // Query da lista atual (não `window.location`: o Link já navegou quando o
  // clique borbulha até o card). Usada para restaurar só a mesma lista.
  const { search: listSearch } = useLocation();

  // Só registra navegação real por clique simples no link do evento: ignora
  // cliques com modificador (nova aba) e cliques fora de um link de detalhe
  // (ex.: Compartilhar). Sem isso, um F5 posterior poderia "saltar" para um
  // card que o usuário nem abriu.
  // Obs.: não dá para usar `defaultPrevented` — o Link do React Router chama
  // preventDefault antes do clique borbulhar até o card.
  const handleCardClick = (click: MouseEvent<HTMLElement>) => {
    if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) {
      return;
    }
    if (!(click.target as HTMLElement).closest('a[href^="/evento/"]')) return;
    rememberCard(eventSlug, listSearch);
  };

  // Opção B: a moldura acompanha a proporção real do flyer (sem corte).
  // Estado inicial 16/10 mantém a dobra estável durante o carregamento.
  const [imageAspect, setImageAspect] = useState('16 / 10');

  // Card horizontal (wide) - estilo Open Event
  if (variant === 'wide') {
    return (
      <article
        id={`evento-${eventSlug}`}
        tabIndex={-1}
        onClick={handleCardClick}
        className="group bg-white rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden border border-gray-100 hover:border-sky-200 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-700"
      >
        <div className="flex flex-col sm:flex-row">
          {/* Imagem lateral */}
          <div
            data-event-image-frame
            className="relative sm:w-48 aspect-[3/4] sm:aspect-auto overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50 flex-shrink-0 dark:from-sky-900/40 dark:to-slate-900"
          >
            <Link to={eventUrl} className="block w-full h-full">
              <EventImage
                src={event.thumbnail}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                priority={priority}
                sizes="(min-width: 640px) 192px, 100vw"
              />
            </Link>
          </div>

          {/* Conteúdo */}
          <div className="flex-1 p-5 flex flex-col justify-between">
            <div>
              <Link to={eventUrl} className="block group/link">
                <h3 className="text-lg font-bold text-gray-900 group-hover/link:text-sky-600 transition-colors line-clamp-2 mb-2 dark:text-slate-100 dark:group-hover/link:text-sky-400">
                  {event.title}
                </h3>
              </Link>

              <DanceStyleChips styles={event.danceStyles} />
              
              <div className="flex items-center gap-2 text-gray-600 mb-2 dark:text-slate-300">
                <CalendarDays className="w-4 h-4 text-sky-600" />
                <time dateTime={getISODate(event.date)} className="text-sm font-medium">
                  {formatShortDate(event.date)} às {formatEventTime(event)}
                </time>
              </div>

              <div className="flex items-center gap-2 text-gray-500 mb-3 dark:text-slate-400">
                <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <address className="text-sm not-italic truncate">
                  {venuePath ? (
                    <Link
                      to={venuePath}
                      className="tap-zone -my-3 max-w-full min-w-0 justify-start text-left hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                    >
                      <span className="min-w-0 truncate">{venueLabel}</span>
                    </Link>
                  ) : (
                    venueLabel
                  )}
                </address>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <CategoryBadge category={event.category} size="sm" />
                {event.sponsor && <SponsorBadge />}
                <span className={`text-sm font-bold ${event.price === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-800 dark:text-slate-100'}`}>
                  {formatEventPrice(event)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    void shareEvent({
                      title: event.title,
                      url: shareUrlFor(eventUrl),
                      imageUrl: eventShareImageUrl(eventSlug),
                    });
                  }}
                  className="tap-zone rounded-full text-gray-400 hover:text-sky-500 hover:bg-sky-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:text-sky-400 dark:hover:bg-sky-900/20"
                  aria-label="Compartilhar evento"
                >
                  <Share2 className="w-5 h-5" aria-hidden="true" />
                </button>
                <Link
                  to={eventUrl}
                  className="flex min-h-11 items-center px-4 bg-sky-500 hover:bg-sky-600 text-white text-sm font-medium rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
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
    <article
      id={`evento-${eventSlug}`}
      tabIndex={-1}
      onClick={handleCardClick}
      className="group bg-white rounded-2xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden border border-gray-100 hover:border-sky-200 flex flex-col h-full focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-700"
    >
      <div className="flex flex-1 flex-col">
        <Link to={eventUrl} className="block">
          {/* Imagem — moldura acompanha a proporção real do flyer (sem corte) */}
          <div
            data-event-image-frame
            className="relative w-full overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50 dark:from-sky-900/40 dark:to-slate-900"
            style={{ aspectRatio: imageAspect }}
          >
            <EventImage
              src={event.thumbnail}
              className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
              priority={priority}
              aspectRatio={imageAspect}
              sizes="(min-width: 1024px) 380px, (min-width: 640px) 45vw, 92vw"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setImageAspect(`${img.naturalWidth} / ${img.naturalHeight}`);
                }
              }}
            />
            {/* Badge sobreposto */}
            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
              <CategoryBadge category={event.category} size="sm" />
              {event.sponsor && <SponsorBadge />}
            </div>
            {/* Preço no canto */}
            <div className="absolute bottom-3 right-3">
              <span className={`px-3 py-1 rounded-full text-sm font-bold shadow-lg ${
                event.price === 0
                  ? 'bg-emerald-500 text-white' 
                  : 'bg-white text-gray-900 dark:bg-slate-800 dark:text-slate-100'
              }`}>
                {formatEventPrice(event)}
              </span>
            </div>
          </div>
        </Link>

        {/* Conteúdo */}
        <div className="p-4 flex-1 flex flex-col">
          <Link to={eventUrl} className="block">
            <h3 className="text-base font-bold text-gray-900 group-hover:text-sky-600 transition-colors line-clamp-2 min-h-[2.6em] mb-3 dark:text-slate-100 dark:group-hover:text-sky-400">
              {event.title}
            </h3>
          </Link>

          <DanceStyleChips styles={event.danceStyles} />

          <div className="space-y-2 mt-auto">
            <div className="flex items-center gap-2 text-gray-600 dark:text-slate-300">
              <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0" />
              <time dateTime={getISODate(event.date)} className="text-sm">
                {formatShortDate(event.date)} • {formatEventTime(event)}
              </time>
            </div>

            <div className="flex items-center gap-2 text-gray-500 dark:text-slate-400">
              <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0" />
              <address className="text-sm not-italic truncate">
                {venuePath ? (
                  <Link
                    to={venuePath}
                    className="tap-zone -my-3 max-w-full min-w-0 justify-start text-left hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                  >
                    <span className="min-w-0 truncate">{venueLabel}</span>
                  </Link>
                ) : (
                  venueLabel
                )}
              </address>
            </div>
          </div>
        </div>
      </div>

      {/* Footer com ações */}
      <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50/50 dark:border-slate-800 dark:bg-slate-900/50">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            void shareEvent({
              title: event.title,
              url: shareUrlFor(eventUrl),
              imageUrl: eventShareImageUrl(eventSlug),
            });
          }}
          className="tap-zone -my-3 -ml-4 rounded-full text-gray-400 hover:text-sky-500 hover:bg-white transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:text-sky-400 dark:hover:bg-slate-800"
          aria-label="Compartilhar evento"
        >
          <Share2 className="w-5 h-5" aria-hidden="true" />
        </button>
        <Link
          to={eventUrl}
          className="flex min-h-11 items-center px-2 text-sky-600 hover:text-sky-700 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 rounded-lg dark:text-sky-400 dark:hover:text-sky-300 dark:focus-visible:ring-offset-slate-950"
        >
          Ver detalhes →
        </Link>
      </div>
    </article>
  );
}
