import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMemo, useCallback, useEffect } from 'react';
import { EventCategory } from '../types/event';
import type { Event, DateFilter } from '../types/event';
import { isWithinNextDays, isThisWeekend, isPastEvent, isToday, parseLocalDate } from '../utils/date';
import { DEFAULT_DATE_FILTER, resolveDateFilter } from '../utils/dateFilters';
import { serializeSearchParams } from '../utils/searchParams';
import { eventMatchesSearch, normalizeSearchText } from '../utils/search';
import {
  DANCE_FAMILIES,
  DANCE_FAMILY_BY_KEY,
  DANCE_STYLE_BY_KEY,
  DANCE_STYLES,
  eventMatchesDanceSelection,
  getDanceStyle,
} from '../utils/danceStyles';
import { allEvents } from '../data/allEvents';

export interface DanceFilterOption {
  value: string;
  label: string;
  count: number;
}

interface UseEventFiltersReturn {
  events: Event[];
  upcomingEvents: Event[];
  filteredEvents: Event[];
  totalCount: number;
  filteredCount: number;
  search: string;
  categories: EventCategory[];
  dateFilter: DateFilter;
  /** Estilos e famílias de dança selecionados (chaves do registro). */
  danceStyles: string[];
  /** Estilos com eventos futuros, para exibir só chips úteis. */
  danceStyleOptions: DanceFilterOption[];
  /** Famílias com eventos futuros (ex.: Dança de salão). */
  danceFamilyOptions: DanceFilterOption[];
  setSearch: (value: string) => void;
  toggleCategory: (value: EventCategory) => void;
  clearCategories: () => void;
  toggleDanceStyle: (value: string) => void;
  setDateFilter: (value: DateFilter) => void;
  clearFilters: () => void;
  hasActiveFilters: boolean;
  /** Há query string de filtro na URL. */
  isFilteredView: boolean;
  activeFilterCount: number;
}

