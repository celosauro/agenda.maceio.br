import { useState } from 'react';
import type { Event } from '../types/event';
import { orderEventsForDisplay } from '../utils/sponsors.ts';
import { EventCard } from './EventCard';

const PAGE_SIZE = 12;

export { PAGE_SIZE };

interface EventListProps {
  events: Event[];
  isFiltered: boolean;
  hasFeaturedEvent?: boolean;
  /** Ação de recuperação no estado vazio (ex: "Ver todos os eventos"). */
  onClearFilters?: () => void;
  /** Mensagem específica do estado vazio; sobrescreve o texto padrão. */
  emptyMessage?: string;
  /** Ação específica do estado vazio; sobrescreve "Ver todos os eventos". */
  emptyAction?: { label: string; onClick: () => void };
  /**
   * Paginação inicial expandida: usado na volta dos detalhes para garantir
   * que o card de origem (além da primeira página) exista no DOM.
   */
  initialVisibleCount?: number;
  /**
   * Título da seção. `null` oculta o título (ex.: modo busca, que já tem
   * um cabeçalho de resultados próprio).
   */
  heading?: string | null;
}

export function EventList({ events, isFiltered, hasFeaturedEvent = false, onClearFilters, emptyMessage, emptyAction, initialVisibleCount, heading = 'Próximos Eventos' }: EventListProps) {
  // A paginação reinicia quando o pai troca a `key` (mudança de filtros/busca).
  const [visibleCount, setVisibleCount] = useState(initialVisibleCount ?? PAGE_SIZE);
  // Vitrine patrocinada: fixa o primeiro card sem criar seção extra.
  const orderedEvents = orderEventsForDisplay(events);

  if (events.length === 0 && !hasFeaturedEvent) {
    return (
      <div className="text-center py-20 px-4">
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-sky-100 to-sky-200 mb-6 dark:from-sky-900/50 dark:to-sky-900/20">
          <svg
            className="w-10 h-10 text-sky-500 dark:text-sky-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
        <h3 className="text-xl font-bold text-gray-800 mb-2 dark:text-slate-100">
          Nenhum evento encontrado
        </h3>
        <p className="text-gray-500 max-w-md mx-auto dark:text-slate-400">
          {emptyMessage ??
            (isFiltered
              ? 'Tente ajustar os filtros ou buscar por outro termo para encontrar mais eventos.'
              : 'Não há eventos cadastrados no momento. Volte em breve!')}
        </p>
        {emptyAction ? (
          <button
            type="button"
            onClick={emptyAction.onClick}
            className="mt-6 flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-sky-500 px-6 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            {emptyAction.label}
          </button>
        ) : (
          isFiltered &&
          onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-6 flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-sky-500 px-6 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
            >
              Ver todos os eventos
            </button>
          )
        )}
      </div>
    );
  }

  return (
    <section aria-label="Lista de eventos">
      {/* Próximos eventos — compacto no mobile (< sm), grid no desktop */}
      {events.length > 0 && (
        <div>
          {heading !== null && (
            <h2 className="text-lg font-bold text-gray-900 mb-3 flex items-center gap-2 dark:text-slate-100">
              <span className="w-1 h-6 bg-gradient-to-b from-sky-400 to-sky-600 rounded-full"></span>
              {heading}
            </h2>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {orderedEvents.slice(0, visibleCount).map((event, index) => (
              <EventCard key={event.id} event={event} priority={index === 0} />
            ))}
          </div>

          {orderedEvents.length > visibleCount && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c: number) => c + PAGE_SIZE)}
                className="flex min-h-11 w-full max-w-xs items-center justify-center rounded-full border border-gray-200 bg-white px-6 text-sm font-semibold text-sky-600 shadow-sm transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-950"
              >
                Carregar mais ({orderedEvents.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Se não há mais eventos além do destaque */}
      {events.length === 0 && hasFeaturedEvent && (
        <div className="text-center py-8 text-gray-500 dark:text-slate-400">
          <p>Mais eventos em breve!</p>
        </div>
      )}
    </section>
  );
}
