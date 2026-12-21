import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, HeartHandshake, Link2, Pencil, Trash2, Undo2 } from 'lucide-react';

import { errorMessage, fetchCampaigns } from '../../api';
import { editCampaignDraft, newCampaignDraft } from '../../eventForm';
import type { TabProps } from '../../hooks/useEventEditor';
import type { CampaignEventRef, CampaignWithMeta } from '../../types';
import {
  PLACEMENT_LABELS,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  SUMMARY_CLASS,
  TEXT_BUTTON,
  carouselText,
  formatDateAndTime,
  formatDatePt,
  formatPeriod,
  notVisibleReason,
} from '../../utils';
import { CampaignStatusBadge } from '../Badge';
import { ConfirmDialog } from '../ConfirmDialog';
import { CopyCommand } from '../CopyCommand';
import { Field, FieldError } from '../Field';
import { CampaignFields } from './CampaignFields';

function focusSoon(id: string) {
  window.setTimeout(() => document.getElementById(id)?.focus());
}

function refTitle(item: CampaignEventRef): string {
  return item.title ?? `${item.id} (saiu da coleta)`;
}

/** “Ao excluir…”: diz pelo nome quem perde o selo. */
function deleteText({ events }: CampaignWithMeta): string {
  const names = events.map((item) => `“${refTitle(item)}”`).join(', ');
  return `${events.length === 1 ? 'Perde' : 'Perdem'} o selo Patrocinado: ${names}. O relatório deixa de encontrar a campanha. Só vale depois de salvar.`;
}

