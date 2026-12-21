import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Search, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { deleteCampaign, errorMessage, fetchCampaigns, fetchEvents, isAbortError } from '../api';
import type { VersionBump } from '../hooks/useEventEditor';
import type {
  CampaignsStateResponse,
  CampaignWithMeta,
  EventFilter,
  EventsListResponse,
  EventSummary,
} from '../types';
import {
  INPUT_CLASS,
  SECONDARY_BUTTON,
  TEXT_BUTTON,
  formatDayHeading,
  formatPeriod,
  isWideLayout,
} from '../utils';
import { EventBadges, ReviewBadges } from './Badge';
import { ConfirmDialog } from './ConfirmDialog';
import { FILTERS } from './filters';
import { Thumbnail } from './Thumbnail';

export const PAGE_SIZE = 25;

export interface ListParams {
  query: string;
  filter: EventFilter;
  page: number;
}

interface EventListProps extends ListParams {
  selectedId: string | null;
  /** Muda quando algo foi gravado: a lista e as contagens recarregam. */
  refreshToken: number;
  /** Busca da URL, repassada aos links para sobreviver à troca de evento. */
  search: string;
  onParamsChange: (next: Partial<ListParams>) => void;
  onDataChanged: (bump: VersionBump) => void;
}

/** A lista já vem ordenada por data: basta juntar os vizinhos do mesmo dia. */
function groupByDay(items: EventSummary[]): Array<{ day: string; items: EventSummary[] }> {
  const groups: Array<{ day: string; items: EventSummary[] }> = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.day === item.datePart) last.items.push(item);
    else groups.push({ day: item.datePart, items: [item] });
  }
  return groups;
}

