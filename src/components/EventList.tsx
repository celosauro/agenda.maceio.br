import { Fragment, useState } from 'react';
import type { Event } from '../types/event';
import { EventCard } from './EventCard';

const PAGE_SIZE = 12;

interface EventListProps {
  events: Event[];
  totalCount: number;
  isFiltered: boolean;
  hasFeaturedEvent?: boolean;
  /** Ação de recuperação no estado vazio (ex: "Ver todos os eventos"). */
  onClearFilters?: () => void;
}

export function EventList({ events, totalCount, isFiltered, hasFeaturedEvent = false, onClearFilters }: EventListProps) {
  // A paginação reinicia quando o pai troca a `key` (mudança de filtros/busca).
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  if (events.length === 0 && !hasFeaturedEvent) {
    return (
      <div className="text-center py-20 px-4">
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-sky-100 to-sky-200 mb-6">
          <svg
            className="w-10 h-10 text-sky-500"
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
        <h3 className="text-xl font-bold text-gray-800 mb-2">
          Nenhum evento encontrado
        </h3>
        <p className="text-gray-500 max-w-md mx-auto">
          {isFiltered
            ? 'Tente ajustar os filtros ou buscar por outro termo para encontrar mais eventos.'
            : 'Não há eventos cadastrados no momento. Volte em breve!'}
        </p>
        {isFiltered && onClearFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-6 flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-sky-500 px-6 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
          >
            Ver todos os eventos
          </button>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Lista de eventos">
      {/* Contador de resultados */}
      <div 
        className="mb-6" 
        role="status" 
        aria-live="polite"
        aria-atomic="true"
      >
        <p className="text-sm text-gray-500">
          {isFiltered ? (
            <>
              Mostrando <span className="font-bold text-gray-700">{events.length}</span> de{' '}
              <span className="font-bold text-gray-700">{totalCount}</span> eventos
            </>
          ) : (
            <>
              <span className="font-bold text-gray-700">{events.length}</span> eventos encontrados
            </>
          )}
        </p>
      </div>

      {/* Próximos eventos — compacto no mobile (< sm), grid no desktop */}
      {events.length > 0 && (
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <span className="w-1 h-6 bg-gradient-to-b from-sky-400 to-sky-600 rounded-full"></span>
            Próximos Eventos
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {events.slice(0, visibleCount).map((event, index) => (
              <Fragment key={event.id}>
                {/* display:none remove do fluxo e da árvore de acessibilidade */}
                <div className="sm:hidden">
                  <EventCard event={event} variant="compact" priority={index === 0} />
                </div>
                <div className="hidden sm:block">
                  <EventCard event={event} priority={index === 0} />
                </div>
              </Fragment>
            ))}
          </div>

          {events.length > visibleCount && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="flex min-h-11 w-full max-w-xs items-center justify-center rounded-full border border-gray-200 bg-white px-6 text-sm font-semibold text-sky-600 shadow-sm transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
              >
                Carregar mais ({events.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Se não há mais eventos além do destaque */}
      {events.length === 0 && hasFeaturedEvent && (
        <div className="text-center py-8 text-gray-500">
          <p>Mais eventos em breve!</p>
        </div>
      )}
    </section>
  );
}
