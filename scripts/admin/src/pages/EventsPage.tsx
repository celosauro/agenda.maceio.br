import { useEffect, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';

import { fetchEvents } from '../api';
import { EventEditor } from '../components/editor/EventEditor';
import type { EditorTab, ReviewQueue } from '../components/editor/EventEditor';
import { EventList, PAGE_SIZE } from '../components/EventList';
import type { ListParams } from '../components/EventList';
import { FILTERS } from '../components/filters';
import type { VersionBump } from '../hooks/useEventEditor';
import { isWideLayout } from '../utils';

function readParams(params: URLSearchParams): ListParams {
  const filter = FILTERS.find((option) => option.value === params.get('filtro'))?.value;
  return {
    query: params.get('q') ?? '',
    filter: filter ?? 'upcoming',
    page: Math.max(1, Number.parseInt(params.get('pagina') ?? '', 10) || 1),
  };
}

function writeParams({ query, filter, page }: ListParams): URLSearchParams {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (filter !== 'upcoming') params.set('filtro', filter);
  if (page > 1) params.set('pagina', String(page));
  return params;
}

/** Estado passado entre eventos da fila: o que acabou de acontecer. */
export interface QueueState {
  flash?: string;
  advanced?: boolean;
}

/** Lista à esquerda e evento à direita; abaixo de `lg`, um de cada vez. */
export default function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const listParams = readParams(searchParams);
  const navigate = useNavigate();
  const queueState = useLocation().state as QueueState | null;
  const selectedId = useMatch('/eventos/:id')?.params.id ?? null;
  const [tab, setTab] = useState<EditorTab>('event');
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [versionBump, setVersionBump] = useState<VersionBump | null>(null);

  // Ao voltar para a lista em tela estreita, o foco volta à linha de onde saiu.
  const previousId = useRef<string | null>(null);
  useEffect(() => {
    const previous = previousId.current;
    previousId.current = selectedId;
    if (selectedId || !previous || isWideLayout()) return;
    document.querySelector<HTMLElement>(`[data-event-id="${CSS.escape(previous)}"]`)?.focus();
  }, [selectedId]);

  const flash = selectedId ? null : (queueState?.flash ?? null);
  const flashRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (flash) flashRef.current?.focus();
  }, [flash]);

  const search = searchParams.toString();

  const loadPage = (page: number) =>
    fetchEvents({ q: listParams.query, filter: listParams.filter, page, pageSize: PAGE_SIZE });

  const queue: ReviewQueue = {
    async findNext(id) {
      const current = await loadPage(listParams.page);
      const index = current.items.findIndex((item) => item.id === id);
      const next = current.items[index + 1];
      if (next) return next.id;
      if (current.page >= current.totalPages) return null;
      return (await loadPage(current.page + 1)).items[0]?.id ?? null;
    },
    async goTo(next, message) {
      if (!next) {
        const state: QueueState = { flash: [message, 'Fim da fila.'].filter(Boolean).join(' ') };
        await navigate({ pathname: '/', search: search ? `?${search}` : '' }, { state });
        return;
      }
      // Um evento corrigido sai da fila e puxa os demais; um pulado não.
      const current = await loadPage(listParams.page);
      const page = current.items.some((item) => item.id === next) ? current.page : current.page + 1;
      const state: QueueState = { flash: message, advanced: true };
      await navigate(
        {
          pathname: `/eventos/${encodeURIComponent(next)}`,
          search: `?${writeParams({ ...listParams, page })}`,
        },
        { state },
      );
    },
  };

  return (
    <div className="lg:grid lg:h-full lg:grid-cols-[20rem_minmax(0,1fr)] 2xl:grid-cols-[22rem_minmax(0,1fr)]">
      <section
        aria-label="Lista de eventos"
        className={`lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-slate-200 ${selectedId ? 'hidden' : ''}`}
      >
        {flash ? (
          <p
            ref={flashRef}
            role="status"
            tabIndex={-1}
            className="border-b border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-900 outline-none"
          >
            {flash}
          </p>
        ) : null}
        <EventList
          {...listParams}
          selectedId={selectedId}
          refreshToken={refreshToken}
          search={search ? `?${search}` : ''}
          onParamsChange={(next) =>
            setSearchParams(writeParams({ ...listParams, ...next }), { replace: true })
          }
          onDataChanged={(bump) => {
            setVersionBump(bump);
            setRefreshToken((value) => value + 1);
          }}
        />
      </section>
      <section
        aria-label="Evento"
        className={`min-w-0 lg:block lg:min-h-0 ${selectedId ? '' : 'hidden'}`}
      >
        {selectedId ? (
          <EventEditor
            key={selectedId}
            id={selectedId}
            tab={tab}
            onTabChange={setTab}
            detailsOpen={detailsOpen}
            onDetailsToggle={setDetailsOpen}
            versionBump={versionBump}
            queue={listParams.filter === 'review' ? queue : null}
            onSaved={() => setRefreshToken((value) => value + 1)}
          />
        ) : (
          <p className="flex h-full items-center justify-center p-6 text-sm text-slate-600">
            Escolha um evento na lista.
          </p>
        )}
      </section>
    </div>
  );
}
