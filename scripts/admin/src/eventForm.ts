import type {
  Campaign,
  CampaignChange,
  CampaignWithMeta,
  Dance,
  DesiredEvent,
  EventCurrent,
  EventDetail,
  EventOriginal,
} from './types';
import { suggestCampaignId } from './utils';

export interface EventForm {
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

export function formFromCurrent(current: EventCurrent): EventForm {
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

export function formFromOriginal(original: EventOriginal): EventForm {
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

export function desiredFromForm(form: EventForm): DesiredEvent {
  return {
    ...form,
    time: form.time.trim() || null,
    ticketUrl: form.ticketUrl.trim() || null,
    categoryOverride: form.categoryOverride || null,
  };
}

export function sameDance(a: Dance, b: Dance): boolean {
  return (
    JSON.stringify([...a.styles].sort()) === JSON.stringify([...b.styles].sort()) &&
    (a.format ?? null) === (b.format ?? null)
  );
}

/** Campos do evento que diferem, com o nome usado nas mensagens do servidor. */
export function changedFields(a: DesiredEvent, b: DesiredEvent): string[] {
  return (Object.keys(a) as Array<keyof DesiredEvent>)
    .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    .map((key) => (key === 'categoryOverride' ? 'category' : key));
}

export interface CampaignFormEvent {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  /** É o evento aberto: só sai por “Retirar”. */
  own: boolean;
}

export interface CampaignForm {
  /** null = segue a sugestão (patrocinador + mês de início). */
  id: string | null;
  sponsor: string;
  start: string;
  end: string;
  placements: string[];
  /** Na ordem do arquivo, incluindo o evento aberto. */
  events: CampaignFormEvent[];
  instagramMediaIds: string;
  slugs: string;
}

/** Mudança de campanha em edição. Vai uma por gravação. */
export type CampaignDraft =
  | { action: 'create'; form: CampaignForm; initial: CampaignForm }
  | { action: 'update'; id: string; form: CampaignForm; initial: CampaignForm }
  | { action: 'attach' | 'detach' | 'delete'; id: string };

export function newCampaignDraft(event: EventDetail, today: string): CampaignDraft {
  const form: CampaignForm = {
    id: null,
    sponsor: '',
    start: today,
    end: event.datePart >= today ? event.datePart : '',
    placements: ['destaque'],
    events: [
      { id: event.id, title: event.title, date: event.datePart, time: event.time, own: true },
    ],
    instagramMediaIds: '',
    slugs: '',
  };
  return { action: 'create', form, initial: form };
}

export function editCampaignDraft(campaign: CampaignWithMeta, event: EventDetail): CampaignDraft {
  const form: CampaignForm = {
    id: campaign.id,
    sponsor: campaign.sponsor,
    start: campaign.start,
    end: campaign.end,
    placements: campaign.placements ?? [],
    events: campaign.events.map((item) => ({
      id: item.id,
      title: item.title ?? `${item.id} (saiu da coleta)`,
      date: item.datePart,
      time: item.time,
      own: event.ownIds.includes(item.id),
    })),
    instagramMediaIds: (campaign.instagramMediaIds ?? []).join('\n'),
    slugs: (campaign.slugs ?? []).join('\n'),
  };
  return { action: 'update', id: campaign.id, form, initial: form };
}

function splitList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function campaignFormId(form: CampaignForm): string {
  return form.id ?? suggestCampaignId(form.sponsor, form.start);
}

function campaignFromForm(form: CampaignForm): Campaign {
  return {
    id: campaignFormId(form).trim(),
    sponsor: form.sponsor,
    eventIds: form.events.map((item) => item.id),
    start: form.start,
    end: form.end,
    placements: form.placements,
    instagramMediaIds: splitList(form.instagramMediaIds),
    slugs: splitList(form.slugs),
  };
}

/** Mudança a enviar; null se o rascunho ainda não muda nada. */
export function changeFromDraft(draft: CampaignDraft | null): CampaignChange | null {
  if (!draft) return null;
  if (draft.action === 'create' || draft.action === 'update') {
    if (JSON.stringify(draft.form) === JSON.stringify(draft.initial)) return null;
    return draft.action === 'create'
      ? { action: 'create', campaign: campaignFromForm(draft.form) }
      : { action: 'update', id: draft.id, campaign: campaignFromForm(draft.form) };
  }
  return draft.id ? { action: draft.action, id: draft.id } : null;
}
