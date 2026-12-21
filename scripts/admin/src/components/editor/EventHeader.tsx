import { useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ExternalLink, RotateCcw } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

import type { EventEditorState } from '../../hooks/useEventEditor';
import type { EventDetail } from '../../types';
import {
  SUMMARY_CLASS,
  TEXT_BUTTON,
  carouselText,
  eventPageUrl,
  formatDateAndTime,
  instagramProfileUrl,
  listText,
  notVisibleReason,
} from '../../utils';
import { ConfirmDialog } from '../ConfirmDialog';
import { Thumbnail } from '../Thumbnail';

interface EventHeaderProps {
  editor: EventEditorState;
  /** Evento como ficaria com as mudanças pendentes. */
  event: EventDetail;
  /** Endereço com o que está gravado; vazio = fora da agenda, sem página. */
  savedSlug: string;
  detailsOpen: boolean;
  onDetailsToggle: (open: boolean) => void;
  onFixDate: () => void;
}

function ExternalAnchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="wrap-anywhere font-medium text-rose-700 underline underline-offset-2 hover:text-rose-900"
    >
      {children}
      <ExternalLink aria-hidden="true" className="ml-1 inline h-3.5 w-3.5" />
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

export function EventHeader({
  editor,
  event,
  savedSlug,
  detailsOpen,
  onDetailsToggle,
  onFixDate,
}: EventHeaderProps) {
  const { search } = useLocation();
  const [restoreOpen, setRestoreOpen] = useState(false);
  const reason = notVisibleReason(event);
  const dateProblem = editor.notices.some((notice) => notice.code !== 'sponsored-not-listed');

  return (
    <header className="bg-white px-4 pt-3 sm:px-6 lg:pt-5">
      <Link to={{ pathname: '/', search }} className={`${TEXT_BUTTON} -ml-2 lg:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Eventos
      </Link>
      <div className="flex items-start gap-4">
        <Thumbnail src={event.thumbnail} className="h-20 w-20 sm:h-24 sm:w-24" />
        <div className="min-w-0 flex-1">
          <h2
            id="event-title"
            tabIndex={-1}
            className="break-words text-xl font-bold tracking-tight text-slate-900 outline-none sm:text-2xl"
          >
            {event.title || '(sem título)'}
          </h2>
          <p className="mt-0.5 break-words text-sm text-slate-700">
            {formatDateAndTime(event.datePart, event.time)} · {event.location}
          </p>
          <p
            className={`mt-1 flex items-start gap-2 text-sm font-semibold ${
              reason ? 'text-amber-900' : 'text-emerald-800'
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                reason ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
            />
            {event.status.hidden
              ? 'Oculto'
              : reason
                ? `Não aparece no site: ${reason}`
                : listText(event.visibility)}
          </p>
          {reason ? null : (
            <p className="mt-0.5 pl-4 text-sm text-slate-700">{carouselText(event.visibility)}</p>
          )}
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        {dateProblem ? (
          <button type="button" onClick={onFixDate} className={`${TEXT_BUTTON} -ml-2`}>
            Corrigir data
          </button>
        ) : null}
        {event.sourceUrl ? (
          <a
            href={event.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${TEXT_BUTTON} -ml-2 xl:hidden`}
          >
            Ver post
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only">(abre em nova aba)</span>
          </a>
        ) : null}
      </div>

      <details
        open={detailsOpen}
        onToggle={(toggled) => onDetailsToggle(toggled.currentTarget.open)}
      >
        <summary className={SUMMARY_CLASS}>Detalhes técnicos</summary>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm text-slate-700">
          <dt className="font-semibold">Página</dt>
          <dd>
            {savedSlug ? (
              <ExternalAnchor href={eventPageUrl(savedSlug)}>
                {eventPageUrl(savedSlug).replace('https://', '')}
              </ExternalAnchor>
            ) : (
              'Sem página no site'
            )}
            {event.slug && event.slug !== savedSlug ? (
              <span className="block break-words text-amber-900">
                Muda para /evento/{event.slug}/ depois de salvar e publicar.
              </span>
            ) : null}
          </dd>
          {event.sourceUsername ? (
            <>
              <dt className="font-semibold">Perfil</dt>
              <dd>
                <ExternalAnchor href={instagramProfileUrl(event.sourceUsername)}>
                  @{event.sourceUsername}
                </ExternalAnchor>
              </dd>
            </>
          ) : null}
          <dt className="font-semibold">Id</dt>
          <dd>
            <code className="break-all">{event.id}</code>
          </dd>
        </dl>
        <button
          type="button"
          onClick={() => setRestoreOpen(true)}
          className={`${TEXT_BUTTON} -ml-2`}
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          Restaurar dados da coleta
        </button>
      </details>

      {restoreOpen ? (
        <ConfirmDialog
          title="Restaurar dados da coleta?"
          description="Todos os campos voltam ao que veio do Instagram, sem destaque manual nem ocultação. O patrocínio não muda. Nada é gravado até você salvar."
          confirmLabel="Restaurar campos"
          onConfirm={async () => {
            editor.restoreOriginal();
            setRestoreOpen(false);
          }}
          onClose={() => setRestoreOpen(false)}
        />
      ) : null}
    </header>
  );
}
