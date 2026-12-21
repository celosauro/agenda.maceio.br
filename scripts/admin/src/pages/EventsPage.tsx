import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil, RefreshCw, Search, X } from 'lucide-react';

import { errorMessage, fetchEvents, isAbortError } from '../api';
import { EventStatusBadges } from '../components/Badge';
import type { EventFilter, EventsListResponse } from '../types';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  formatDateAndTime,
} from '../utils';

const FILTERS: Array<{
  value: EventFilter;
  label: string;
  countKey: keyof EventsListResponse['counts'];
}> = [
  { value: 'upcoming', label: 'Próximos', countKey: 'upcoming' },
  { value: 'all', label: 'Todos', countKey: 'all' },
  { value: 'corrected', label: 'Corrigidos', countKey: 'corrected' },
  { value: 'hidden', label: 'Ocultos', countKey: 'hidden' },
  { value: 'outside', label: 'Fora de Maceió', countKey: 'outside' },
  { value: 'duplicate', label: 'Duplicados', countKey: 'duplicate' },
  { value: 'past', label: 'Passados', countKey: 'past' },
  { value: 'eligible', label: 'Na agenda', countKey: 'eligible' },
  { value: 'featured', label: 'Destaques', countKey: 'featured' },
  { value: 'sponsored', label: 'Patrocinados', countKey: 'sponsored' },
];

const PAGE_SIZE = 25;

export default function EventsPage() {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filter, setFilter] = useState<EventFilter>('upcoming');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EventsListResponse | null>(null);
  const [errorState, setErrorState] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const requestKey = `${debouncedQuery}|${filter}|${page}|${reloadToken}`;
  const loading = loadedKey !== requestKey;
  const error = loadedKey === requestKey ? errorState : null;

  useEffect(() => {
    const trimmed = query.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    fetchEvents(
      { q: debouncedQuery, filter, page, pageSize: PAGE_SIZE },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setErrorState(null);
        setLoadedKey(requestKey);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setErrorState(errorMessage(caught));
        setLoadedKey(requestKey);
      });
    return () => controller.abort();
  }, [requestKey, debouncedQuery, filter, page]);

  function selectFilter(value: EventFilter) {
    setFilter(value);
    setPage(1);
  }

  function clearFilters() {
    setQuery('');
    setDebouncedQuery('');
    setFilter('upcoming');
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    resultsRef.current?.scrollIntoView({ block: 'start' });
    resultsRef.current?.focus({ preventScroll: true });
  }

  const hasActiveSearch = query.trim() !== '' || filter !== 'upcoming';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Eventos</h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Busque eventos coletados e abra um para corrigir local, endereço, data, horário,
          ingresso, título, descrição, categoria, estilo de dança, destaque ou ocultar. As alterações são gravadas
          diretamente nos JSONs de dados; revise com <code>git diff</code> e rode{' '}
          <code>npm run validate</code> antes de commitar.
        </p>
      </div>

      <form role="search" className="mt-6" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="events-search" className="block text-sm font-semibold text-slate-800">
          Buscar eventos
        </label>
        <div className="relative mt-1 max-w-xl">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
          />
          <input
            id="events-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Título, local, endereço, perfil, slug ou id"
            autoComplete="off"
            className={`${INPUT_CLASS} pl-10 pr-12 [&::-webkit-search-cancel-button]:appearance-none`}
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          ) : null}
        </div>
      </form>

      <div
        role="group"
        aria-label="Filtrar eventos por situação"
        className="mt-4 flex flex-wrap gap-2"
      >
        {FILTERS.map((option) => {
          const active = filter === option.value;
          const count = data?.counts[option.countKey];
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => selectFilter(option.value)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${
                active
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span>{option.label}</span>
              {typeof count === 'number' ? (
                <span
                  className={`rounded-full px-1.5 text-xs font-semibold ${
                    active ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div ref={resultsRef} tabIndex={-1} className="mt-6 outline-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-live="polite" className="text-sm text-slate-600">
            {error
              ? 'Falha ao carregar eventos.'
              : data
                ? `${data.total} ${data.total === 1 ? 'evento' : 'eventos'} · Página ${data.page} de ${data.totalPages}${loading ? ' · atualizando…' : ''}`
                : loading
                  ? 'Carregando eventos…'
                  : ''}
          </p>
          {hasActiveSearch ? (
            <button type="button" onClick={clearFilters} className={SECONDARY_BUTTON}>
              Limpar filtros
            </button>
          ) : null}
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <p className="flex items-start gap-2">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{error}</span>
            </p>
            <button
              type="button"
              onClick={() => setReloadToken((value) => value + 1)}
              className={`${SECONDARY_BUTTON} mt-3`}
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Tentar novamente
            </button>
          </div>
        ) : null}

        {loading && !data && !error ? (
          <p className="mt-6 text-sm text-slate-600">Carregando eventos…</p>
        ) : null}

        {data && data.items.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-800">
              Nenhum evento encontrado com os filtros atuais.
            </p>
            {hasActiveSearch ? (
              <button type="button" onClick={clearFilters} className={`${PRIMARY_BUTTON} mt-4`}>
                Limpar busca e filtros
              </button>
            ) : null}
          </div>
        ) : null}

        {data && data.items.length > 0 ? (
          <ul
            aria-busy={loading}
            className={`mt-4 space-y-3 ${loading ? 'opacity-60' : ''}`}
          >
            {data.items.map((event) => (
              <li key={event.id}>
                <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words text-base font-semibold text-slate-900">
                        {event.title || '(sem título)'}
                      </h2>
                      {event.title !== event.originalTitle && event.originalTitle ? (
                        <p className="mt-0.5 break-words text-xs text-slate-500">
                          Original: {event.originalTitle}
                        </p>
                      ) : null}
                      <p className="mt-1 text-sm text-slate-800">
                        {formatDateAndTime(event.datePart, event.time)} · {event.categoryLabel}
                      </p>
                      <p className="break-words text-sm text-slate-600">
                        {event.location}
                        {event.address ? ` — ${event.address}` : ''}
                      </p>
                      <p className="mt-1 break-all text-xs text-slate-500">
                        {event.sourceUsername ? `@${event.sourceUsername} · ` : ''}
                        <span>id: {event.id}</span>
                        {event.slug ? <span> · /evento/{event.slug}/</span> : null}
                      </p>
                      <div className="mt-2">
                        <EventStatusBadges event={event} />
                      </div>
                    </div>
                    <Link
                      to={`/eventos/${encodeURIComponent(event.id)}`}
                      aria-label={`Corrigir evento ${event.title || event.id}`}
                      className={SECONDARY_BUTTON}
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      Corrigir
                    </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        ) : null}

        {data && data.totalPages > 1 ? (
          <nav
            aria-label="Paginação de eventos"
            className="mt-6 flex flex-wrap items-center justify-between gap-3"
          >
            <button
              type="button"
              onClick={() => changePage(Math.max(1, data.page - 1))}
              disabled={data.page <= 1 || loading}
              className={SECONDARY_BUTTON}
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              Anterior
            </button>
            <p className="text-sm text-slate-600">
              Página {data.page} de {data.totalPages}
            </p>
            <button
              type="button"
              onClick={() => changePage(Math.min(data.totalPages, data.page + 1))}
              disabled={data.page >= data.totalPages || loading}
              className={SECONDARY_BUTTON}
            >
              Próxima
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </nav>
        ) : null}
      </div>
    </div>
  );
}
