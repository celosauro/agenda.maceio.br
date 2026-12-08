import { EventCategory, CATEGORY_CONFIG } from '../types/event';
import type { DateFilter } from '../types/event';
import type { DanceFilterOption } from '../hooks/useEventFilters';
import { DATE_FILTERS } from '../utils/dateFilters';

interface CategoryFilterProps {
  selectedCategories: EventCategory[];
  onCategoryToggle: (category: EventCategory) => void;
}

interface DanceStyleFilterProps {
  selected: string[];
  onToggle: (value: string) => void;
  styles: DanceFilterOption[];
  families: DanceFilterOption[];
}

interface DateFilterBarProps {
  selectedDateFilter: DateFilter;
  onDateFilterChange: (filter: DateFilter) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

interface ClearFiltersButtonProps {
  onClear: () => void;
}

/**
 * Ação de recuperação compartilhada entre o card de data e o modo busca
 * (onde o filtro de data não é exibido).
 */
export function ClearFiltersButton({ onClear }: ClearFiltersButtonProps) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm text-sky-600 font-medium hover:text-sky-700 hover:bg-sky-50 focus:outline-none focus:underline transition-colors dark:text-sky-400 dark:hover:text-sky-300 dark:hover:bg-sky-900/20"
    >
      <svg
        className="w-3.5 h-3.5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
      Limpar filtros
    </button>
  );
}

export function CategoryFilter({
  selectedCategories,
  onCategoryToggle,
}: CategoryFilterProps) {
  const categories = Object.values(EventCategory);

  return (
    <fieldset>
      <legend className="text-sm font-semibold text-gray-700 dark:text-slate-300 mb-3">
        Explore por categoria
      </legend>
      
      {/* Grid de Categorias - preenche todo o espaço */}
      <div 
        className="grid grid-cols-4 sm:grid-cols-8 gap-2"
        role="group" 
        aria-label="Filtrar por categorias"
      >
        {categories.map((category) => {
          const isSelected = selectedCategories.includes(category);
          const config = CATEGORY_CONFIG[category];
          
          return (
            <button
              key={category}
              type="button"
              onClick={() => onCategoryToggle(category)}
              className={`
                flex flex-col items-center justify-center gap-1.5 p-2 sm:p-3 rounded-xl border transition-colors duration-200
                focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950
                aspect-square
                ${isSelected
                  ? 'border-sky-400 bg-gradient-to-br from-sky-100 to-sky-200 dark:border-sky-500 dark:from-sky-900/50 dark:to-sky-900/30'
                  : 'border-gray-200 bg-white hover:border-sky-300 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-600 dark:hover:bg-sky-900/20'
                }
              `}
              aria-pressed={isSelected}
            >
              {/* Ícone SVG com fundo colorido */}
              <div className={`
                w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center transition-colors duration-200
                ${isSelected ? 'bg-sky-500' : 'bg-gray-100 dark:bg-slate-800'}
              `}>
                <svg
                  className={`w-4 h-4 sm:w-5 sm:h-5 ${isSelected ? 'text-white' : 'text-sky-600 dark:text-sky-400'}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d={config.icon}
                  />
                </svg>
              </div>
              
              {/* Label */}
              <span className={`
                text-[11px] sm:text-xs font-medium text-center leading-tight
                ${isSelected ? 'text-gray-800 dark:text-slate-100' : 'text-gray-600 dark:text-slate-300'}
              `}>
                {config.label}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Chips de estilo de dança. Só aparecem quando há evento futuro com estilo
 * identificado; a família é um atalho exibido apenas quando agrega 2+ eventos,
 * para não duplicar um único estilo.
 */
export function DanceStyleFilter({
  selected,
  onToggle,
  styles,
  families,
}: DanceStyleFilterProps) {
  if (styles.length === 0) return null;

  const visibleFamilies = families.filter((family) => family.count >= 2);

  const renderChip = (option: DanceFilterOption, hint: string) => {
    const isSelected = selected.includes(option.value);

    return (
      <button
        key={option.value}
        type="button"
        onClick={() => onToggle(option.value)}
        aria-pressed={isSelected}
        className={`
          inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors
          focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950
          ${
            isSelected
              ? 'border-fuchsia-500 bg-fuchsia-500 text-white'
              : 'border-gray-200 bg-white text-fuchsia-800 hover:border-fuchsia-300 hover:bg-fuchsia-50 dark:border-slate-700 dark:bg-slate-900 dark:text-fuchsia-200 dark:hover:border-fuchsia-600 dark:hover:bg-fuchsia-900/20'
          }
        `}
      >
        {option.label}
        <span
          className={`rounded-full px-1.5 text-xs font-bold ${
            isSelected ? 'bg-white/25' : 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/40 dark:text-fuchsia-100'
          }`}
        >
          {option.count}
        </span>
        <span className="sr-only">{hint}</span>
      </button>
    );
  };

  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold text-gray-700 dark:text-slate-300">
        Estilo de dança
      </legend>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Filtrar por estilo de dança"
      >
        {visibleFamilies.map((family) => renderChip(family, 'eventos nesta família de dança'))}
        {styles.map((style) => renderChip(style, 'eventos neste estilo de dança'))}
      </div>
    </fieldset>
  );
}

export function DateFilterBar({
  selectedDateFilter,
  onDateFilterChange,
  onClearFilters,
  hasActiveFilters,
}: DateFilterBarProps) {
  return (
    <fieldset className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <legend className="text-sm font-semibold text-gray-700 dark:text-slate-300">
          Quando
        </legend>
        
        {/* Botão limpar filtros */}
        {hasActiveFilters && <ClearFiltersButton onClear={onClearFilters} />}
      </div>

      {/* Radio Buttons de Data */}
      <div 
        className="flex flex-wrap gap-2"
        role="radiogroup" 
        aria-label="Filtrar por data"
      >
        {DATE_FILTERS.map((filter) => {
          const isSelected = selectedDateFilter === filter.value;
          
          return (
            <button
              key={filter.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onDateFilterChange(filter.value)}
              className={`
                flex min-h-11 items-center px-4 rounded-xl text-sm font-medium transition-all duration-200
                focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-1 dark:focus:ring-offset-slate-950
                ${isSelected 
                  ? 'bg-sky-500 text-white shadow-md' 
                  : 'bg-white text-gray-600 border border-gray-200 hover:border-sky-300 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:bg-sky-900/20'
                }
              `}
            >
              {filter.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

