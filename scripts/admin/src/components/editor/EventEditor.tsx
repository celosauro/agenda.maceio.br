import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Link, useBlocker, useLocation } from 'react-router-dom';

import { errorMessage } from '../../api';
import { useEventEditor } from '../../hooks/useEventEditor';
import type { VersionBump } from '../../hooks/useEventEditor';
import type { QueueState } from '../../pages/EventsPage';
import { SECONDARY_BUTTON, SUMMARY_CLASS, isWideLayout, notVisibleReason } from '../../utils';
import { ConfirmDialog } from '../ConfirmDialog';
import { Tabs } from '../Tabs';
import type { TabMark } from '../Tabs';
import { EventHeader } from './EventHeader';
import { EventTab } from './EventTab';
import { SaveBar } from './SaveBar';
import { SourcePanel } from './SourcePanel';
import { SponsorshipTab } from './SponsorshipTab';

export type EditorTab = 'event' | 'sponsorship';

/** Campos de cada aba, na ordem da tela: o primeiro com erro recebe o foco. */
const TAB_FIELDS: Record<EditorTab, string[]> = {
  event: [
    'title',
    'date',
    'time',
    'location',
    'address',
    'category',
    'ticketUrl',
    'dance',
    'description',
    'note',
    'featured',
    'hidden',
  ],
  sponsorship: [
    'campaign',
    'campaign.sponsor',
    'campaign.start',
    'campaign.end',
    'campaign.placements',
    'campaign.id',
    'campaign.eventIds',
    'campaign.instagramMediaIds',
    'campaign.slugs',
  ],
};
const TAB_ORDER = Object.keys(TAB_FIELDS) as EditorTab[];

/** Fila “Para revisar”: a ordem é a da lista antes de salvar. */
export interface ReviewQueue {
  findNext: (id: string) => Promise<string | null>;
  goTo: (next: string | null, message?: string) => Promise<void>;
}

interface EventEditorProps {
  id: string;
  /** A aba fica com o pai para continuar a mesma ao trocar de evento. */
  tab: EditorTab;
  onTabChange: (tab: EditorTab) => void;
  detailsOpen: boolean;
  onDetailsToggle: (open: boolean) => void;
  versionBump: VersionBump | null;
  /** Só no filtro Para revisar. */
  queue: ReviewQueue | null;
  onSaved: () => void;
}

