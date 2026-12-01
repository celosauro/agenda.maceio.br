import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  Header,
  CategoryFilter,
  DateFilterBar,
  MobileFiltersSheet,
  EventList,
  FeaturedCarousel,
} from '../components';
import { useEventFilters } from '../hooks/useEventFilters';

export function HomePage() {
  const {
    upcomingEvents,
    filteredEvents,
    totalCount,
    filteredCount,
    search,
    categories,
    dateFilter,
    setSearch,
    toggleCategory,
    setDateFilter,
    clearFilters,
    hasActiveFilters,
    activeFilterCount,
  } = useEventFilters();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);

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

  // Eventos em destaque são apenas os que possuem destaque = 'sim'
  // Só ocultar o carrossel quando há busca ou filtros de categoria ativos
  const hasSearchOrCategoryFilters = search !== '' || categories.length > 0;
  const featuredEvents = hasSearchOrCategoryFilters 
    ? [] 
    : upcomingEvents.filter(e => e.destaque === 'sim').slice(0, 3);

  return (
    <>
      {/* Skip Links para acessibilidade */}
      <a href="#main-content" className="skip-link">
        Ir para o conteúdo principal
      </a>
      <a href="#event-filters" className="skip-link" onClick={handleSkipToFilters}>
        Ir para os filtros
      </a>

      <div className="min-h-screen bg-gray-50 flex flex-col">
        <Header searchValue={search} onSearchChange={setSearch} />

        {/* Título mantido apenas para SEO e leitores de tela */}
        <h1 className="sr-only">Eventos em Maceió</h1>

        {/* Carrossel de Eventos em Destaque */}
        {featuredEvents.length > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 w-full">
            <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">
              <FeaturedCarousel events={featuredEvents} />
            </div>
          </div>
        )}

        <main id="main-content" className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-28 lg:pb-8 w-full">
          {/* Filtros em card único (desktop) */}
          <div
            id="event-filters"
            className="mb-8 hidden bg-white p-6 rounded-2xl shadow-sm border border-gray-100 lg:block"
          >
            <div className="space-y-6">
              {/* Filtro de Categorias */}
              <CategoryFilter
                selectedCategories={categories}
                onCategoryToggle={toggleCategory}
              />

              {/* Divider */}
              <div className="border-t border-gray-100" />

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

              <div className="border-t border-gray-100" />

              <DateFilterBar
                selectedDateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                onClearFilters={clearFilters}
                hasActiveFilters={false}
              />
            </div>
          </MobileFiltersSheet>

          {/* Lista de eventos */}
          <EventList
            events={filteredEvents}
            totalCount={totalCount}
            isFiltered={hasActiveFilters}
            hasFeaturedEvent={featuredEvents.length > 0}
          />
        </main>

        {/* Gatilho fixo dos filtros no mobile */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur lg:hidden">
          <button
            type="button"
            ref={mobileTriggerRef}
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-sky-500 px-5 py-3 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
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

        {/* Footer melhorado */}
        <footer className="bg-gray-900 text-white mt-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-28 lg:pb-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
              {/* Logo e descrição */}
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-10 h-10 bg-gradient-to-br from-sky-400 to-sky-600 rounded-xl flex items-center justify-center">
                    <span className="text-white text-xl">🎭</span>
                  </div>
                  <span className="text-xl font-bold">Agenda Maceió</span>
                </div>
                <p className="text-gray-400 text-sm">
                  Conectando você aos melhores eventos de entretenimento e cultura da capital alagoana.
                </p>
              </div>

              {/* Links rápidos */}
              <div>
                <h4 className="font-semibold mb-4">Categorias Populares</h4>
                <ul className="space-y-2 text-gray-400 text-sm">
                  <li><a href="/?categories=SHOW" className="hover:text-sky-400 transition-colors">Shows</a></li>
                  <li><a href="/?categories=TEATRO" className="hover:text-sky-400 transition-colors">Teatro</a></li>
                  <li><a href="/?categories=FESTIVAL" className="hover:text-sky-400 transition-colors">Festivais</a></li>
                  <li><a href="/?categories=STANDUP" className="hover:text-sky-400 transition-colors">Stand-up</a></li>
                </ul>
              </div>

              {/* Contato */}
              <div>
                <h4 className="font-semibold mb-4">Sobre</h4>
                <p className="text-gray-400 text-sm mb-4">
                  Um projeto feito com ♥ para a comunidade maceioense.
                </p>
                <div className="flex gap-4">
                  <a href="#" className="text-gray-400 hover:text-sky-400 transition-colors">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z"/>
                    </svg>
                  </a>
                  <a href="#" className="text-gray-400 hover:text-sky-400 transition-colors">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                  </a>
                </div>
              </div>
            </div>

            <div className="border-t border-gray-800 pt-8 text-center text-gray-500 text-sm">
              <p>© 2026 Agenda Maceió. Todos os direitos reservados.</p>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