export function EventList({
  query,
  filter,
  page,
  selectedId,
  refreshToken,
  search,
  onParamsChange,
  onDataChanged,
}: EventListProps) {
  const [data, setData] = useState<EventsListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchEvents({ q: query, filter, page, pageSize: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setError(null);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setError(errorMessage(caught));
      });
    return () => controller.abort();
  }, [query, filter, page, refreshToken, retry]);

  // “Salvar e ir para o próximo” muda o evento sem clique: a linha acompanha.
  useEffect(() => {
    if (!selectedId || !data || !isWideLayout()) return;
    listRef.current
      ?.querySelector(`[data-event-id="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, data]);

  const items = data?.items ?? [];
  // Uma parada de Tab para a lista inteira; as setas andam entre as linhas.
  const tabStop =
    [focusedId, selectedId].find((id) => items.some((item) => item.id === id)) ?? items[0]?.id;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const links = [...(listRef.current?.querySelectorAll<HTMLElement>('a[data-event-id]') ?? [])];
    const index = links.indexOf(document.activeElement as HTMLElement);
    if (index === -1) return;
    const next = {
      ArrowDown: Math.min(index + 1, links.length - 1),
      ArrowUp: Math.max(index - 1, 0),
      Home: 0,
      End: links.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    links[next].focus();
  }

  function changePage(next: number) {
    onParamsChange({ page: next });
    topRef.current?.focus({ preventScroll: true });
    topRef.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1">
      <div className="space-y-2 border-b border-slate-200 bg-white p-3">
        <SearchBox value={query} onChange={(value) => onParamsChange({ query: value, page: 1 })} />
        <label htmlFor="events-filter" className="sr-only">
          Situação
        </label>
        <select
          id="events-filter"
          value={filter}
          onChange={(event) =>
            onParamsChange({ filter: event.target.value as EventFilter, page: 1 })
          }
          className={INPUT_CLASS}
        >
          {FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
              {data ? ` (${data.counts[option.value]})` : ''}
            </option>
          ))}
        </select>
      </div>

      <div
        ref={topRef}
        tabIndex={-1}
        className="scroll-mt-2 outline-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
      >
        <p role="status" className="sr-only">
          {data ? `${data.total} ${data.total === 1 ? 'evento' : 'eventos'}` : 'Carregando eventos'}
        </p>

        {error ? (
          <div role="alert" className="m-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className={`${SECONDARY_BUTTON} mt-2`}
            >
              Tentar novamente
            </button>
          </div>
        ) : null}

        {!data && !error ? <p className="p-4 text-sm text-slate-600">Carregando eventos…</p> : null}

        {data && items.length === 0 ? (
          <div className="p-4 text-sm text-slate-700">
            <p>{filter === 'review' && !query ? 'Nada para revisar.' : 'Nenhum evento encontrado.'}</p>
            {query && filter !== 'all' ? (
              <button
                type="button"
                onClick={() => onParamsChange({ filter: 'all', page: 1 })}
                className={`${SECONDARY_BUTTON} mt-3`}
              >
                Buscar em todos os eventos
              </button>
            ) : null}
          </div>
        ) : null}

        {data && items.length > 0 ? (
          <div ref={listRef} role="group" aria-label="Eventos" onKeyDown={handleKeyDown}>
            {groupByDay(items).map((group) => (
              <section key={group.day} aria-labelledby={`day-${group.day}`}>
                <h2
                  id={`day-${group.day}`}
                  className="sticky top-0 z-[1] border-y border-slate-200 bg-slate-100 px-4 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {formatDayHeading(group.day, data.today)}
                </h2>
                <ul className="divide-y divide-slate-200">
                  {group.items.map((event) => (
                    <li key={event.id}>
                      <EventRow
                        event={event}
                        search={search}
                        selected={event.id === selectedId}
                        tabStop={event.id === tabStop}
                        review={filter === 'review'}
                        onFocus={() => setFocusedId(event.id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : null}

        {filter === 'sponsored' ? (
          <OrphanCampaigns refreshToken={refreshToken} onDataChanged={onDataChanged} />
        ) : null}
      </div>

      {data && data.totalPages > 1 ? (
        <nav
          aria-label="Páginas de eventos"
          className="flex items-center justify-between border-t border-slate-200 bg-white px-2 py-1"
        >
          <button
            type="button"
            onClick={() => changePage(data.page - 1)}
            disabled={data.page <= 1}
            aria-label="Página anterior"
            className={`${TEXT_BUTTON} min-w-11 justify-center`}
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <p className="text-sm text-slate-700">
            {data.page} de {data.totalPages}
          </p>
          <button
            type="button"
            onClick={() => changePage(data.page + 1)}
            disabled={data.page >= data.totalPages}
            aria-label="Próxima página"
            className={`${TEXT_BUTTON} min-w-11 justify-center`}
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}

interface EventRowProps {
  event: EventSummary;
  search: string;
  selected: boolean;
  tabStop: boolean;
  review: boolean;
  onFocus: () => void;
}

function EventRow({ event, search, selected, tabStop, review, onFocus }: EventRowProps) {
  return (
    <Link
      to={{ pathname: `/eventos/${encodeURIComponent(event.id)}`, search }}
      data-event-id={event.id}
      tabIndex={tabStop ? 0 : -1}
      aria-current={selected ? 'true' : undefined}
      onFocus={onFocus}
      className={`flex scroll-mt-9 items-start gap-3 border-l-4 px-3 py-2.5 -outline-offset-2 ${
        selected ? 'border-rose-600 bg-rose-50' : 'border-transparent bg-white hover:bg-slate-50'
      }`}
    >
      <Thumbnail src={event.thumbnail} className="h-12 w-12" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-sm font-semibold text-slate-900">
          {event.title || '(sem título)'}
        </span>
        <span className="block truncate text-xs text-slate-600">
          {event.time ?? 'Sem horário'} · {event.location}
        </span>
        {review ? <ReviewBadges event={event} /> : <EventBadges event={event} />}
      </span>
    </Link>
  );
}

/** O texto é local; a URL só muda depois de uma pausa na digitação. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // A URL mudou por fora (voltar do navegador, link): o campo acompanha.
  if (value !== synced) {
    setSynced(value);
    if (value !== text.trim()) setText(value);
  }
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const next = text.trim();
    if (next === synced) return;
    const timer = window.setTimeout(() => onChangeRef.current(next), 250);
    return () => window.clearTimeout(timer);
  }, [text, synced]);

  return (
    <div role="search" className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500"
      />
      <input
        type="search"
        aria-label="Buscar eventos"
        placeholder="Título, local, perfil ou id"
        value={text}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
        className={`${INPUT_CLASS} pl-10`}
      />
    </div>
  );
}

/** Campanhas sem evento para abrir: a lista é o único lugar para excluí-las. */
function OrphanCampaigns({
  refreshToken,
  onDataChanged,
}: Pick<EventListProps, 'refreshToken' | 'onDataChanged'>) {
  const [state, setState] = useState<CampaignsStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [deleting, setDeleting] = useState<CampaignWithMeta | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchCampaigns(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(result);
        setError(null);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setError(errorMessage(caught));
      });
    return () => controller.abort();
  }, [refreshToken, reload]);

  const orphans = state?.campaigns.filter((campaign) => campaign.orphan) ?? [];

  return (
    <>
      {error ? (
        <p role="alert" className="p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {state && state.errors.length > 0 ? (
        <div className="m-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">O arquivo de campanhas tem problemas:</p>
          <ul className="list-disc pl-5">
            {state.errors.map((item) => (
              <li key={item} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {orphans.length > 0 ? (
        <section aria-labelledby="orphans-title" className="border-t border-slate-200 p-3">
          <h2 id="orphans-title" className="text-sm font-semibold text-slate-800">
            Sem evento na coleta
          </h2>
          <ul className="divide-y divide-slate-200">
            {orphans.map((campaign) => (
              <li key={campaign.id} className="flex items-center gap-2 py-1">
                <p className="min-w-0 flex-1 break-words text-sm text-slate-800">
                  {campaign.sponsor}
                  <span className="block text-xs text-slate-600">
                    {formatPeriod(campaign.start, campaign.end)}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setDeleting(campaign)}
                  aria-label={`Excluir campanha ${campaign.id}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {deleting && state ? (
        <ConfirmDialog
          title={`Excluir a campanha ${deleting.id}?`}
          description="Os eventos dela já saíram da coleta. O relatório deixa de encontrar a campanha. A exclusão é gravada agora."
          confirmLabel="Excluir campanha"
          busyLabel="Excluindo…"
          onConfirm={async () => {
            const next = await deleteCampaign(deleting.id, state.version);
            setState(next);
            setDeleting(null);
            onDataChanged({ from: state.version, to: next.version });
          }}
          onClose={() => setDeleting(null)}
          onReload={() => {
            setDeleting(null);
            setReload((value) => value + 1);
          }}
        />
      ) : null}
    </>
  );
}
