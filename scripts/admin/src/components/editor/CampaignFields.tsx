import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';

import { errorMessage, fetchEvents, isAbortError } from '../../api';
import { campaignFormId } from '../../eventForm';
import type { CampaignForm } from '../../eventForm';
import type { EventEditorState } from '../../hooks/useEventEditor';
import type { EventSummary } from '../../types';
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PLACEMENT_LABELS,
  SUMMARY_CLASS,
  formatDateAndTime,
} from '../../utils';
import { Field, FieldError } from '../Field';

interface CampaignFieldsProps {
  editor: EventEditorState;
  form: CampaignForm;
  editing: boolean;
  placements: string[];
}

const ADVANCED = ['id', 'eventIds', 'instagramMediaIds', 'slugs'];

export function CampaignFields({ editor, form, editing, placements }: CampaignFieldsProps) {
  const { updateCampaign } = editor;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const error = (field: string) => editor.errors[`campaign.${field}`];
  // Sem patrocinador o id sugerido fica vazio: o que falta é o patrocinador.
  const idError = error('sponsor') ? undefined : error('id');
  const advancedError = ADVANCED.some((field) => (field === 'id' ? idError : error(field)));

  return (
    <div className="space-y-5">
      <Field id="campaign-sponsor" label="Patrocinador" error={error('sponsor')}>
        {(control) => (
          <input
            {...control}
            type="text"
            autoComplete="off"
            value={form.sponsor}
            onChange={(event) => updateCampaign('sponsor', event.target.value)}
          />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="campaign-start" label="Início" error={error('start')}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={form.start}
              onChange={(event) => updateCampaign('start', event.target.value)}
            />
          )}
        </Field>
        <Field id="campaign-end" label="Fim" error={error('end')}>
          {(control) => (
            <input
              {...control}
              type="date"
              min={form.start || undefined}
              value={form.end}
              onChange={(event) => updateCampaign('end', event.target.value)}
            />
          )}
        </Field>
      </div>

      <fieldset id="campaign-placements" tabIndex={-1}>
        <legend className={LABEL_CLASS}>Peças contratadas</legend>
        <div className="mt-1 grid gap-x-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
          {placements.map((placement) => (
            <label
              key={placement}
              className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800"
            >
              <input
                type="checkbox"
                checked={form.placements.includes(placement)}
                onChange={(event) =>
                  updateCampaign(
                    'placements',
                    placements.filter((item) =>
                      item === placement ? event.target.checked : form.placements.includes(item),
                    ),
                  )
                }
                className="h-5 w-5 shrink-0"
              />
              {PLACEMENT_LABELS[placement] ?? placement}
            </label>
          ))}
        </div>
        <FieldError id="campaign-placements-error" message={error('placements')} />
      </fieldset>

      <details
        open={advancedOpen || advancedError}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
      >
        <summary className={SUMMARY_CLASS}>Opções avançadas</summary>
        <div className="space-y-5 pt-1">
          <Field
            id="campaign-id"
            label="Id da campanha"
            error={idError}
            hint={
              editing
                ? 'Não muda: está nos links já divulgados.'
                : 'Vai nos links (utm_campaign) e não muda depois de criado.'
            }
          >
            {(control) => (
              <input
                {...control}
                type="text"
                autoComplete="off"
                readOnly={editing}
                value={campaignFormId(form)}
                onChange={(event) => updateCampaign('id', event.target.value)}
                className={`${control.className} read-only:bg-slate-100`}
              />
            )}
          </Field>

          <OtherEvents editor={editor} form={form} error={error('eventIds')} />

          <Field
            id="campaign-instagramMediaIds"
            label="Ids de mídia do Instagram (opcional)"
            error={error('instagramMediaIds')}
            hint={
              <>
                Só para o que foi publicado à mão, um por linha. O <code>ig:publish --campaign</code>{' '}
                vincula sozinho.
              </>
            }
          >
            {(control) => (
              <textarea
                {...control}
                rows={2}
                value={form.instagramMediaIds}
                onChange={(event) => updateCampaign('instagramMediaIds', event.target.value)}
              />
            )}
          </Field>
          <Field
            id="campaign-slugs"
            label="Slugs extras (opcional)"
            error={error('slugs')}
            hint="Eventos que já saíram da agenda, para o relatório."
          >
            {(control) => (
              <textarea
                {...control}
                rows={2}
                value={form.slugs}
                onChange={(event) => updateCampaign('slugs', event.target.value)}
              />
            )}
          </Field>
        </div>
      </details>
    </div>
  );
}