export function EventEditor({
  id,
  tab,
  onTabChange,
  detailsOpen,
  onDetailsToggle,
  versionBump,
  queue,
  onSaved,
}: EventEditorProps) {
  const { search, state } = useLocation();
  const queueState = state as QueueState | null;
  const advanced = queueState?.advanced ?? false;
  const editor = useEventEditor(id, { versionBump, onSaved });
  const [focusRequest, setFocusRequest] = useState<{ field: string } | null>(null);
  // Busca, filtro e página ficam na URL; só trocar de evento pede confirmação.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      editor.dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  const loaded = editor.ready !== null;
  useEffect(() => {
    // Em tela larga o foco continua na lista, para seguir com as setas. Na fila,
    // o botão clicado sumiu com o evento anterior: o foco vai para o título.
    if (loaded && (advanced || !isWideLayout())) {
      window.scrollTo(0, 0);
      document.getElementById('event-title')?.focus({ preventScroll: true });
    }
  }, [loaded, advanced]);

  // Depois de “Salvar” o evento pode sair da fila; o próximo já foi guardado.
  const nextAfterSave = useRef<string | null | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [advancing, setAdvancing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  useEffect(() => {
    if (!focusRequest) return;
    const element = document.getElementById(focusRequest.field.replace('.', '-'));
    element?.focus();
    element?.scrollIntoView({ block: 'center' });
  }, [focusRequest]);

  function goToField(field: string) {
    const target = TAB_ORDER.find((name) => TAB_FIELDS[name].includes(field));
    if (target) onTabChange(target);
    setFocusRequest({ field });
  }

  async function submit(goNext: boolean) {
    if (advancing) return;
    setQueueError(null);
    setAdvancing(true);
    try {
      let next = nextAfterSave.current;
      if (queue && next === undefined) next = await queue.findNext(id);
      if (!editor.dirty) {
        if (goNext && mounted.current) await queue?.goTo(next ?? null);
        return;
      }
      const { event, fields } = await editor.save();
      const first = TAB_ORDER.flatMap((name) => TAB_FIELDS[name]).find((field) =>
        fields.includes(field),
      );
      if (first) goToField(first);
      if (!event || !mounted.current) return;
      nextAfterSave.current = next;
      if (!goNext) return;
      const reason = notVisibleReason(event);
      await queue?.goTo(
        next ?? null,
        reason
          ? `“${event.title}” salvo, mas não aparece no site porque ${reason}.`
          : `“${event.title}” salvo.`,
      );
    } catch (caught) {
      setQueueError(errorMessage(caught));
    } finally {
      setAdvancing(false);
    }
  }

  if (editor.loadError) {
    return (
      <div className="p-4 sm:p-6">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            {editor.loadError}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={editor.reload} className={SECONDARY_BUTTON}>
              Tentar novamente
            </button>
            <Link to={{ pathname: '/', search }} className={SECONDARY_BUTTON}>
              Voltar para eventos
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!editor.ready) {
    return (
      <p role="status" className="p-6 text-sm text-slate-600">
        Carregando evento…
      </p>
    );
  }

  const { ready } = editor;
  const event = editor.preview ?? ready.detail;
  const tabProps = { editor, ...ready };
  const fixDate = () => goToField('date');

  function mark(name: EditorTab): TabMark {
    if (TAB_FIELDS[name].some((field) => editor.errors[field])) return 'error';
    const changed =
      name === 'sponsorship'
        ? editor.change !== null
        : TAB_FIELDS[name].some((field) => editor.dirtyFields.includes(field));
    return changed ? 'changed' : null;
  }

  return (
    <form
      noValidate
      aria-labelledby="event-title"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void submit(false);
      }}
      className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:h-full lg:min-h-0"
    >
      <div className="min-w-0 flex-1 lg:min-h-0 lg:overflow-y-auto xl:grid xl:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] xl:overflow-hidden">
        <div className="min-w-0 xl:min-h-0 xl:overflow-y-auto">
          <EventHeader
            editor={editor}
            event={event}
            savedSlug={ready.detail.slug}
            detailsOpen={detailsOpen}
            onDetailsToggle={onDetailsToggle}
            onFixDate={fixDate}
          />
          <details className="border-t border-slate-200 bg-white px-4 sm:px-6 xl:hidden">
            <summary className={SUMMARY_CLASS}>Post original</summary>
            <div className="max-w-2xl pb-4">
              <SourcePanel detail={ready.detail} />
            </div>
          </details>
          <Tabs
            label="Seções do evento"
            value={tab}
            onChange={onTabChange}
            items={[
              {
                value: 'event',
                label: 'Evento',
                mark: mark('event'),
                content: <EventTab {...tabProps} />,
              },
              {
                value: 'sponsorship',
                label: 'Patrocínio',
                mark: mark('sponsorship'),
                content: <SponsorshipTab {...tabProps} onFixDate={fixDate} />,
              },
            ]}
          />
        </div>
        <aside
          aria-label="Post original"
          className="hidden min-h-0 overflow-y-auto border-l border-slate-200 bg-white p-4 xl:block"
        >
          <SourcePanel detail={ready.detail} />
        </aside>
      </div>
      <SaveBar
        editor={editor}
        event={event}
        flash={queueState?.flash ?? null}
        error={queueError}
        busy={advancing}
        onNext={queue ? () => void submit(true) : null}
      />

      {blocker.state === 'blocked' ? (
        <ConfirmDialog
          title="Descartar alterações?"
          description="Há alterações não salvas neste evento. Se sair agora, elas serão perdidas."
          confirmLabel="Descartar e sair"
          onConfirm={async () => blocker.proceed()}
          onClose={() => blocker.reset()}
        />
      ) : null}
    </form>
  );
}
