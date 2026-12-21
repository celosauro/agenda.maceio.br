import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Save,
} from 'lucide-react';

import {
  ApiClientError,
  errorMessage,
  fetchEvent,
  fetchTaxonomy,
  isAbortError,
  saveEvent,
  simulateEvent,
} from '../api';
import { CampaignStatusBadge, EventStatusBadges } from '../components/Badge';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type {
  Dance,
  DesiredEvent,
  EventDetail,
  EventOriginal,
  SimulateEventResponse,
  Taxonomy,
} from '../types';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  controlClass,
  describedBy,
  formatDateAndTime,
  formatDatePt,
  formatPeriod,
} from '../utils';

const EMPTY_TAXONOMY: Taxonomy = { categories: [], danceStyles: [], danceFormats: [] };

function sameDance(a: Dance, b: Dance): boolean {
  return (
    JSON.stringify([...a.styles].sort()) === JSON.stringify([...b.styles].sort()) &&
    (a.format ?? null) === (b.format ?? null)
  );
}

interface FormState {
  location: string;
  address: string;
  date: string;
  time: string;
  ticketUrl: string;
  title: string;
  description: string;
  note: string;
  categoryOverride: string;
  /** null = usa o estilo/formato da coleta. */
  dance: Dance | null;
  featured: boolean;
  hidden: boolean;
}

const EMPTY_FORM: FormState = {
  location: '',
  address: '',
  date: '',
  time: '',
  ticketUrl: '',
  title: '',
  description: '',
  note: '',
  categoryOverride: '',
  dance: null,
  featured: false,
  hidden: false,
};

function formFromCurrent(current: EventDetail['current']): FormState {
  return {
    location: current.location,
    address: current.address,
    date: current.date,
    time: current.time ?? '',
    ticketUrl: current.ticketUrl ?? '',
    title: current.title,
    description: current.description,
    note: current.note,
    categoryOverride: current.categoryOverride ?? '',
    dance: current.dance,
    featured: current.featured,
    hidden: current.hidden,
  };
}

function formFromOriginal(original: EventOriginal): FormState {
  return {
    location: original.location,
    address: original.address,
    date: original.date,
    time: original.time ?? '',
    ticketUrl: original.ticketUrl ?? '',
    title: original.title,
    description: original.description,
    note: original.note,
    categoryOverride: '',
    dance: null,
    featured: false,
    hidden: false,
  };
}

function desiredFromForm(form: FormState): DesiredEvent {
  const time = form.time.trim();
  const ticketUrl = form.ticketUrl.trim();
  const categoryOverride = form.categoryOverride.trim();
  return {
    location: form.location,
    address: form.address,
    date: form.date,
    time: time === '' ? null : time,
    ticketUrl: ticketUrl === '' ? null : ticketUrl,
    title: form.title,
    description: form.description,
    note: form.note,
    categoryOverride: categoryOverride === '' ? null : categoryOverride,
    dance: form.dance,
    featured: form.featured,
    hidden: form.hidden,
  };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm font-medium text-red-700">
      {message}
    </p>
  );
}

function ChangedBadge({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">
      Alterado
    </span>
  );
}

function ResetButton({
  onClick,
  disabled,
  fieldLabel,
}: {
  onClick: () => void;
  disabled: boolean;
  fieldLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <RotateCcw aria-hidden="true" className="h-4 w-4" />
      Usar original<span className="sr-only"> para {fieldLabel}</span>
    </button>
  );
}

