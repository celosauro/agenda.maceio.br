import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  Header,
  CategoryFilter,
  DanceStyleFilter,
  DateFilterBar,
  ClearFiltersButton,
  MobileFiltersSheet,
  EventList,
  FeaturedCarousel,
  Footer,
  AdSlot,
  GuidesSection,
  PAGE_SIZE,
} from '../components';
import { useEventFilters } from '../hooks/useEventFilters';
import { usePageMeta } from '../hooks/usePageMeta';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { generateEventSlug } from '../utils/date';
import { DEFAULT_DATE_FILTER } from '../utils/dateFilters';
import { selectWeekendHighlights } from '../utils/weekendHighlights';
import { readLastVisited, clearLastVisited } from '../utils/lastVisited';

export const HOME_TITLE = 'Agenda Maceió - Eventos, Shows e Cultura';
export const HOME_DESCRIPTION =
  'Descubra os melhores eventos de Maceió: shows, teatro, festivais, stand-up, exposições e muito mais na capital alagoana.';

export function HomePage() {
  const {
    filteredEvents,
    upcomingEvents,
    filteredCount,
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
  } = useEventFilters();

  usePageMeta({
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    canonical: `${window.location.origin}/`,
    image: `${window.location.origin}/share/home.jpg`,
    // A home filtrada é uma view de interface; canonicaliza para a home e
    // evita indexar combinações de query string.
    robots: isFilteredView
      ? 'noindex, follow'
      : 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  const [filtersOpen, setFiltersOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);

  const reducedMotion = useReducedMotion();
  const isSearching = search.trim().length > 0;
  // O filtro de estilo só faz sentido com Dança selecionada ou com um link
  // compartilhado que já traga `?dance=...`.
  const showDanceFilter = categories.includes('DANCA') || danceStyles.length > 0;
  const resultsRef = useRef<HTMLElement>(null);
  const pendingSearchFocusRef = useRef<string | null>(null);
  const [searchFocusTick, setSearchFocusTick] = useState(0);

  const handleSearchSubmit = useCallback((value: string) => {
    const term = value.trim();
    if (!term) return;
    pendingSearchFocusRef.current = term;
    setSearchFocusTick((tick) => tick + 1);
  }, []);

  const handleSearchClear = useCallback(() => {
    pendingSearchFocusRef.current = null;
    setSearch('');
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    window.requestAnimationFrame(() => {
      document.getElementById('search-events')?.focus({ preventScroll: true });
    });
  }, [reducedMotion, setSearch]);

  // Restauração ao retornar dos detalhes: qualquer caminho (botão Voltar,
  // browser back, link do rodapé/logo) continua a partir do card detalhado.
  // O registro só existe se o usuário clicou em um card nesta aba; ele é lido
  // uma única vez na montagem e limpo depois de restaurado. Um F5 no meio do
  // caminho não pode desligar a restauração (o tipo de navegação do documento
  // vira 'reload' para toda a sessão).
  //
  // A restauração exige a mesma lista (mesma query string): atalhos do rodapé
  // que aplicam outro filtro abrem a lista do zero, e não no card anterior.
  const lastVisited = useMemo(() => {
    const saved = readLastVisited();
    return saved && saved.search === window.location.search ? saved : null;
  }, []);

  // Índice do card de origem na lista filtrada (-1 quando não há registro ou sumiu).
  const restoreIndex = useMemo(() => {
    if (!lastVisited) return -1;
    return filteredEvents.findIndex(
      (event) => generateEventSlug(event.date, event.title) === lastVisited.slug,
    );
  }, [lastVisited, filteredEvents]);

  // Congela a expansão inicial da paginação: mudanças posteriores de filtro
  // não devem reabrir a lista já expandida.
  const [initialVisibleCount] = useState<number | undefined>(() =>
    restoreIndex >= PAGE_SIZE ? restoreIndex + 1 : undefined,
  );

  useLayoutEffect(() => {
    // Sem card de origem: nunca herdar o scroll de outra rota.
    if (!lastVisited) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    clearLastVisited();

    // Slug sumiu da lista (evento passou/filtros mudaram): fallback para o scroll salvo.
    if (restoreIndex === -1) {
      window.scrollTo({ top: lastVisited.scrollY, behavior: 'instant' as ScrollBehavior });
      return;
    }

    // Foco no card de origem cobre foco e scroll de uma vez (WCAG 2.4.3).
    const card = document.getElementById(`evento-${lastVisited.slug}`);
    if (!card) return;

    // Topo do card fica visível abaixo do header sticky.
    const header = document.querySelector<HTMLElement>('header');
    const stickyOffset =
      header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;

    card.style.scrollMarginTop = `${stickyOffset}px`;
    card.focus({ preventScroll: true });

    // 'instant' porque o CSS global usa scroll-behavior:smooth. O override
    // inline garante o salto imediato também onde behavior:'instant' não é
    // honrado (iOS/Safari antigos).
    const root = document.documentElement;
    const previousBehavior = root.style.scrollBehavior;
    try {
      root.style.scrollBehavior = 'auto';
      card.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
    } finally {
      root.style.scrollBehavior = previousBehavior;
    }
    // Roda uma única vez na montagem, com os valores do primeiro render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No submit explícito, leva foco e scroll para os resultados. O debounce
  // continua apenas filtrando: mover o foco durante a digitação quebraria o
  // fluxo de quem está digitando.
  useEffect(() => {
    if (searchFocusTick === 0) return;

    const pending = pendingSearchFocusRef.current;
    if (!pending || search.trim() !== pending) return;

    const section = resultsRef.current;
    if (!section) return;

    pendingSearchFocusRef.current = null;

    const header = document.querySelector<HTMLElement>('header');
    const stickyOffset =
      header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;

    section.style.scrollMarginTop = `${stickyOffset}px`;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
  }, [search, searchFocusTick]);

  // Fecha a folha ao entrar no breakpoint de desktop, evitando scroll lock preso.
  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (mediaQuery.matches) setFiltersOpen(false);
    };

    handleChange();
    mediaQuery.addEventListener('change', handleChange);

    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const handleSkipToFilters = (event: MouseEvent<HTMLAnchorElement>) => {
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    event.preventDefault();
    setFiltersOpen(true);
  };

  // Destaques do próximo fim de semana (sexta a domingo, mesma janela do
  // filtro `?date=weekend`). A coleta marca `destaque` no JSON gerado e a
  // curadoria manual em featured-event-ids.json tem prioridade; sem destaques
  // na janela, entram automaticamente os eventos do fim de semana mais próximos.
  const weekendHighlights = useMemo(
    () => selectWeekendHighlights(upcomingEvents),
    [upcomingEvents],
  );

  const categoryAndDanceFilters = (
    <>
      {/* Filtro de Categorias */}
      <CategoryFilter
        selectedCategories={categories}
        onCategoryToggle={toggleCategory}
        onClearCategories={clearCategories}
      />

      {showDanceFilter && (
        <>
          <div className="border-t border-gray-100 dark:border-slate-800" />
          <DanceStyleFilter
            selected={danceStyles}
            onToggle={toggleDanceStyle}
            styles={danceStyleOptions}
            families={danceFamilyOptions}
          />
        </>
      )}
    </>
  );

  const filtersCardClassName =
    'mb-8 hidden bg-white p-6 rounded-2xl shadow-sm border border-gray-100 lg:block dark:border-slate-800 dark:bg-slate-900';

  // Card único de filtros no desktop. No modo busca ele desce para depois
  // dos resultados, preservando a intenção primária da tela.
  const desktopFilters = (
    <div id="event-filters" className={filtersCardClassName}>
      <div className="space-y-6">
        {/* Filtro de Data — intenção primária, vem primeiro */}
        <DateFilterBar
          selectedDateFilter={dateFilter}
          onDateFilterChange={setDateFilter}
          onClearFilters={clearFilters}
          hasActiveFilters={hasActiveFilters}
        />

        {/* Divider */}
        <div className="border-t border-gray-100 dark:border-slate-800" />

        {categoryAndDanceFilters}
      </div>
    </div>
  );

  // No modo busca não existe filtro de data: a busca considera todas as datas.
  const searchFilters = (
    <div id="event-filters" className={filtersCardClassName}>
      <div className="space-y-6">{categoryAndDanceFilters}</div>
    </div>
  );

  // Janela padrão sem eventos, mas com eventos futuros fora dela: o estado
  // vazio precisa oferecer a saída "Ver qualquer data" em vez de dizer que
  // não há eventos cadastrados.
  const defaultWindowEmpty =
    !isSearching &&
    !hasActiveFilters &&
    dateFilter === DEFAULT_DATE_FILTER &&
    filteredEvents.length === 0 &&
    upcomingEvents.length > 0;

  return (
    <>
      {/* Skip Links para acessibilidade */}
      <a href="#main-content" className="skip-link">
        Ir para o conteúdo principal
      </a>
      <a href="#event-filters" className="skip-link" onClick={handleSkipToFilters}>
        Ir para os filtros
      </a>

      <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col">
        <Header
          searchValue={search}
          onSearchChange={setSearch}
          onSearchSubmit={handleSearchSubmit}
          onSearchClear={handleSearchClear}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-28 lg:pb-8 w-full focus:outline-none"
        >
          {/* H1 apenas para leitores de tela e crawlers: o topo visual da home
              começa no carrossel (padrão Sympla). O texto de apoio vive no
              rodapé; manter o H1 no DOM preserva a âncora de SEO da home e a
              regra de 1 H1 por página do verify-seo. */}
          <h1 className="sr-only">Eventos em Maceió</h1>

          {isSearching ? (
            <>
              <section
                id="search-results"
                ref={resultsRef}
                tabIndex={-1}
                aria-labelledby="search-results-heading"
                aria-describedby="search-results-count"
                className="focus:outline-none"
              >
                <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <h2
                      id="search-results-heading"
                      className="break-words text-xl font-bold text-gray-900 sm:text-2xl dark:text-slate-100"
                    >
                      Resultados para “{search.trim()}”
                    </h2>
                    <p
                      id="search-results-count"
                      role="status"
                      className="mt-1 text-sm text-gray-500 dark:text-slate-400"
                    >
                      {filteredCount}{' '}
                      {filteredCount === 1 ? 'evento encontrado' : 'eventos encontrados'} em
                      todas as datas
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSearchClear}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 shadow-sm transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:hover:text-sky-300 dark:focus-visible:ring-offset-slate-950"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Limpar busca
                  </button>
                </div>

                <EventList
                  key={`${search}|${categories.join(',')}|${danceStyles.join(',')}|${dateFilter}`}
                  events={filteredEvents}
                  isFiltered={hasActiveFilters}
                  onClearFilters={clearFilters}
                  initialVisibleCount={initialVisibleCount}
                  heading={null}
                />
              </section>

              <section aria-labelledby="refine-search-heading" className="mt-10 hidden lg:block">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2
                    id="refine-search-heading"
                    className="text-lg font-bold text-gray-900 dark:text-slate-100"
                  >
                    Refinar busca
                  </h2>
                  {hasActiveFilters && <ClearFiltersButton onClear={clearFilters} />}
                </div>
                {searchFilters}
              </section>
            </>
          ) : (
            <>
              {/* Carrossel de destaques no formato Sympla */}
              {weekendHighlights.length > 0 && <FeaturedCarousel events={weekendHighlights} />}

              {/* Filtros em card único (desktop) */}
              {desktopFilters}

              {/* Lista de eventos — key reinicia a paginação quando filtros mudam.
                  Na volta dos detalhes, a paginação já nasce expandida até o card
                  de origem, para ele existir no DOM e receber o foco. */}
              <EventList
                key={`${search}|${categories.join(',')}|${danceStyles.join(',')}|${dateFilter}`}
                events={filteredEvents}
                isFiltered={hasActiveFilters || defaultWindowEmpty}
                onClearFilters={clearFilters}
                emptyMessage={
                  defaultWindowEmpty ? 'Não há eventos nos próximos 7 dias.' : undefined
                }
                emptyAction={
                  defaultWindowEmpty
                    ? { label: 'Ver qualquer data', onClick: () => setDateFilter('all') }
                    : undefined
                }
                initialVisibleCount={initialVisibleCount}
              />

              {/* Conteúdo editorial próprio: guias da curadoria com links
                  estáveis para a seção /guias/. */}
              <GuidesSection />
            </>
          )}

          {/* Filtros em bottom sheet (mobile) */}
          <MobileFiltersSheet
            open={filtersOpen}
            onClose={closeFilters}
            onClear={clearFilters}
            resultCount={filteredCount}
            activeFilterCount={activeFilterCount}
            returnFocusTo={mobileTriggerRef}
          >
            <div className="space-y-6">
              {!isSearching && (
                <>
                  <DateFilterBar
                    selectedDateFilter={dateFilter}
                    onDateFilterChange={setDateFilter}
                    onClearFilters={clearFilters}
                    hasActiveFilters={false}
                  />

                  <div className="border-t border-gray-100 dark:border-slate-800" />
                </>
              )}

              {categoryAndDanceFilters}
            </div>
          </MobileFiltersSheet>

          {/* Nunca monetizar a tela vazia: o bloco só existe com eventos. */}
          {filteredEvents.length > 0 && (
            <AdSlot
              slot={import.meta.env.VITE_ADSENSE_SLOT_HOME as string | undefined}
              className="mt-10"
            />
          )}
        </main>

        {/* Gatilho fixo dos filtros no mobile */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.7)]">
          <button
            type="button"
            ref={mobileTriggerRef}
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-sky-500 px-5 py-3 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            Filtros
            {activeFilterCount > 0 && (
              <span className="ml-1 rounded-full bg-white/25 px-2 py-0.5 text-xs font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <Footer shareAgenda />
      </div>
    </>
  );
}
