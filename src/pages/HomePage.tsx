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
  PAGE_SIZE,
} from '../components';
import { useEventFilters } from '../hooks/useEventFilters';
import { generateEventSlug } from '../utils/date';
import { readLastVisited, clearLastVisited } from '../utils/lastVisited';

export function HomePage() {
  const {
    filteredEvents,
    upcomingEvents,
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

  // Restauração ao retornar dos detalhes: qualquer caminho (botão Voltar,
  // browser back, link do rodapé/logo) continua a partir do card detalhado.
  // O registro só existe se o usuário clicou em um card nesta aba; ele é lido
  // uma única vez na montagem e limpo depois de restaurado. Um F5 no meio do
  // caminho não pode desligar a restauração (o tipo de navegação do documento
  // vira 'reload' para toda a sessão).
  const lastVisited = useMemo(() => readLastVisited(), []);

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

  // Contagem única do hero: só mostra "de total" quando um filtro reduz a lista.
  const eventCountLabel =
    hasActiveFilters && filteredCount !== totalCount
      ? `${filteredCount} de ${totalCount} eventos`
      : `${filteredCount} ${filteredCount === 1 ? 'evento' : 'eventos'}`;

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

        {/* Hero leve: título e contagem visíveis na dobra do mobile */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 w-full">
          <h1 className="text-xl font-bold text-gray-900">Eventos em Maceió</h1>
          <p className="mt-1 text-sm text-gray-500" role="status">
            {eventCountLabel}
          </p>
        </div>

        <main id="main-content" className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-28 lg:pb-8 w-full">
          {/* Carrossel de destaques no formato Sympla */}
          {featuredEvents.length > 0 && <FeaturedCarousel events={featuredEvents} />}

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
                <ul className="space-y-1 text-gray-400 text-sm">
                  <li><Link to="/?categories=SHOW" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-sky-400 transition-colors">Shows</Link></li>
                  <li><Link to="/?categories=TEATRO" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-sky-400 transition-colors">Teatro</Link></li>
                  <li><Link to="/?categories=FESTIVAL" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-sky-400 transition-colors">Festivais</Link></li>
                  <li><Link to="/?categories=STANDUP" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-sky-400 transition-colors">Stand-up</Link></li>
                </ul>
              </div>

              {/* Contato */}
              <div>
                <h4 className="font-semibold mb-4">Sobre</h4>
                <p className="text-gray-400 text-sm mb-4">
                  Um projeto feito com ♥ para a comunidade maceioense.
                </p>
                <div className="flex gap-2">
                  <a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="tap-zone rounded-full text-gray-400 hover:text-sky-400 transition-colors">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                  </a>
                  <a href="https://x.com/" target="_blank" rel="noopener noreferrer" aria-label="X (Twitter)" className="tap-zone rounded-full text-gray-400 hover:text-sky-400 transition-colors">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z"/>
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
