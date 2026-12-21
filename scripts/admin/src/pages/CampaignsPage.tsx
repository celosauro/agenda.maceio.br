import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Copy, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';

import { deleteCampaign, errorMessage, fetchCampaigns, isAbortError } from '../api';
import { CampaignStatusBadge } from '../components/Badge';
import { CampaignDialog } from '../components/CampaignDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { CampaignsStateResponse, CampaignWithMeta } from '../types';
import {
  DANGER_BUTTON,
  PLACEMENT_META,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  formatDateAndTime,
  formatPeriod,
} from '../utils';

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-1 rounded-lg bg-slate-900 pl-3 text-xs text-slate-100">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap bg-transparent py-2 text-slate-100">
        {command}
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(command).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-slate-700"
        aria-label={`Copiar comando ${command}`}
      >
        {copied ? (
          <Check aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Copy aria-hidden="true" className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; campaign: CampaignWithMeta }
  | { kind: 'delete'; campaign: CampaignWithMeta }
  | null;

export default function CampaignsPage() {
  const [state, setState] = useState<CampaignsStateResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchCampaigns(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(result);
        setLoadError(null);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setLoadError(errorMessage(caught));
      });
    return () => controller.abort();
  }, [reloadToken]);

  function reload() {
    setDialog(null);
    setReloadToken((value) => value + 1);
  }

  function saved(next: CampaignsStateResponse & { changedFiles?: string[] }, message: string) {
    setState(next);
    setDialog(null);
    setNotice(message);
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Campanhas patrocinadas
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Cadastro de <code>src/data/sponsored-campaigns.json</code>. Evento listado ganha o selo{' '}
            <strong>Patrocinado</strong> e entra nos destaques. Passo a passo completo em{' '}
            <code>docs/PATROCINIOS.md</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setDialog({ kind: 'create' });
          }}
          disabled={!state}
          className={PRIMARY_BUTTON}
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Nova campanha
        </button>
      </div>

      {notice ? (
        <p
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {notice} Revise com <code>git diff src/data/sponsored-campaigns.json</code> e rode{' '}
          <code>npm run test:app</code>.
        </p>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{loadError}</span>
          </p>
          <button type="button" onClick={reload} className={`${SECONDARY_BUTTON} mt-3`}>
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            Tentar novamente
          </button>
        </div>
      ) : null}

      {!state && !loadError ? (
        <p role="status" className="mt-6 text-sm text-slate-600">
          Carregando campanhas…
        </p>
      ) : null}

      {state && state.errors.length > 0 ? (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">O arquivo atual não passa na validação do test:app:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {state.errors.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {state && state.campaigns.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-800">Nenhuma campanha cadastrada.</p>
        </div>
      ) : null}

      {state && state.campaigns.length > 0 ? (
        <ul className="mt-6 space-y-4">
          {[...state.campaigns].reverse().map((campaign) => (
            <li key={campaign.id}>
              <article
                aria-labelledby={`campaign-${campaign.id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2
                      id={`campaign-${campaign.id}`}
                      className="break-words text-lg font-semibold text-slate-900"
                    >
                      {campaign.sponsor}
                    </h2>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                      <code>{campaign.id}</code>
                      <span>{formatPeriod(campaign.start, campaign.end)}</span>
                      <CampaignStatusBadge status={campaign.status} />
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setDialog({ kind: 'edit', campaign });
                      }}
                      className={SECONDARY_BUTTON}
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      Editar<span className="sr-only"> campanha {campaign.id}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setDialog({ kind: 'delete', campaign });
                      }}
                      className={DANGER_BUTTON}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      Excluir<span className="sr-only"> campanha {campaign.id}</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(campaign.placements ?? []).map((placement) => (
                    <span
                      key={placement}
                      className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-900"
                    >
                      {PLACEMENT_META[placement]?.label ?? placement}
                    </span>
                  ))}
                  {(campaign.instagramMediaIds ?? []).length > 0 ? (
                    <span className="text-xs text-slate-600">
                      {campaign.instagramMediaIds?.length} mídia(s) do Instagram vinculada(s)
                    </span>
                  ) : null}
                </div>

                <h3 className="mt-4 text-sm font-semibold text-slate-800">Eventos</h3>
                <ul className="mt-1 space-y-1 text-sm">
                  {campaign.events.map((event) => (
                    <li key={event.id} className="break-words">
                      {event.exists ? (
                        <Link
                          to={`/eventos/${encodeURIComponent(event.id)}`}
                          className="inline-flex min-h-11 items-center font-medium text-rose-700 underline"
                        >
                          {event.title ?? event.id}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-800">{event.id}</span>
                      )}
                      {event.datePart ? (
                        <span className="text-slate-600">
                          {' '}
                          · {formatDateAndTime(event.datePart, event.time)}
                        </span>
                      ) : null}
                      {!event.exists ? (
                        <span className="ml-2 text-amber-800">
                          (saiu da coleta{campaign.status === 'ended' ? '' : ': remova ou troque o id'})
                        </span>
                      ) : !event.appears ? (
                        <span className="ml-2 text-amber-800">(fora da agenda)</span>
                      ) : null}
                    </li>
                  ))}
                </ul>

                <details className="mt-3">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-rose-700">
                    Comandos de links e relatório
                  </summary>
                  <p className="mt-1 text-xs text-slate-600">
                    Rode no terminal. O painel não executa nada nem acessa GA4 ou Instagram.
                  </p>
                  <div className="mt-2 space-y-2">
                    <CopyCommand command={`npm run sponsor:links -- --campaign ${campaign.id}`} />
                    <CopyCommand command={`npm run sponsor:report -- --campaign ${campaign.id}`} />
                  </div>
                </details>
              </article>
            </li>
          ))}
        </ul>
      ) : null}

      {state && dialog && (dialog.kind === 'create' || dialog.kind === 'edit') ? (
        <CampaignDialog
          campaign={dialog.kind === 'edit' ? dialog.campaign : undefined}
          placements={state.placements}
          version={state.version}
          onSaved={(next) =>
            saved(
              next,
              dialog.kind === 'edit'
                ? `Campanha “${dialog.campaign.id}” atualizada.`
                : `Campanha “${next.createdId}” criada.`,
            )
          }
          onClose={() => setDialog(null)}
          onReload={reload}
        />
      ) : null}

      {state && dialog?.kind === 'delete' ? (
        <ConfirmDialog
          title={`Excluir a campanha ${dialog.campaign.id}?`}
          description="Os eventos perdem o selo Patrocinado no próximo deploy. Links já divulgados continuam funcionando, mas o relatório deixa de encontrar a campanha."
          confirmLabel="Excluir campanha"
          busyLabel="Excluindo…"
          onConfirm={async () => {
            const next = await deleteCampaign(dialog.campaign.id, state.version);
            saved(next, `Campanha “${dialog.campaign.id}” excluída.`);
          }}
          onClose={() => setDialog(null)}
          onReload={reload}
        />
      ) : null}
    </div>
  );
}