function OtherEvents({
  editor,
  form,
  error,
}: {
  editor: EventEditorState;
  form: CampaignForm;
  error?: string;
}) {
  const [query, setQuery] = useState('');
  const [withPast, setWithPast] = useState(false);
  const [search, setSearch] = useState<{
    key: string;
    items: EventSummary[];
    error: string | null;
  } | null>(null);
  const trimmed = query.trim();
  const active = trimmed.length >= 2;
  const key = `${withPast}:${trimmed}`;
  const results = active && search?.key === key ? search : null;
  const others = form.events.filter((event) => !event.own);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchEvents(
        { q: trimmed, filter: withPast ? 'eligible' : 'upcoming', pageSize: 10 },
        controller.signal,
      )
        .then((response) => {
          if (!controller.signal.aborted) {
            setSearch({ key, items: response.items, error: null });
          }
        })
        .catch((caught) => {
          if (isAbortError(caught) || controller.signal.aborted) return;
          setSearch({ key, items: [], error: errorMessage(caught) });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, trimmed, withPast, key]);

  const candidates = (results?.items ?? []).filter(
    (item) => !form.events.some((event) => event.id === item.id),
  );

  return (
    <fieldset id="campaign-eventIds" tabIndex={-1}>
      <legend className={LABEL_CLASS}>Outros eventos da campanha</legend>
      {others.length > 0 ? (
        <ul className="mt-1 divide-y divide-slate-200 rounded-lg border border-slate-200">
          {others.map((event) => (
            <li key={event.id} className="flex items-center gap-2 pl-3">
              <span className="min-w-0 flex-1 break-words py-2 text-sm text-slate-800">
                {event.title}
                {event.date ? (
                  <span className="block text-xs text-slate-600">
                    {formatDateAndTime(event.date, event.time)}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={`Tirar ${event.title} da campanha`}
                onClick={() => {
                  editor.updateCampaign(
                    'events',
                    form.events.filter((item) => item.id !== event.id),
                  );
                  document.getElementById('campaign-event-search')?.focus();
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <FieldError id="campaign-eventIds-error" message={error} />

      <div className="relative mt-2">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500"
        />
        <input
          id="campaign-event-search"
          type="search"
          aria-label="Buscar evento para acrescentar"
          placeholder="Buscar evento"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          // Enter aqui é da busca, não do Salvar.
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          className={`${INPUT_CLASS} pl-10`}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={withPast}
          onChange={(event) => setWithPast(event.target.checked)}
          className="h-5 w-5 shrink-0"
        />
        Incluir encerrados (campanha retroativa)
      </label>
      <p role="status" className="mt-1 text-xs text-slate-600">
        {!active
          ? ''
          : !results
            ? 'Buscando…'
            : (results.error ?? (candidates.length === 0 ? withPast ? 'Nenhum outro evento encontrado.' : 'Nenhum outro evento futuro encontrado.' : ''))}
      </p>
      {candidates.length > 0 ? (
        <ul className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
          {candidates.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  editor.updateCampaign('events', [
                    ...form.events,
                    {
                      id: item.id,
                      title: item.title,
                      date: item.datePart,
                      time: item.time,
                      own: false,
                    },
                  ]);
                  document.getElementById('campaign-event-search')?.focus();
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-800 -outline-offset-2 hover:bg-slate-50"
              >
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-700" />
                <span className="min-w-0 break-words">
                  <span className="sr-only">Acrescentar </span>
                  {item.title}
                  <span className="block text-xs text-slate-600">
                    {formatDateAndTime(item.datePart, item.time)} · {item.location}
                    {item.status.upcoming ? '' : ' · já passou'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
