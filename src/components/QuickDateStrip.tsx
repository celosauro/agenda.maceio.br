import { DATE_FILTERS } from './FilterBar';
import type { DateFilter } from '../types/event';

interface QuickDateStripProps {
  selected: DateFilter;
  onChange: (filter: DateFilter) => void;
}

/**
 * Faixa sticky de chips de data para mobile (< lg).
 * Evita abrir o bottom-sheet para a ação mais comum ("ver só hoje/amanhã").
 * O sheet continua acessível pelo gatilho fixo (filtros completos).
 */
export function QuickDateStrip({ selected, onChange }: QuickDateStripProps) {
  return (
    <nav
      aria-label="Filtro rápido por data"
      className="sticky top-16 sm:top-20 z-20 -mx-4 mb-4 border-b border-gray-100 bg-gray-50/95 px-4 py-2 backdrop-blur lg:hidden"
    >
      <div
        role="radiogroup"
        aria-label="Filtrar por data"
        className="flex gap-2 overflow-x-auto scrollbar-hide"
      >
        {DATE_FILTERS.map((filter) => {
          const isSelected = selected === filter.value;
          return (
            <button
              key={filter.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(filter.value)}
              className={`
                flex min-h-11 flex-none items-center rounded-full px-4 text-sm font-medium transition-colors
                focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2
                ${isSelected
                  ? 'bg-sky-500 text-white shadow-md'
                  : 'border border-gray-200 bg-white text-gray-600 hover:border-sky-300 hover:bg-sky-50'}
              `}
            >
              {filter.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
