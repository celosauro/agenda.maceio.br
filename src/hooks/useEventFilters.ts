import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMemo, useCallback } from 'react';
import { EventCategory } from '../types/event';
import type { Event, DateFilter } from '../types/event';
import { isWithinNextDays, isTomorrow, isThisWeekend, isNextWeek, isPastEvent, isToday, parseLocalDate } from '../utils/date';
import { serializeSearchParams } from '../utils/searchParams';
import { eventMatchesSearch, normalizeSearchText } from '../utils/search';
import { allEvents } from '../data/allEvents';

interface UseEventFiltersReturn {
  events: Event[];
  upcomingEvents: Event[];
  filteredEvents: Event[];
  totalCount: number;
  filteredCount: number;
  search: string;
  categories: EventCategory[];
  dateFilter: DateFilter;
  setSearch: (value: string) => void;
  toggleCategory: (value: EventCategory) => void;
  setDateFilter: (value: DateFilter) => void;
  clearFilters: () => void;
  hasActiveFilters: boolean;
  /** Há query string de filtro na URL (inclui o padrão `?date=all`). */
  isFilteredView: boolean;
  activeFilterCount: number;
}

export function useEventFilters(): UseEventFiltersReturn {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Ler filtros da URL
  const search = searchParams.get('search') || '';
  const categoryParam = searchParams.get('categories');
  const categories: EventCategory[] = useMemo(
    () =>
      categoryParam
        ? categoryParam.split(',').filter((c): c is EventCategory =>
            Object.values(EventCategory).includes(c as EventCategory)
          )
        : [],
    [categoryParam],
  );
  const dateFilterParam = searchParams.get('date');
  const dateFilter: DateFilter = ['today', 'next-days', 'next-30-days', 'tomorrow', 'weekend', 'next-week', 'all'].includes(dateFilterParam || '')
    ? (dateFilterParam as DateFilter)
    : 'next-30-days';

  // Eventos do Instagram
  const events = useMemo(() => allEvents, []);

  // Eventos futuros (base para contagem total)
  const upcomingEvents = useMemo(() => {
    return events.filter((event) => !isPastEvent(event));
  }, [events]);

  // Aplicar filtros e ordenação
  const filteredEvents = useMemo(() => {
    let result = [...upcomingEvents];

    // Filtro por busca (título, local, endereço, descrição e perfil do Instagram)
    const normalizedSearch = normalizeSearchText(search);
    if (normalizedSearch) {
      result = result.filter((event) => eventMatchesSearch(event, search));
    }

    // Filtro por categorias (múltiplas)
    if (categories.length > 0) {
      result = result.filter((event) => categories.includes(event.category));
    }

    // Filtro por data
    if (dateFilter !== 'all') {
      result = result.filter((event) => {
        switch (dateFilter) {
          case 'today':
            return isToday(event.date);
          case 'next-days':
            return isWithinNextDays(event.date);
          case 'next-30-days':
            return isWithinNextDays(event.date, 30);
          case 'tomorrow':
            return isTomorrow(event.date);
          case 'weekend':
            return isThisWeekend(event.date);
          case 'next-week':
            return isNextWeek(event.date);
          default:
            return true;
        }
      });
    }

    // Ordenar por data (mais próxima primeiro) + título alfabético como desempate
    result.sort((a, b) => {
      const dateA = parseLocalDate(a.date).getTime();
      const dateB = parseLocalDate(b.date).getTime();
      if (dateA !== dateB) {
        return dateA - dateB;
      }
      return a.title.localeCompare(b.title, 'pt-BR');
    });

    return result;
  }, [upcomingEvents, search, categories, dateFilter]);

  // Funções para atualizar filtros
  const updateParams = useCallback((updates: Record<string, string | null>) => {
    const newParams = new URLSearchParams(searchParams);
    
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === '') {
        newParams.delete(key);
      } else {
        newParams.set(key, value);
      }
    });

    // `navigate` com search pré-serializada preserva a vírgula legível; o
    // setSearchParams do React Router reencodaria para `%2C`.
    navigate({ search: serializeSearchParams(newParams) }, { replace: true });
  }, [searchParams, navigate]);

  const setSearch = useCallback((value: string) => {
    // Se há texto de busca, aplica filtro "qualquer data" automaticamente
    if (value.trim()) {
      updateParams({ search: value, date: 'all' });
    } else {
      // Se limpou a busca, remove o parâmetro search (mantém date como está)
      updateParams({ search: null });
    }
  }, [updateParams]);

  const toggleCategory = useCallback((value: EventCategory) => {
    const newCategories = categories.includes(value)
      ? categories.filter(c => c !== value)
      : [...categories, value];
    updateParams({ categories: newCategories.length > 0 ? newCategories.join(',') : null });
  }, [updateParams, categories]);

  const setDateFilter = useCallback((value: DateFilter) => {
    updateParams({ date: value === 'next-30-days' ? null : value });
  }, [updateParams]);

  const clearFilters = useCallback(() => {
    navigate({ search: '' }, { replace: true });
  }, [navigate]);

  // O default "Próximos 30 dias" não conta como filtro ativo na UI:
  // evita a mensagem "filtrado" sem que o usuário tenha filtrado algo.
  const hasActiveFilters =
    search !== '' || categories.length > 0 || (dateFilter !== 'all' && dateFilter !== 'next-30-days');

  // Qualquer query string representa uma view filtrada/shareable; canonical
  // continua sendo a home, mas não queremos indexar combinações de filtros.
  const isFilteredView = searchParams.toString().length > 0;

  // Contagem exibida no gatilho mobile: ignora o filtro padrão "Próximos 30 dias"
  const activeFilterCount =
    categories.length +
    (dateFilter !== 'next-30-days' ? 1 : 0) +
    (search.trim() ? 1 : 0);

  return {
    events,
    upcomingEvents,
    filteredEvents,
    totalCount: upcomingEvents.length,
    filteredCount: filteredEvents.length,
    search,
    categories,
    dateFilter,
    setSearch,
    toggleCategory,
    setDateFilter,
    clearFilters,
    hasActiveFilters,
    isFilteredView,
    activeFilterCount,
  };
}
