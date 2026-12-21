import { useEffect, useMemo, useState } from 'react';

import {
  ApiClientError,
  errorMessage,
  fetchEvent,
  fetchTaxonomy,
  isAbortError,
  saveEvent,
  simulateEvent,
} from '../api';
import {
  changeFromDraft,
  changedFields,
  desiredFromForm,
  formFromCurrent,
  formFromOriginal,
} from '../eventForm';
import type { CampaignDraft, CampaignForm, EventForm } from '../eventForm';
import type {
  EventDetail,
  EventResponse,
  FieldError,
  SimulateEventResponse,
  Taxonomy,
} from '../types';

/** Troca de versão causada pelo próprio painel, fora do evento aberto. */
export interface VersionBump {
  from: string;
  to: string;
}

interface SaveFailure {
  message: string;
  fields: FieldError[];
  warnings: string[];
  conflict: boolean;
}

interface SaveResult {
  /** Evento como ficou no arquivo; null se nada foi gravado. */
  event: EventDetail | null;
  fields: string[];
}

interface EditorOptions {
  versionBump: VersionBump | null;
  onSaved: () => void;
}

/** Tudo do evento aberto que não é desenho: carga, simulação, salvar e conflito. */
export function useEventEditor(id: string, { versionBump, onSaved }: EditorOptions) {
  const [loaded, setLoaded] = useState<EventResponse | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [form, setForm] = useState<EventForm | null>(null);
  const [draft, setDraft] = useState<CampaignDraft | null>(null);
  const [touchedCampaign, setTouchedCampaign] = useState<string[]>([]);
  // Depois de uma tentativa de salvar, todos os erros aparecem, não só os dos
  // campos em que a pessoa mexeu.
  const [attempted, setAttempted] = useState(false);

  const [simulated, setSimulated] = useState<{ key: string; result: SimulateEventResponse } | null>(
    null,
  );
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const [savedFiles, setSavedFiles] = useState<string[] | null>(null);

  function apply(response: EventResponse) {
    setLoaded(response);
    setForm(formFromCurrent(response.event.current));
    setDraft(null);
    setTouchedCampaign([]);
    setAttempted(false);
    setSimulated(null);
    setSimulationError(null);
    setFailure(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchEvent(id, controller.signal), fetchTaxonomy(controller.signal)])
      .then(([event, options]) => {
        if (controller.signal.aborted) return;
        setTaxonomy(options);
        setLoadError(null);
        setSavedFiles(null);
        apply(event);
      })
      .catch((caught) => {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setLoadError(errorMessage(caught));
      });
    return () => controller.abort();
  }, [id, reloadToken]);

  const detail = loaded?.event ?? null;
  // Excluir uma campanha órfã na lista muda os arquivos, mas nada deste evento.
  const version =
    loaded && versionBump?.from === loaded.version ? versionBump.to : (loaded?.version ?? '');

  const desired = useMemo(() => (form ? desiredFromForm(form) : null), [form]);
  const change = useMemo(() => changeFromDraft(draft), [draft]);
  const dirtyFields = useMemo(
    () =>
      desired && detail
        ? changedFields(desired, desiredFromForm(formFromCurrent(detail.current)))
        : [],
    [desired, detail],
  );
  const changeCount = dirtyFields.length + (change ? 1 : 0);
  const dirty = changeCount > 0;
  const payloadKey = useMemo(() => JSON.stringify([desired, change]), [desired, change]);

  useEffect(() => {
    if (!dirty || !desired) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      simulateEvent(id, desired, change, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setSimulated({ key: payloadKey, result });
          setSimulationError(null);
        })
        .catch((caught) => {
          if (isAbortError(caught) || controller.signal.aborted) return;
          setSimulationError(errorMessage(caught));
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [id, dirty, desired, change, payloadKey]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  // A simulação anterior continua valendo até a nova chegar, para nada piscar.
  const simulation = dirty ? (simulated?.result ?? null) : null;
  const simulating = dirty && simulated?.key !== payloadKey && !simulationError;

  const errors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const { field, message } of [...(failure?.fields ?? []), ...(simulation?.errors ?? [])]) {
      const ofCampaign = field.startsWith('campaign');
      if (ofCampaign && !change) continue;
      const touched = ofCampaign
        ? field === 'campaign' || touchedCampaign.includes(field.slice('campaign.'.length))
        : dirtyFields.includes(field);
      if (attempted || touched) map[field] ??= message;
    }
    return map;
  }, [failure, simulation, change, touchedCampaign, dirtyFields, attempted]);

  function clearOutcome() {
    setFailure(null);
    setSavedFiles(null);
  }

  function updateField<K extends keyof EventForm>(field: K, value: EventForm[K]) {
    setForm((previous) => (previous ? { ...previous, [field]: value } : previous));
    clearOutcome();
  }

  function startDraft(next: CampaignDraft | null) {
    setDraft(next);
    setTouchedCampaign([]);
    setAttempted(false);
    clearOutcome();
  }

  function updateCampaign<K extends keyof CampaignForm>(field: K, value: CampaignForm[K]) {
    setDraft((previous) =>
      previous && (previous.action === 'create' || previous.action === 'update')
        ? { ...previous, form: { ...previous.form, [field]: value } }
        : previous,
    );
    const name = field === 'events' ? 'eventIds' : field;
    setTouchedCampaign((previous) => (previous.includes(name) ? previous : [...previous, name]));
    clearOutcome();
  }

  function discard() {
    if (loaded) apply(loaded);
    setSavedFiles(null);
  }

  function restoreOriginal() {
    if (detail) setForm(formFromOriginal(detail.original));
    clearOutcome();
  }

  function reload() {
    setLoadError(null);
    setReloadToken((value) => value + 1);
  }

  /** Grava evento e campanha juntos. Devolve o evento gravado ou os campos recusados. */
  async function save(): Promise<SaveResult> {
    if (!desired || !dirty || saving) return { event: null, fields: [] };
    setSaving(true);
    clearOutcome();
    try {
      const result = await saveEvent(id, version, desired, change);
      apply(result);
      setSavedFiles(result.changedFiles);
      onSaved();
      return { event: result.event, fields: [] };
    } catch (caught) {
      const api = caught instanceof ApiClientError ? caught : null;
      setAttempted(true);
      setFailure({
        message: errorMessage(caught),
        fields: api?.fields ?? [],
        warnings: api?.warnings ?? [],
        conflict: api?.status === 409,
      });
      return { event: null, fields: (api?.fields ?? []).map((item) => item.field) };
    } finally {
      setSaving(false);
    }
  }

  const ready: EditorData | null =
    loaded && detail && taxonomy && form ? { detail, taxonomy, form, today: loaded.today } : null;

  return {
    ready,
    loadError,
    reload,
    /** Evento como ficaria com as mudanças pendentes, ou como está. */
    preview: simulation?.event ?? detail,
    notices: simulation?.event ? simulation.notices : (loaded?.notices ?? []),
    draft,
    change,
    dirtyFields,
    changeCount,
    dirty,
    errors,
    simulation,
    simulating,
    simulationError: dirty ? simulationError : null,
    saving,
    failure,
    savedFiles,
    updateField,
    startDraft,
    updateCampaign,
    discard,
    restoreOriginal,
    save,
  };
}

export interface EditorData {
  detail: EventDetail;
  taxonomy: Taxonomy;
  form: EventForm;
  today: string;
}

export type EventEditorState = ReturnType<typeof useEventEditor>;

/** O que cada aba recebe: o estado do editor já carregado. */
export type TabProps = { editor: EventEditorState } & EditorData;
