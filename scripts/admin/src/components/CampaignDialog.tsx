import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Plus, Save, Search, Trash2 } from 'lucide-react';

import {
  ApiClientError,
  createCampaign,
  errorMessage,
  fetchEvents,
  isAbortError,
  updateCampaign,
} from '../api';
import type {
  Campaign,
  CampaignMutationResponse,
  CampaignWithMeta,
  EventSummary,
} from '../types';
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PLACEMENT_META,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  controlClass,
  formatDateAndTime,
  suggestCampaignId,
} from '../utils';
import { Dialog } from './Dialog';

interface CampaignDialogProps {
  campaign?: CampaignWithMeta;
  placements: string[];
  version: string;
  onSaved: (state: CampaignMutationResponse) => void;
  onClose: () => void;
  onReload: () => void;
}

interface EventLabel {
  title: string;
  when: string;
  slug: string;
}

function splitList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function CampaignDialog({
  campaign,
  placements,
  version,
  onSaved,
  onClose,
  onReload,
}: CampaignDialogProps) {
  const editing = Boolean(campaign);
  const [id, setId] = useState(campaign?.id ?? '');
  const [idTouched, setIdTouched] = useState(editing);
  const [sponsor, setSponsor] = useState(campaign?.sponsor ?? '');
  const [start, setStart] = useState(campaign?.start ?? '');
  const [end, setEnd] = useState(campaign?.end ?? '');
  const [selectedPlacements, setSelectedPlacements] = useState<string[]>(
    campaign?.placements ?? ['destaque'],
  );
  const [eventIds, setEventIds] = useState<string[]>(campaign?.eventIds ?? []);
  const [labels, setLabels] = useState<Record<string, EventLabel>>(() =>
    Object.fromEntries(
      (campaign?.events ?? []).map((event) => [
        event.id,
        {
          title: event.title ?? '(evento fora da coleta)',
          when: event.datePart ? formatDateAndTime(event.datePart, event.time) : '',
          slug: event.slug,
        },
      ]),
    ),
  );
  const [mediaIds, setMediaIds] = useState((campaign?.instagramMediaIds ?? []).join('\n'));
  const [slugs, setSlugs] = useState((campaign?.slugs ?? []).join('\n'));

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EventSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const effectiveId = idTouched ? id : suggestCampaignId(sponsor, start);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      fetchEvents({ q: trimmed, filter: 'eligible', pageSize: 10 }, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return;
          setResults(response.items);
          setSearchError(null);
        })
        .catch((caught) => {
          if (isAbortError(caught) || controller.signal.aborted) return;
          setSearchError(errorMessage(caught));
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function addEvent(event: EventSummary) {
    if (eventIds.includes(event.id)) return;
    setEventIds((previous) => [...previous, event.id]);
    setLabels((previous) => ({
      ...previous,
      [event.id]: {
        title: event.title,
        when: formatDateAndTime(event.datePart, event.time),
        slug: event.slug,
      },
    }));
  }

  function togglePlacement(placement: string, checked: boolean) {
    setSelectedPlacements((previous) =>
      checked
        ? placements.filter((item) => item === placement || previous.includes(item))
        : previous.filter((item) => item !== placement),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setErrors([]);
    setConflict(false);
    const payload: Campaign = {
      id: effectiveId.trim(),
      sponsor,
      eventIds,
      start,
      end,
      placements: selectedPlacements,
      instagramMediaIds: splitList(mediaIds),
      slugs: splitList(slugs),
    };
    try {
      const state = campaign
        ? await updateCampaign(campaign.id, version, payload)
        : await createCampaign(version, payload);
      onSaved(state);
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        setError(caught.message);
        setErrors(caught.errors);
        setConflict(caught.status === 409);
      } else {
        setError('Não foi possível salvar a campanha.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      title={editing ? `Editar campanha ${campaign?.id}` : 'Nova campanha patrocinada'}
      description="Grava em src/data/sponsored-campaigns.json com a mesma validação do npm run test:app."
      onClose={onClose}
      size="lg"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="campaign-sponsor" className={LABEL_CLASS}>
              Patrocinador
            </label>
            <input
              id="campaign-sponsor"
              type="text"
              value={sponsor}
              onChange={(event) => setSponsor(event.target.value)}
              data-autofocus
              className={`${INPUT_CLASS} mt-1`}
              aria-describedby="campaign-sponsor-hint"
            />
            <p id="campaign-sponsor-hint" className="mt-1 text-xs text-slate-600">
              Nome como aparece no selo e no relatório.
            </p>
          </div>
          <div>
            <label htmlFor="campaign-id" className={LABEL_CLASS}>
              Id da campanha
            </label>
            <input
              id="campaign-id"
              type="text"
              value={effectiveId}
              readOnly={editing}
              onChange={(event) => {
                setIdTouched(true);
                setId(event.target.value);
              }}
              aria-describedby="campaign-id-hint"
              className={`${INPUT_CLASS} mt-1 ${editing ? 'bg-slate-100' : ''}`}
            />
            <p id="campaign-id-hint" className="mt-1 text-xs text-slate-600">
              {editing
                ? 'O id não muda depois de criado: ele está nos links (utm_campaign) já divulgados.'
                : 'Slug (a-z, 0-9, hífen). Vira utm_campaign=patrocinio-<id>. Não mude depois de divulgar os links.'}
            </p>
          </div>
          <div>
            <label htmlFor="campaign-start" className={LABEL_CLASS}>
              Início
            </label>
            <input
              id="campaign-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>
          <div>
            <label htmlFor="campaign-end" className={LABEL_CLASS}>
              Fim
            </label>
            <input
              id="campaign-end"
              type="date"
              value={end}
              min={start || undefined}
              onChange={(event) => setEnd(event.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>
        </div>

        <fieldset>
          <legend className={LABEL_CLASS}>Peças contratadas</legend>
          <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
            {placements.map((placement) => (
              <label
                key={placement}
                className="flex min-h-11 cursor-pointer items-start gap-2 py-1 text-sm text-slate-800"
              >
                <input
                  type="checkbox"
                  checked={selectedPlacements.includes(placement)}
                  onChange={(event) => togglePlacement(placement, event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-400"
                />
                <span>
                  <span className="font-medium">{PLACEMENT_META[placement]?.label ?? placement}</span>
                  <span className="block text-xs text-slate-600">
                    {PLACEMENT_META[placement]?.hint ?? ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className={LABEL_CLASS}>Eventos da campanha</legend>
          {eventIds.length === 0 ? (
            <p className="text-sm text-slate-600">Nenhum evento selecionado.</p>
          ) : (
            <ul className="space-y-2">
              {eventIds.map((eventId) => (
                <li
                  key={eventId}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-slate-900">
                      {labels[eventId]?.title ?? eventId}
                    </p>
                    <p className="text-slate-600">{labels[eventId]?.when}</p>
                    <p className="break-all text-xs text-slate-500">
                      {eventId}
                      {labels[eventId]?.slug ? ` · /evento/${labels[eventId].slug}/` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEventIds((previous) => previous.filter((item) => item !== eventId))}
                    className={SECONDARY_BUTTON}
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    Remover<span className="sr-only"> {labels[eventId]?.title ?? eventId}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div>
            <label htmlFor="campaign-event-search" className="block text-sm font-medium text-slate-800">
              Adicionar evento (busca por título, local, slug ou id)
            </label>
            <div className="relative mt-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              />
              <input
                id="campaign-event-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoComplete="off"
                className={`${INPUT_CLASS} pl-10`}
              />
            </div>
            <p role="status" aria-live="polite" className="mt-1 text-xs text-slate-600">
              {searching
                ? 'Buscando…'
                : searchError
                  ? searchError
                  : query.trim().length >= 2
                    ? `${results.length} resultado(s) na agenda`
                    : ''}
            </p>
            {results.length > 0 ? (
              <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                {results.map((result) => {
                  const added = eventIds.includes(result.id);
                  return (
                    <li
                      key={result.id}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-medium text-slate-900">{result.title}</p>
                        <p className="text-slate-600">
                          {formatDateAndTime(result.datePart, result.time)} · {result.location}
                        </p>
                        <p className="break-all text-xs text-slate-500">{result.slug}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addEvent(result)}
                        disabled={added}
                        className={SECONDARY_BUTTON}
                      >
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        {added ? 'Adicionado' : 'Adicionar'}
                        <span className="sr-only"> {result.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="campaign-media" className={LABEL_CLASS}>
              Ids de mídia do Instagram (opcional)
            </label>
            <textarea
              id="campaign-media"
              rows={3}
              value={mediaIds}
              onChange={(event) => setMediaIds(event.target.value)}
              aria-describedby="campaign-media-hint"
              className={`${controlClass(false)} mt-1 font-mono text-sm`}
            />
            <p id="campaign-media-hint" className="mt-1 text-xs text-slate-600">
              Posts e stories publicados à mão; um por linha. O <code>ig:publish --campaign</code>{' '}
              já vincula sozinho.
            </p>
          </div>
          <div>
            <label htmlFor="campaign-slugs" className={LABEL_CLASS}>
              Slugs extras (opcional)
            </label>
            <textarea
              id="campaign-slugs"
              rows={3}
              value={slugs}
              onChange={(event) => setSlugs(event.target.value)}
              aria-describedby="campaign-slugs-hint"
              className={`${controlClass(false)} mt-1 font-mono text-sm`}
            />
            <p id="campaign-slugs-hint" className="mt-1 text-xs text-slate-600">
              Slugs de eventos que já saíram da agenda, para relatórios tardios.
            </p>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <p className="flex items-start gap-2 font-semibold">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
            {errors.length > 0 ? (
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {errors.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
            {conflict ? (
              <button type="button" onClick={onReload} className={`${SECONDARY_BUTTON} mt-3`}>
                Recarregar campanhas
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
            Cancelar
          </button>
          <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
            <Save aria-hidden="true" className="h-4 w-4" />
            {submitting ? 'Gravando…' : editing ? 'Salvar campanha' : 'Criar campanha'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