export default function EventEditorPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(EMPTY_TAXONOMY);
  const [version, setVersion] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState<FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [simulation, setSimulation] = useState<SimulateEventResponse | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<{ files: string[] } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [serverFields, setServerFields] = useState<Record<string, string>>({});
  const [serverWarnings, setServerWarnings] = useState<string[]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const desired = useMemo(() => desiredFromForm(form), [form]);
  const initialDesired = useMemo(() => desiredFromForm(initialForm), [initialForm]);
  const dirty = detail !== null && JSON.stringify(desired) !== JSON.stringify(initialDesired);

  const blocker = useBlocker(dirty);

  useEffect(() => {
    if (!id) {
      setLoadError('Evento não informado.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setDetail(null);
    Promise.all([fetchEvent(id, controller.signal), fetchTaxonomy(controller.signal)])
      .then(([eventResponse, taxonomy]) => {
        if (controller.signal.aborted) return;
        setDetail(eventResponse.event);
        setVersion(eventResponse.version);
        setTaxonomy(taxonomy);
        const next = formFromCurrent(eventResponse.event.current);
        setForm(next);
        setInitialForm(next);
        setSimulation(null);
        setSimulating(false);
        setSimError(null);
        setSaving(false);
        setSaveError(null);
        setSaveSuccess(null);
        setConflict(false);
        setServerFields({});
        setServerWarnings([]);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setLoadError(errorMessage(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, reloadToken]);

  useEffect(() => {
    if (!detail || !dirty) {
      setSimulation(null);
      setSimError(null);
      setSimulating(false);
      return;
    }
    const controller = new AbortController();
    setSimulating(true);
    setSimError(null);
    setSimulation(null);
    const timer = window.setTimeout(() => {
      simulateEvent(detail.id, desired, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setSimulation(result);
        })
        .catch((caught) => {
          if (isAbortError(caught) || controller.signal.aborted) return;
          setSimError(errorMessage(caught));
        })
        .finally(() => {
          if (!controller.signal.aborted) setSimulating(false);
        });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [detail, desired, dirty]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const simulationErrors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of simulation?.errors ?? []) map[item.field] = item.message;
    return map;
  }, [simulation]);

  function fieldError(field: string): string | undefined {
    return serverFields[field] ?? simulationErrors[field];
  }

  function updateField<K extends keyof FormState>(field: K, value: FormState[K]) {
    setForm((previous) => ({ ...previous, [field]: value }));
    const errorKey = field === 'categoryOverride' ? 'category' : String(field);
    setServerFields((previous) => {
      if (!(errorKey in previous)) return previous;
      const next = { ...previous };
      delete next[errorKey];
      return next;
    });
    setServerWarnings([]);
    setSaveError(null);
    setSaveSuccess(null);
    setConflict(false);
  }

  const canSave = Boolean(
    detail &&
      dirty &&
      !saving &&
      !simulating &&
      !simError &&
      simulation &&
      simulation.valid &&
      simulation.errors.length === 0 &&
      simulation.changedFiles.length > 0,
  );

  let saveHint = '';
  if (detail && dirty && !canSave) {
    if (simulating) saveHint = 'Aguardando a simulação das alterações…';
    else if (simError) saveHint = 'Não foi possível simular as alterações.';
    else if (simulation?.errors.length) saveHint = 'Corrija os campos inválidos antes de salvar.';
    else if (simulation?.warnings.length) saveHint = 'Resolva os avisos de patrocínio antes de salvar.';
    else if (simulation && simulation.changedFiles.length === 0)
      saveHint = 'Os valores equivalem ao estado atual; nenhum arquivo será alterado.';
    else if (!simulation) saveHint = 'Verificando as alterações…';
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !canSave) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);
    setConflict(false);
    setServerFields({});
    setServerWarnings([]);
    try {
      const result = await saveEvent(detail.id, version, desired);
      setDetail(result.event);
      setVersion(result.version);
      const next = formFromCurrent(result.event.current);
      setForm(next);
      setInitialForm(next);
      setSimulation(null);
      setSaveSuccess({ files: result.changedFiles });
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        setSaveError(caught.message);
        setConflict(caught.status === 409);
        setServerWarnings(caught.warnings);
        if (caught.fields.length > 0) {
          const map: Record<string, string> = {};
          for (const item of caught.fields) map[item.field] = item.message;
          setServerFields(map);
        }
      } else {
        setSaveError('Erro inesperado ao salvar as alterações.');
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <p role="status" className="text-sm text-slate-600">
          Carregando evento…
        </p>
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{loadError ?? 'Evento não encontrado.'}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setReloadToken((value) => value + 1)}
              className={SECONDARY_BUTTON}
            >
              Tentar novamente
            </button>
            <Link to="/" className={SECONDARY_BUTTON}>
              Voltar para eventos
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const original = detail.original;
  const locationChanged = form.location.trim() !== original.location.trim();
  const addressChanged = form.address.trim() !== original.address.trim();
  const dateChanged = form.date.trim() !== original.date;
  const timeChanged = (form.time.trim() || null) !== (original.time ?? null);
  const ticketChanged = (form.ticketUrl.trim() || null) !== (original.ticketUrl ?? null);
  const titleChanged = form.title.trim() !== original.title.trim();
  const descriptionChanged = form.description.trim() !== original.description.trim();
  const noteChanged = form.note.trim() !== original.note.trim();
  const categoryChanged =
    form.categoryOverride !== '' && form.categoryOverride !== original.category;
  const effectiveCategory = form.categoryOverride || original.category;
  const danceValue: Dance = form.dance ?? original.dance;
  const danceChanged = form.dance !== null && !sameDance(form.dance, original.dance);
  const danceError = fieldError('dance');
  const featuredError = fieldError('featured');
  const runningCampaigns = detail.campaigns.filter((campaign) => campaign.status !== 'ended');

  function updateDance(next: Dance) {
    updateField('dance', sameDance(next, original.dance) ? null : next);
  }

  function toggleStyle(style: string, checked: boolean) {
    const styles = checked
      ? [...danceValue.styles, style]
      : danceValue.styles.filter((value) => value !== style);
    updateDance({ ...danceValue, styles });
  }
  const originalForm = formFromOriginal(original);
  const atOriginal =
    JSON.stringify(desiredFromForm(form)) === JSON.stringify(desiredFromForm(originalForm));

  const locationError = fieldError('location');
  const addressError = fieldError('address');
  const dateError = fieldError('date');
  const timeError = fieldError('time');
  const ticketError = fieldError('ticketUrl');
  const titleError = fieldError('title');
  const descriptionError = fieldError('description');
  const noteError = fieldError('note');
  const categoryError = fieldError('category');
  const hiddenError = fieldError('hidden');

  const warningsToShow = serverWarnings.length > 0 ? serverWarnings : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Voltar para eventos
      </Link>

      <header className="mt-2">
        <p className="text-sm font-medium text-slate-600">Corrigir evento</p>
        <h1 className="mt-0.5 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {detail.title || '(sem título)'}
        </h1>
        <div className="mt-2">
          <EventStatusBadges event={detail} />
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-700 sm:grid-cols-2">
          <div>
            <dt className="inline font-semibold">id: </dt>
            <dd className="inline break-all">
              <code>{detail.id}</code>
            </dd>
          </div>
          {detail.sourceUrl ? (
            <div>
              <dt className="inline font-semibold">Post original: </dt>
              <dd className="inline">
                <a
                  href={detail.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 break-all font-medium text-rose-700 underline"
                >
                  {detail.sourceUsername ? `@${detail.sourceUsername}` : 'Ver post'}
                  <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              </dd>
            </div>
          ) : null}
        </dl>

        {detail.slug ? (
          <p className="mt-1 break-all text-sm text-slate-700">
            <span className="font-semibold">Página: </span>
            <code>/evento/{detail.slug}/</code>
          </p>
        ) : null}

        {detail.campaigns.length > 0 ? (
          <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-950">
            <p className="font-semibold">Campanhas patrocinadas com este evento</p>
            <ul className="mt-1 space-y-1">
              {detail.campaigns.map((campaign) => (
                <li key={campaign.id} className="flex flex-wrap items-center gap-2">
                  <code>{campaign.id}</code> · {campaign.sponsor} ·{' '}
                  {formatPeriod(campaign.start, campaign.end)}
                  <CampaignStatusBadge status={campaign.status} />
                </li>
              ))}
            </ul>
            <Link
              to="/campanhas"
              className="mt-2 inline-flex min-h-11 items-center font-semibold text-violet-900 underline"
            >
              Ir para Campanhas
            </Link>
          </div>
        ) : null}
      </header>

      <form onSubmit={handleSave} noValidate className="mt-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <section
              aria-labelledby="section-basics"
              className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <h2 id="section-basics" className="text-lg font-semibold text-slate-900">
                Dados do evento
              </h2>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="location" className={LABEL_CLASS}>
                    Local
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={locationChanged} />
                    <ResetButton
                      fieldLabel="local"
                      disabled={!locationChanged}
                      onClick={() => updateField('location', original.location)}
                    />
                  </div>
                </div>
                <input
                  id="location"
                  type="text"
                  value={form.location}
                  onChange={(event) => updateField('location', event.target.value)}
                  aria-invalid={Boolean(locationError) || undefined}
                  aria-describedby={describedBy(
                    'location-hint',
                    locationError && 'location-error',
                  )}
                  className={`${controlClass(Boolean(locationError))} mt-1`}
                />
                <p id="location-hint" className="mt-1 break-words text-xs text-slate-600">
                  Original: {original.location || '(vazio)'}
                </p>
                <FieldError id="location-error" message={locationError} />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="address" className={LABEL_CLASS}>
                    Endereço
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={addressChanged} />
                    <ResetButton
                      fieldLabel="endereço"
                      disabled={!addressChanged}
                      onClick={() => updateField('address', original.address)}
                    />
                  </div>
                </div>
                <input
                  id="address"
                  type="text"
                  value={form.address}
                  onChange={(event) => updateField('address', event.target.value)}
                  aria-invalid={Boolean(addressError) || undefined}
                  aria-describedby={describedBy('address-hint', addressError && 'address-error')}
                  className={`${controlClass(Boolean(addressError))} mt-1`}
                />
                <p id="address-hint" className="mt-1 break-words text-xs text-slate-600">
                  Original: {original.address || '(vazio)'}
                </p>
                <FieldError id="address-error" message={addressError} />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="date" className={LABEL_CLASS}>
                      Data
                    </label>
                    <div className="flex items-center gap-1">
                      <ChangedBadge show={dateChanged} />
                      <ResetButton
                        fieldLabel="data"
                        disabled={!dateChanged}
                        onClick={() => updateField('date', original.date)}
                      />
                    </div>
                  </div>
                  <input
                    id="date"
                    type="date"
                    value={form.date}
                    onChange={(event) => updateField('date', event.target.value)}
                    aria-invalid={Boolean(dateError) || undefined}
                    aria-describedby={describedBy('date-hint', dateError && 'date-error')}
                    className={`${controlClass(Boolean(dateError))} mt-1`}
                  />
                  <p id="date-hint" className="mt-1 text-xs text-slate-600">
                    Original: {formatDatePt(original.date)}
                  </p>
                  <FieldError id="date-error" message={dateError} />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="time" className={LABEL_CLASS}>
                      Horário
                    </label>
                    <div className="flex items-center gap-1">
                      <ChangedBadge show={timeChanged} />
                      <ResetButton
                        fieldLabel="horário"
                        disabled={!timeChanged}
                        onClick={() => updateField('time', original.time ?? '')}
                      />
                    </div>
                  </div>
                  <input
                    id="time"
                    type="time"
                    value={form.time}
                    onChange={(event) => updateField('time', event.target.value)}
                    aria-invalid={Boolean(timeError) || undefined}
                    aria-describedby={describedBy('time-hint', timeError && 'time-error')}
                    className={`${controlClass(Boolean(timeError))} mt-1`}
                  />
                  <p id="time-hint" className="mt-1 text-xs text-slate-600">
                    Original: {original.time ?? 'sem horário'}. Deixe vazio para “sem horário”.
                  </p>
                  <FieldError id="time-error" message={timeError} />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ticketUrl" className={LABEL_CLASS}>
                    Link do ingresso
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={ticketChanged} />
                    <ResetButton
                      fieldLabel="link do ingresso"
                      disabled={!ticketChanged}
                      onClick={() => updateField('ticketUrl', original.ticketUrl ?? '')}
                    />
                  </div>
                </div>
                <input
                  id="ticketUrl"
                  type="url"
                  inputMode="url"
                  placeholder="https://..."
                  value={form.ticketUrl}
                  onChange={(event) => updateField('ticketUrl', event.target.value)}
                  aria-invalid={Boolean(ticketError) || undefined}
                  aria-describedby={describedBy('ticketUrl-hint', ticketError && 'ticketUrl-error')}
                  className={`${controlClass(Boolean(ticketError))} mt-1`}
                />
                <p id="ticketUrl-hint" className="mt-1 break-all text-xs text-slate-600">
                  Original: {original.ticketUrl ?? 'sem link'}. Use http:// ou https://; deixe
                  vazio para remover o link.
                </p>
                <FieldError id="ticketUrl-error" message={ticketError} />
              </div>
            </section>

            <section
              aria-labelledby="section-editorial"
              className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <h2 id="section-editorial" className="text-lg font-semibold text-slate-900">
                Curadoria editorial
              </h2>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="title" className={LABEL_CLASS}>
                    Título editorial
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={titleChanged} />
                    <ResetButton
                      fieldLabel="título"
                      disabled={!titleChanged}
                      onClick={() => updateField('title', original.title)}
                    />
                  </div>
                </div>
                <input
                  id="title"
                  type="text"
                  value={form.title}
                  onChange={(event) => updateField('title', event.target.value)}
                  aria-invalid={Boolean(titleError) || undefined}
                  aria-describedby={describedBy('title-hint', titleError && 'title-error')}
                  className={`${controlClass(Boolean(titleError))} mt-1`}
                />
                <p id="title-hint" className="mt-1 break-words text-xs text-slate-600">
                  Original: {original.title || '(vazio)'}. Gravado em{' '}
                  <code>editorial-titles.json</code> só quando diferente do original.
                </p>
                <FieldError id="title-error" message={titleError} />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="description" className={LABEL_CLASS}>
                    Descrição editorial
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={descriptionChanged} />
                    <ResetButton
                      fieldLabel="descrição"
                      disabled={!descriptionChanged}
                      onClick={() => updateField('description', original.description)}
                    />
                  </div>
                </div>
                <textarea
                  id="description"
                  rows={6}
                  value={form.description}
                  onChange={(event) => updateField('description', event.target.value)}
                  aria-invalid={Boolean(descriptionError) || undefined}
                  aria-describedby={describedBy(
                    'description-hint',
                    descriptionError && 'description-error',
                  )}
                  className={`${controlClass(Boolean(descriptionError))} mt-1`}
                />
                <p id="description-hint" className="mt-1 text-xs text-slate-600">
                  Substitui a legenda da fonte no site. Gravada em{' '}
                  <code>editorial-descriptions.json</code>.
                </p>
                <details className="mt-1">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-rose-700">
                    Ver descrição original
                  </summary>
                  <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                    {original.description || '(descrição original vazia)'}
                  </p>
                </details>
                <FieldError id="description-error" message={descriptionError} />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="note" className={LABEL_CLASS}>
                    Nota editorial interna
                  </label>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={noteChanged} />
                    <ResetButton
                      fieldLabel="nota"
                      disabled={!noteChanged}
                      onClick={() => updateField('note', original.note)}
                    />
                  </div>
                </div>
                <textarea
                  id="note"
                  rows={3}
                  value={form.note}
                  onChange={(event) => updateField('note', event.target.value)}
                  aria-invalid={Boolean(noteError) || undefined}
                  aria-describedby={describedBy('note-hint', noteError && 'note-error')}
                  className={`${controlClass(Boolean(noteError))} mt-1`}
                />
                <p id="note-hint" className="mt-1 break-words text-xs text-slate-600">
                  Não aparece no site; fica em <code>editorial-notes.json</code>.
                  {original.note ? ` Nota original: ${original.note}` : ' Sem nota original.'}
                </p>
                <FieldError id="note-error" message={noteError} />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="categoryOverride" className={LABEL_CLASS}>
                    Categoria
                  </label>
                  <ChangedBadge show={categoryChanged} />
                </div>
                <select
                  id="categoryOverride"
                  value={form.categoryOverride}
                  onChange={(event) => updateField('categoryOverride', event.target.value)}
                  aria-invalid={Boolean(categoryError) || undefined}
                  aria-describedby={describedBy(
                    'category-hint',
                    categoryError && 'category-error',
                  )}
                  className={`${controlClass(Boolean(categoryError))} mt-1`}
                >
                  <option value="">Usar categoria original ({original.categoryLabel})</option>
                  {taxonomy.categories.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p id="category-hint" className="mt-1 text-xs text-slate-600">
                  Categoria efetiva: {simulation?.event?.categoryLabel ?? detail.categoryLabel}.
                  Gravada em <code>category-overrides.json</code> só quando diferente da
                  original.
                </p>
                <FieldError id="category-error" message={categoryError} />
              </div>
            </section>

            {effectiveCategory === 'DANCA' ? (
              <section
                aria-labelledby="section-dance"
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="section-dance" className="text-lg font-semibold text-slate-900">
                    Estilo de dança
                  </h2>
                  <div className="flex items-center gap-1">
                    <ChangedBadge show={danceChanged} />
                    <ResetButton
                      fieldLabel="estilo de dança"
                      disabled={form.dance === null}
                      onClick={() => updateField('dance', null)}
                    />
                  </div>
                </div>
                <fieldset aria-describedby={describedBy('dance-hint', danceError && 'dance-error')}>
                  <legend className={LABEL_CLASS}>Estilos</legend>
                  <div className="mt-1 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
                    {taxonomy.danceStyles.map((style) => (
                      <label
                        key={style.value}
                        className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={danceValue.styles.includes(style.value)}
                          onChange={(event) => toggleStyle(style.value, event.target.checked)}
                          className="h-5 w-5 shrink-0 rounded border-slate-400"
                        />
                        <span>
                          {style.label}
                          <span className="sr-only"> ({style.family})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <label htmlFor="danceFormat" className={LABEL_CLASS}>
                    Formato
                  </label>
                  <select
                    id="danceFormat"
                    value={danceValue.format ?? ''}
                    onChange={(event) =>
                      updateDance({ ...danceValue, format: event.target.value || null })
                    }
                    className={`${controlClass(Boolean(danceError))} mt-1`}
                  >
                    <option value="">Sem formato definido</option>
                    {taxonomy.danceFormats.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <p id="dance-hint" className="text-xs text-slate-600">
                  Original da coleta:{' '}
                  {original.dance.styles.length > 0 ? original.dance.styles.join(', ') : 'sem estilo'}
                  {' · '}
                  {original.dance.format ?? 'sem formato'}. Gravado em{' '}
                  <code>dance-style-overrides.json</code> só quando diferente do original.
                </p>
                <FieldError id="dance-error" message={danceError} />
              </section>
            ) : null}

            <section
              aria-labelledby="section-visibility"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <h2 id="section-visibility" className="text-lg font-semibold text-slate-900">
                Visibilidade e destaque
              </h2>
              <div className="mt-2">
                <label
                  htmlFor="featured"
                  className="flex min-h-11 cursor-pointer items-start gap-3 py-2"
                >
                  <input
                    id="featured"
                    type="checkbox"
                    checked={form.featured}
                    onChange={(event) => updateField('featured', event.target.checked)}
                    aria-invalid={Boolean(featuredError) || undefined}
                    aria-describedby={describedBy(
                      'featured-hint',
                      featuredError && 'featured-error',
                    )}
                    className="mt-1 h-5 w-5 shrink-0 rounded border-slate-400"
                  />
                  <span>
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                      Destaque manual
                      <ChangedBadge show={form.featured !== initialForm.featured} />
                    </span>
                    <span id="featured-hint" className="mt-0.5 block text-xs text-slate-600">
                      Coloca o evento no carrossel de destaques. Gravado em{' '}
                      <code>featured-event-ids.json</code>.
                      {detail.sponsorship
                        ? ` Este evento já é destaque pela campanha “${detail.sponsorship.campaignId}”.`
                        : ''}
                    </span>
                  </span>
                </label>
                <FieldError id="featured-error" message={featuredError} />
              </div>
              <div className="mt-2">
                <label
                  htmlFor="hidden"
                  className="flex min-h-11 cursor-pointer items-start gap-3 py-2"
                >
                  <input
                    id="hidden"
                    type="checkbox"
                    checked={form.hidden}
                    onChange={(event) => updateField('hidden', event.target.checked)}
                    aria-invalid={Boolean(hiddenError) || undefined}
                    aria-describedby={describedBy('hidden-hint', hiddenError && 'hidden-error')}
                    className="mt-1 h-5 w-5 shrink-0 rounded border-slate-400"
                  />
                  <span>
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                      Ocultar evento da agenda pública
                      <ChangedBadge show={form.hidden} />
                    </span>
                    <span id="hidden-hint" className="mt-0.5 block text-xs text-slate-600">
                      Remove o evento da listagem e das páginas estáticas.
                      {runningCampaigns.length > 0
                        ? ' Bloqueado enquanto o evento estiver em campanha agendada ou ativa.'
                        : ''}{' '}
                      Desmarque e salve para reexibir. Gravado em <code>hidden-event-ids.json</code>.
                    </span>
                  </span>
                </label>
                <FieldError id="hidden-error" message={hiddenError} />
              </div>
            </section>
          </div>

          <aside aria-labelledby="preview-title" className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 id="preview-title" className="text-base font-semibold text-slate-900">
                Prévia da gravação
              </h2>
              {!dirty ? (
                <p className="mt-2 text-sm text-slate-600">
                  Altere um campo para simular a gravação e ver os arquivos afetados. Nada é
                  gravado até clicar em “Salvar alterações”.
                </p>
              ) : null}
              {dirty && simulating ? (
                <p role="status" className="mt-2 text-sm text-slate-600">
                  Simulando alterações…
                </p>
              ) : null}
              {dirty && simError ? (
                <p role="alert" className="mt-2 text-sm font-medium text-red-800">
                  {simError}
                </p>
              ) : null}
              {dirty && simulation ? (
                <div className="mt-3 space-y-4 text-sm">
                  {simulation.errors.length > 0 ? (
                    <p
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900"
                    >
                      Há campos inválidos. Corrija os erros indicados no formulário.
                    </p>
                  ) : null}
                  {simulation.warnings.length > 0 ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950"
                    >
                      <p className="font-semibold">
                        Avisos de patrocínio (bloqueiam a gravação)
                      </p>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {simulation.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div>
                    <h3 className="font-semibold text-slate-800">
                      Arquivos que serão alterados
                    </h3>
                    {simulation.changedFiles.length > 0 ? (
                      <ul className="mt-1 space-y-1">
                        {simulation.changedFiles.map((file) => (
                          <li key={file} className="break-all">
                            <code>{file}</code>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-slate-600">
                        Nenhum arquivo será alterado: os valores equivalem ao estado atual.
                      </p>
                    )}
                  </div>
                  {simulation.event ? (
                    <div>
                      <h3 className="font-semibold text-slate-800">Como o evento fica</h3>
                      <p className="mt-1 break-words font-medium text-slate-900">
                        {simulation.event.title || '(sem título)'}
                      </p>
                      <p className="text-slate-700">
                        {formatDateAndTime(
                          simulation.event.datePart,
                          simulation.event.time,
                        )}{' '}
                        · {simulation.event.categoryLabel}
                      </p>
                      <p className="break-words text-slate-600">
                        {simulation.event.location}
                        {simulation.event.address ? ` — ${simulation.event.address}` : ''}
                      </p>
                      <div className="mt-2">
                        <EventStatusBadges event={simulation.event} />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          </aside>
        </div>

        <div className="sticky bottom-0 z-10 mt-6 space-y-3 border-t border-slate-200 bg-white px-1 py-4 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] sm:rounded-xl sm:border sm:px-4">
          {warningsToShow.length > 0 ? (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
            >
              <p className="font-semibold">A gravação foi bloqueada por avisos de patrocínio:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {warningsToShow.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {saveError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
            >
              <p className="flex items-start gap-2">
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{saveError}</span>
              </p>
              {conflict ? (
                <button
                  type="button"
                  onClick={() => setReloadToken((value) => value + 1)}
                  className={`${SECONDARY_BUTTON} mt-3`}
                >
                  Recarregar evento
                </button>
              ) : null}
            </div>
          ) : null}

          {saveSuccess ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              <p className="flex items-start gap-2">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Alterações gravadas em{' '}
                  {saveSuccess.files.map((file, index) => (
                    <span key={file}>
                      {index > 0 ? ', ' : ''}
                      <code>{file}</code>
                    </span>
                  ))}
                  . Revise com <code>git diff</code> e rode <code>npm run validate</code>.
                </span>
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {saveHint ? (
                <p role="status" className="text-sm text-amber-900">
                  {saveHint}
                </p>
              ) : dirty ? (
                <p className="text-sm text-slate-600">
                  {canSave ? 'Tudo certo para gravar.' : ''}
                </p>
              ) : (
                <p className="text-sm text-slate-600">Nenhuma alteração pendente.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRestoreOpen(true)}
                disabled={atOriginal || saving}
                className={SECONDARY_BUTTON}
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                Restaurar tudo
              </button>
              <button type="submit" disabled={!canSave} className={PRIMARY_BUTTON}>
                <Save aria-hidden="true" className="h-4 w-4" />
                {saving ? 'Gravando…' : 'Salvar alterações'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {blocker.state === 'blocked' ? (
        <ConfirmDialog
          title="Descartar alterações?"
          description="Há alterações não gravadas neste evento. Se sair agora, elas serão perdidas."
          confirmLabel="Descartar e sair"
          busyLabel="Saindo…"
          onConfirm={async () => {
            blocker.proceed();
          }}
          onClose={() => blocker.reset()}
        />
      ) : null}

      {restoreOpen ? (
        <ConfirmDialog
          title="Restaurar valores originais?"
          description="O formulário será preenchido com os dados originais do evento, removendo também categoria, estilo de dança, destaque manual e ocultação. As correções só serão removidas dos arquivos ao clicar em “Salvar alterações”."
          confirmLabel="Restaurar campos"
          onConfirm={async () => {
            setForm(formFromOriginal(original));
            setServerFields({});
            setServerWarnings([]);
            setSaveError(null);
            setSaveSuccess(null);
            setConflict(false);
            setRestoreOpen(false);
          }}
          onClose={() => setRestoreOpen(false)}
        />
      ) : null}
    </div>
  );
}