export function useEventFilters(): UseEventFiltersReturn {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Ler filtros da URL
  const search = searchParams.get('search') || '';
  // A busca é um modo sem data: ignora (e limpa) qualquer `date` da URL.
  const searchActive = search.trim() !== '';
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
  const danceParam = searchParams.get('dance');
  const danceStyles: string[] = useMemo(
    () =>
      danceParam
        ? danceParam
            .split(',')
            .filter((value) => DANCE_STYLE_BY_KEY.has(value) || DANCE_FAMILY_BY_KEY.has(value))
        : [],
    [danceParam],
  );
  const dateFilterParam = searchParams.get('date');
  const dateFilter: DateFilter = searchActive
    ? 'all'
    : resolveDateFilter(dateFilterParam);

  // Eventos do Instagram
  const events = useMemo(() => allEvents, []);

  // Eventos futuros (base para contagem total)
  const upcomingEvents = useMemo(() => {
    return events.filter((event) => !isPastEvent(event));
  }, [events]);

  // Opções de dança com pelo menos um evento futuro. Estilos e famílias são
  // derivados dos dados; nada é exibido sem evento correspondente.
  const { danceStyleOptions, danceFamilyOptions } = useMemo(() => {
    const styleCounts = new Map<string, number>();
    const familyEvents = new Map<string, Set<string>>();

    for (const event of upcomingEvents) {
      if (event.category !== 'DANCA') continue;

      for (const key of new Set(event.danceStyles ?? [])) {
        styleCounts.set(key, (styleCounts.get(key) ?? 0) + 1);

        const family = getDanceStyle(key)?.family;
        if (!family) continue;
        if (!familyEvents.has(family)) familyEvents.set(family, new Set());
        familyEvents.get(family)!.add(event.id);
      }
    }

    return {
      danceStyleOptions: DANCE_STYLES.filter((style) => styleCounts.has(style.key)).map(
        (style) => ({
          value: style.key,
          label: style.label,
          count: styleCounts.get(style.key) ?? 0,
        }),
      ),
      danceFamilyOptions: DANCE_FAMILIES.filter(
        (family) => (familyEvents.get(family.key)?.size ?? 0) > 0,
      ).map((family) => ({
        value: family.key,
        label: family.label,
        count: familyEvents.get(family.key)?.size ?? 0,
      })),
    };
  }, [upcomingEvents]);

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

    // Filtro por estilo/família de dança (múltiplos)
    if (danceStyles.length > 0) {
      result = result.filter((event) => eventMatchesDanceSelection(event, danceStyles));
    }

    // Filtro por data. No modo busca não há recorte de data: todos os eventos
    // futuros entram, independentemente do parâmetro `date` da URL.
    if (!searchActive && dateFilter !== 'all') {
      result = result.filter((event) => {
        switch (dateFilter) {
          case 'today':
            return isToday(event.date);
          case 'next-days':
            return isWithinNextDays(event.date);
          case 'weekend':
            return isThisWeekend(event.date);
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
  }, [upcomingEvents, search, searchActive, categories, danceStyles, dateFilter]);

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

  // Links antigos/diretos podem trazer `search` e `date` juntos. Como a busca
  // é um modo sem data, normaliza a URL removendo o `date`.
  useEffect(() => {
    if (!searchActive || !searchParams.has('date')) return;
    updateParams({ date: null });
  }, [searchActive, searchParams, updateParams]);

  const setSearch = useCallback((value: string) => {
    // A busca é um modo sem data: qualquer `date` anterior é descartado.
    updateParams({ search: value.trim() ? value : null, date: null });
  }, [updateParams]);

  const toggleCategory = useCallback((value: EventCategory) => {
    const newCategories = categories.includes(value)
      ? categories.filter(c => c !== value)
      : [...categories, value];
    updateParams({ categories: newCategories.length > 0 ? newCategories.join(',') : null });
  }, [updateParams, categories]);

  const clearCategories = useCallback(() => {
    updateParams({ categories: null });
  }, [updateParams]);

  const toggleDanceStyle = useCallback((value: string) => {
    const next = danceStyles.includes(value)
      ? danceStyles.filter((item) => item !== value)
      : [...danceStyles, value];
    updateParams({ dance: next.length > 0 ? next.join(',') : null });
  }, [updateParams, danceStyles]);

  const setDateFilter = useCallback((value: DateFilter) => {
    // No modo busca não existe filtro de data; a UI nem renderiza o controle.
    if (searchActive) return;
    updateParams({ date: value === DEFAULT_DATE_FILTER ? null : value });
  }, [searchActive, updateParams]);

  const clearFilters = useCallback(() => {
    navigate({ search: '' }, { replace: true });
  }, [navigate]);

  // O default "Próximos 7 dias" não conta como filtro ativo na UI:
  // evita a mensagem "filtrado" sem que o usuário tenha filtrado algo.
  // No modo busca a data é ignorada por completo.
  const hasActiveFilters =
    searchActive ||
    categories.length > 0 ||
    danceStyles.length > 0 ||
    (!searchActive && dateFilter !== DEFAULT_DATE_FILTER);

  // Qualquer query string representa uma view filtrada/shareable; canonical
  // continua sendo a home, mas não queremos indexar combinações de filtros.
  const isFilteredView = searchParams.toString().length > 0;

  // Contagem exibida no gatilho mobile: ignora o filtro padrão "Próximos 7 dias".
  const activeFilterCount =
    categories.length +
    danceStyles.length +
    (!searchActive && dateFilter !== DEFAULT_DATE_FILTER ? 1 : 0) +
    (searchActive ? 1 : 0);

  return {
    events,
    upcomingEvents,
    filteredEvents,
    totalCount: upcomingEvents.length,
    filteredCount: filteredEvents.length,
    search,
    categories,
    dateFilter,
    danceStyles,
    danceStyleOptions,
    danceFamilyOptions,
    setSearch,
    toggleCategory,
    clearCategories,
    toggleDanceStyle,
    setDateFilter,
    clearFilters,
    hasActiveFilters,
    isFilteredView,
    activeFilterCount,
  };
}
