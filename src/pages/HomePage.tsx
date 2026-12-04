import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import {
  Header,
  CategoryFilter,
  DateFilterBar,
  MobileFiltersSheet,
  EventList,
  FeaturedCarousel,
  Footer,
  AdSlot,
  PAGE_SIZE,
} from '../components';
import { useEventFilters } from '../hooks/useEventFilters';
import { usePageMeta } from '../hooks/usePageMeta';
import { generateEventSlug } from '../utils/date';
import { datePath } from '../utils/landingPages';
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
    setSearch,
    toggleCategory,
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

  // Destaques curados (destaque = "sim"). Enquanto nenhum evento estiver
  // marcado, usa os próximos eventos para o carrossel não ficar vazio.
  const featuredEvents = useMemo(() => {
    const flagged = upcomingEvents.filter((event) => event.destaque === 'sim');
    return flagged.length > 0 ? flagged : upcomingEvents.slice(0, 6);
  }, [upcomingEvents]);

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
        <Header searchValue={search} onSearchChange={setSearch} />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-28 lg:pb-8 w-full focus:outline-none"
        >
          {/* H1 visível: reforça a intenção principal da home. */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-slate-100">
              Eventos em Maceió
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600 sm:text-base dark:text-slate-300">
              Shows, teatro, festivais, stand-up, exposições e cultura na capital alagoana.
              Encontre o próximo evento e veja horário, local e como chegar.
            </p>
            <nav aria-label="Explorar a agenda" className="mt-4 flex flex-wrap gap-2 text-sm">
              {[
                { label: 'Hoje', to: datePath('today') },
                { label: 'Fim de semana', to: datePath('weekend') },
                { label: 'Próximos 7 dias', to: datePath('next-days') },
                { label: 'Todos os eventos', to: datePath('all') },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="inline-flex min-h-11 items-center rounded-full border border-gray-200 bg-white px-4 font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:border-sky-600 dark:hover:bg-sky-900/20"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Carrossel de destaques no formato Sympla */}
          {featuredEvents.length > 0 && <FeaturedCarousel events={featuredEvents} />}

          {/* Filtros em card único (desktop) */}
          <div
            id="event-filters"
            className="mb-8 hidden bg-white p-6 rounded-2xl shadow-sm border border-gray-100 lg:block dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="space-y-6">
              {/* Filtro de Categorias */}
              <CategoryFilter
                selectedCategories={categories}
                onCategoryToggle={toggleCategory}
              />

              {/* Divider */}
              <div className="border-t border-gray-100 dark:border-slate-800" />

              {/* Filtro de Data */}
              <DateFilterBar
                selectedDateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                onClearFilters={clearFilters}
                hasActiveFilters={hasActiveFilters}
              />
            </div>
          </div>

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
              <CategoryFilter
                selectedCategories={categories}
                onCategoryToggle={toggleCategory}
              />

              <div className="border-t border-gray-100 dark:border-slate-800" />

              <DateFilterBar
                selectedDateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                onClearFilters={clearFilters}
                hasActiveFilters={false}
              />
            </div>
          </MobileFiltersSheet>

          {/* Lista de eventos — key reinicia a paginação quando filtros mudam.
              Na volta dos detalhes, a paginação já nasce expandida até o card
              de origem, para ele existir no DOM e receber o foco. */}
          <EventList
            key={`${search}|${categories.join(',')}|${dateFilter}`}
            events={filteredEvents}
            isFiltered={hasActiveFilters}
            onClearFilters={clearFilters}
            initialVisibleCount={initialVisibleCount}
          />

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