export function SponsorshipTab(props: TabProps & { onFixDate: () => void }) {
  const { editor, detail, taxonomy, form, today, onFixDate } = props;
  const { draft, startDraft, errors } = editor;
  const [removing, setRemoving] = useState<{ campaign: CampaignWithMeta; last: boolean } | null>(
    null,
  );
  const [existing, setExisting] = useState<CampaignWithMeta[] | null>(null);
  const [existingError, setExistingError] = useState<string | null>(null);

  const event = editor.preview ?? detail;
  const reason = notVisibleReason(event);
  const adding = draft?.action === 'create' || draft?.action === 'attach';
  const running = detail.campaigns.some(
    (campaign) =>
      campaign.status !== 'ended' &&
      !((draft?.action === 'detach' || draft?.action === 'delete') && draft.id === campaign.id),
  );
  const pastDate = event.status.appears && !event.status.upcoming;
  const suggestion = event.suggestedDate;
  // “Destaque no site” contratado, mas o carrossel não vai mostrar o evento.
  const wantsHighlight =
    draft?.action === 'create' || draft?.action === 'update'
      ? draft.form.placements.includes('destaque')
      : detail.campaigns.some(
          (campaign) => campaign.status !== 'ended' && campaign.placements?.includes('destaque'),
        );
  const { carousel } = event.visibility;
  const outOfCarousel =
    carousel === 'weekday' || carousel === 'later' || (carousel === 'full' && event.sponsorship);

  async function startAttach() {
    startDraft({ action: 'attach', id: '' });
    setExisting(null);
    setExistingError(null);
    try {
      const state = await fetchCampaigns();
      const mine = new Set(detail.campaigns.map((campaign) => campaign.id));
      setExisting(state.campaigns.filter((campaign) => !mine.has(campaign.id)).reverse());
      focusSoon('campaign-existing');
    } catch (caught) {
      setExistingError(errorMessage(caught));
    }
  }

  function cancelDraft() {
    startDraft(null);
    focusSoon('sponsor-new');
  }

  return (
    <div className="space-y-4">
      {reason && (running || adding) ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="flex items-start gap-2 font-semibold">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            Este evento não aparece no site porque {reason}.
          </p>
          {pastDate ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestion && form.date !== suggestion ? (
                <button
                  type="button"
                  onClick={() => editor.updateField('date', suggestion)}
                  className={SECONDARY_BUTTON}
                >
                  Usar {formatDatePt(suggestion)}
                </button>
              ) : null}
              <button type="button" onClick={onFixDate} className={SECONDARY_BUTTON}>
                Corrigir data
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!reason && wantsHighlight && outOfCarousel ? (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold">Destaque no site:</strong> o selo aparece no card e na
            página do evento. {carouselText(event.visibility)}.
          </span>
        </p>
      ) : null}

      <FieldError id="campaign-error" message={errors.campaign} />

      {detail.campaigns.map((campaign) => (
        <CampaignCard
          key={campaign.id}
          {...props}
          campaign={campaign}
          onRemove={() => {
            if (campaign.events.some((item) => !detail.ownIds.includes(item.id))) {
              startDraft({ action: 'detach', id: campaign.id });
            } else {
              setRemoving({ campaign, last: true });
            }
          }}
          onDelete={() => setRemoving({ campaign, last: false })}
          onCancel={cancelDraft}
        />
      ))}

      {detail.campaigns.length > 0 && !adding ? (
        <p className="text-sm text-slate-600">
          O selo Patrocinado aparece enquanto a campanha existir, mesmo fora do período. Para tirar o
          selo, retire o evento.
        </p>
      ) : null}

      {draft?.action === 'create' ? (
        <section
          aria-labelledby="new-campaign-title"
          className="rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 id="new-campaign-title" className="font-semibold text-slate-900">
              Novo patrocínio
            </h3>
            <button type="button" onClick={cancelDraft} className={TEXT_BUTTON}>
              Cancelar
            </button>
          </div>
          <CampaignFields
            editor={editor}
            form={draft.form}
            editing={false}
            placements={taxonomy.placements}
          />
        </section>
      ) : null}

      {draft?.action === 'attach' ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          {existingError ? (
            <p role="alert" className="text-sm text-red-800">
              {existingError}
            </p>
          ) : !existing ? (
            <p role="status" className="text-sm text-slate-600">
              Carregando campanhas…
            </p>
          ) : existing.length === 0 ? (
            <p role="status" className="text-sm text-slate-700">
              Não há outra campanha cadastrada.
            </p>
          ) : (
            <Field id="campaign-existing" label="Incluir na campanha">
              {(control) => (
                <select
                  {...control}
                  value={draft.id}
                  onChange={(change) => startDraft({ action: 'attach', id: change.target.value })}
                >
                  <option value="">Escolha uma campanha</option>
                  {existing.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.sponsor} · {formatPeriod(campaign.start, campaign.end)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <button type="button" onClick={cancelDraft} className={`${TEXT_BUTTON} -ml-2 mt-2`}>
            Cancelar
          </button>
        </section>
      ) : null}

      {!draft ? (
        <div className="flex flex-wrap gap-2">
          <button
            id="sponsor-new"
            type="button"
            onClick={() => {
              startDraft(newCampaignDraft(event, today));
              focusSoon('campaign-sponsor');
            }}
            className={detail.campaigns.length > 0 ? SECONDARY_BUTTON : PRIMARY_BUTTON}
          >
            <HeartHandshake aria-hidden="true" className="h-4 w-4" />
            {detail.campaigns.length > 0 ? 'Novo patrocínio' : 'Patrocinar este evento'}
          </button>
          <button type="button" onClick={() => void startAttach()} className={SECONDARY_BUTTON}>
            <Link2 aria-hidden="true" className="h-4 w-4" />
            Incluir em campanha existente
          </button>
        </div>
      ) : null}

      {removing ? (
        <ConfirmDialog
          title={`Excluir a campanha ${removing.campaign.id}?`}
          description={
            removing.last
              ? 'Este é o único evento da campanha, então retirá-lo exclui a campanha. O relatório deixa de encontrá-la. Só vale depois de salvar.'
              : deleteText(removing.campaign)
          }
          confirmLabel="Excluir campanha"
          onConfirm={async () => {
            startDraft({ action: 'delete', id: removing.campaign.id });
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

interface CampaignCardProps extends TabProps {
  campaign: CampaignWithMeta;
  onRemove: () => void;
  onDelete: () => void;
  onCancel: () => void;
}

function CampaignCard({
  editor,
  detail,
  taxonomy,
  campaign,
  onRemove,
  onDelete,
  onCancel,
}: CampaignCardProps) {
  const { draft, startDraft } = editor;
  const own = draft && draft.action !== 'create' && draft.id === campaign.id ? draft : null;
  const leaving = own?.action === 'detach' || own?.action === 'delete';
  const { search } = useLocation();
  const others = campaign.events.filter((item) => !detail.ownIds.includes(item.id));
  const headingId = `campaign-card-${campaign.id}`;

  return (
    <article aria-labelledby={headingId} className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3
          id={headingId}
          className={`min-w-0 break-words font-semibold text-slate-900 ${leaving ? 'line-through' : ''}`}
        >
          {campaign.sponsor}
        </h3>
        <CampaignStatusBadge status={campaign.status} />
      </div>

      {own?.action === 'update' ? (
        <div className="mt-4">
          <CampaignFields
            editor={editor}
            form={own.form}
            editing
            placements={taxonomy.placements}
          />
          <button type="button" onClick={onCancel} className={`${TEXT_BUTTON} -ml-2 mt-2`}>
            Cancelar edição
          </button>
        </div>
      ) : (
        <p className="mt-1 text-sm text-slate-700">
          {formatPeriod(campaign.start, campaign.end)}
          {(campaign.placements ?? []).length > 0
            ? ` · ${campaign.placements?.map((item) => PLACEMENT_LABELS[item] ?? item).join(', ')}`
            : ''}
        </p>
      )}

      {others.length > 0 && own?.action !== 'update' ? (
        <div className="mt-2 text-sm text-slate-700">
          <p>Também vale para:</p>
          <ul>
            {others.map((item) => (
              <li key={item.id}>
                {item.openId ? (
                  <Link
                    to={{ pathname: `/eventos/${encodeURIComponent(item.openId)}`, search }}
                    className="flex min-h-11 flex-col justify-center rounded-lg py-1 font-medium text-slate-900 underline decoration-slate-400 underline-offset-2 hover:decoration-slate-900"
                  >
                    <span className="break-words">{refTitle(item)}</span>
                  </Link>
                ) : (
                  <span className="block break-words py-1">{refTitle(item)}</span>
                )}
                {item.datePart ? (
                  <span className="block pb-1 text-xs text-slate-600">
                    {formatDateAndTime(item.datePart, item.time)}
                    {item.upcoming ? '' : ' · já passou'}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {leaving ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-medium text-amber-950">
          <p role="status">
            {own?.action === 'delete'
              ? 'A campanha será excluída ao salvar.'
              : 'O evento será retirado ao salvar.'}
          </p>
          <button type="button" onClick={onCancel} className={TEXT_BUTTON}>
            <Undo2 aria-hidden="true" className="h-4 w-4" />
            Desfazer
          </button>
        </div>
      ) : null}

      {!own ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(draft)}
            onClick={() => {
              startDraft(editCampaignDraft(campaign, detail));
              focusSoon('campaign-sponsor');
            }}
            className={SECONDARY_BUTTON}
          >
            <Pencil aria-hidden="true" className="h-4 w-4" />
            Editar<span className="sr-only"> campanha {campaign.id}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(draft)}
            onClick={onRemove}
            className={SECONDARY_BUTTON}
          >
            Retirar evento<span className="sr-only"> da campanha {campaign.id}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(draft)}
            onClick={onDelete}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 sm:ml-auto"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Excluir campanha<span className="sr-only"> {campaign.id}</span>
          </button>
          {draft ? (
            <p className="basis-full text-xs text-slate-600">
              Salve ou cancele a outra mudança de patrocínio para mexer nesta campanha.
            </p>
          ) : null}
        </div>
      ) : null}

      <details>
        <summary className={SUMMARY_CLASS}>Links e relatório</summary>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">Copie e rode no terminal.</p>
          <CopyCommand command={`npm run sponsor:links -- --campaign ${campaign.id}`} />
          <CopyCommand command={`npm run sponsor:report -- --campaign ${campaign.id}`} />
        </div>
      </details>
    </article>
  );
}
