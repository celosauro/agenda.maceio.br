import { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Save } from 'lucide-react';

import type { EventEditorState } from '../../hooks/useEventEditor';
import type { EventDetail } from '../../types';
import {
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  SUMMARY_CLASS,
  formatDateAndTime,
  carouselText,
  listText,
  notVisibleReason,
} from '../../utils';
import { ConfirmDialog } from '../ConfirmDialog';

/** Diz se o evento está no ar depois de salvar, e não só que gravou. */
function SavedMessage({ event, files }: { event: EventDetail; files: string[] }) {
  const reason = notVisibleReason(event);
  return (
    <div
      role="status"
      className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
        reason
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
      }`}
    >
      {reason ? (
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <div className="min-w-0">
        <p className="font-semibold">
          {files.length === 0
            ? 'Nada mudou nos arquivos.'
            : reason
              ? `Salvo, mas o evento não aparece no site porque ${reason}.`
              : `Salvo${event.sponsorship ? ', com o selo Patrocinado' : ''}. Depois do deploy: ${listText(event.visibility)} · ${carouselText(event.visibility)}.`}
        </p>
        {files.length > 0 ? (
          <p className="mt-0.5 break-words text-xs">
            {files.map((file) => file.replace('src/data/', '')).join(', ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

interface SaveBarProps {
  editor: EventEditorState;
  event: EventDetail;
  /** O que aconteceu com o evento anterior da fila. */
  flash: string | null;
  /** Falha ao achar o próximo da fila. */
  error: string | null;
  busy: boolean;
  /** Só na fila de revisão. */
  onNext: (() => void) | null;
}

export function SaveBar({ editor, event, flash, error, busy, onNext }: SaveBarProps) {
  const { changeCount, dirty, failure, savedFiles, saving, simulation, simulating } = editor;
  const [discardOpen, setDiscardOpen] = useState(false);
  const warnings = simulation?.warnings.length ? simulation.warnings : (failure?.warnings ?? []);

  return (
    <div className="sticky bottom-0 z-10 max-h-[60dvh] space-y-2 overflow-y-auto border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] sm:px-6 lg:static">
      {warnings.length > 0 ? (
        <ul
          role="alert"
          className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
        >
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      {failure ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>{failure.message}</p>
          {failure.conflict ? (
            <button type="button" onClick={editor.reload} className={`${SECONDARY_BUTTON} mt-2`}>
              Recarregar e descartar alterações
            </button>
          ) : null}
        </div>
      ) : null}

      {editor.simulationError ? (
        <p role="alert" className="text-sm font-medium text-red-800">
          {editor.simulationError}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm font-medium text-red-800">
          {error}
        </p>
      ) : null}

      {flash && !dirty && !savedFiles ? (
        <p role="status" className="break-words text-sm font-medium text-emerald-900">
          {flash}
        </p>
      ) : null}

      {savedFiles && !dirty ? <SavedMessage event={event} files={savedFiles} /> : null}

      {dirty ? (
        <details>
          <summary className={SUMMARY_CLASS}>O que será gravado</summary>
          <div className="space-y-1 pb-1 text-sm text-slate-700" aria-busy={simulating}>
            {!simulation ? (
              <p>Calculando…</p>
            ) : !simulation.event || simulation.errors.length > 0 ? (
              <p>Preencha os campos pendentes para ver o resultado.</p>
            ) : (
              <>
                <p className="break-words">
                  <strong className="font-semibold text-slate-900">{simulation.event.title}</strong>{' '}
                  · {formatDateAndTime(simulation.event.datePart, simulation.event.time)} ·{' '}
                  {simulation.event.location} · {simulation.event.categoryLabel}
                </p>
                {simulation.changedFiles.length > 0 ? (
                  <ul className="flex flex-wrap gap-1">
                    {simulation.changedFiles.map((file) => (
                      <li key={file}>
                        <code className="break-all">{file.replace('src/data/', '')}</code>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nenhum arquivo muda: os valores equivalem aos atuais.</p>
                )}
              </>
            )}
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-xs text-slate-700 sm:text-sm">
          {dirty
            ? `${changeCount} ${changeCount === 1 ? 'alteração' : 'alterações'}`
            : 'Sem alterações'}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          {dirty || !onNext ? (
            <>
              <button
                type="button"
                onClick={() => setDiscardOpen(true)}
                disabled={!dirty || saving || busy}
                className={`${SECONDARY_BUTTON} max-sm:px-3`}
              >
                Descartar
              </button>
              <button
                type="submit"
                disabled={!dirty || saving || busy}
                className={`${onNext ? SECONDARY_BUTTON : PRIMARY_BUTTON} max-sm:px-3`}
              >
                <Save aria-hidden="true" className="h-4 w-4 max-sm:hidden" />
                {saving ? 'Salvando…' : 'Salvar'}
              </button>
            </>
          ) : null}
          {onNext ? (
            <button
              type="button"
              onClick={onNext}
              disabled={saving || busy}
              className={`${dirty || savedFiles ? PRIMARY_BUTTON : SECONDARY_BUTTON} max-sm:px-3`}
            >
              {dirty ? 'Salvar e ir para o próximo' : savedFiles ? 'Ir para o próximo' : 'Pular'}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {discardOpen ? (
        <ConfirmDialog
          title="Descartar alterações?"
          description="O evento e o patrocínio voltam ao que está gravado."
          confirmLabel="Descartar"
          onConfirm={async () => {
            editor.discard();
            setDiscardOpen(false);
          }}
          onClose={() => setDiscardOpen(false)}
        />
      ) : null}
    </div>
  );
}
