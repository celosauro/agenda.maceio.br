export type CategoryOption = { value: string; label: string };
export type DanceStyleOption = { value: string; label: string; family: string };
export type DanceFormatOption = { value: string; label: string };

export interface Taxonomy {
  categories: CategoryOption[];
  danceStyles: DanceStyleOption[];
  danceFormats: DanceFormatOption[];
  placements: string[];
}

export type EventFilter =
  | 'all'
  | 'upcoming'
  | 'review'
  | 'corrected'
  | 'hidden'
  | 'outside'
  | 'duplicate'
  | 'past'
  | 'eligible'
  | 'featured'
  | 'sponsored';

export interface Sponsorship {
  campaignId: string;
  sponsor: string;
  start: string;
  end: string;
}

export type ReviewReason = 'suspicious-year' | 'poor-title' | 'generic-address';

/** Onde o evento aparece na home, calculado pelo servidor. */
export interface Visibility {
  list: 'default' | 'later' | 'none';
  /** Dia em que entra na lista padrão (próximos 7 dias). */
  listFrom: string | null;
  carousel: 'in' | 'full' | 'not-curated' | 'later' | 'weekday' | 'none';
  /** Dia em que a janela do carrossel alcança o evento. */
  carouselFrom: string | null;
}

export interface EventSummary {
  id: string;
  title: string;
  originalTitle: string;
  slug: string;
  date: string;
  datePart: string;
  time: string | null;
  location: string;
  address: string;
  category: string;
  categoryLabel: string;
  sourceUrl: string;
  sourceUsername: string;
  sourceName: string;
  thumbnail: string;
  status: {
    appears: boolean;
    hidden: boolean;
    outsideMaceio: boolean;
    deduped: boolean;
    upcoming: boolean;
    featured: boolean;
    reason: 'active' | 'hidden' | 'outside' | 'duplicate';
  };
  hasCorrections: boolean;
  /** Está em alguma campanha, mesmo sem aparecer no site com o selo. */
  inCampaign: boolean;
  sponsorship: Sponsorship | null;
  visibility: Visibility;
  /** Motivos para revisar; vazio = fora da fila. */
  review: ReviewReason[];
}

export interface Dance {
  styles: string[];
  format: string | null;
}

export interface EventOriginal {
  title: string;
  description: string;
  note: string;
  location: string;
  address: string;
  date: string;
  time: string | null;
  ticketUrl: string | null;
  category: string;
  categoryLabel: string;
  dance: Dance;
}

export interface EventCurrent {
  title: string;
  description: string;
  note: string;
  location: string;
  address: string;
  date: string;
  time: string | null;
  ticketUrl: string | null;
  categoryOverride: string | null;
  effectiveCategory: string;
  /** null = sem override (usa o que veio da coleta). */
  dance: Dance | null;
  featured: boolean;
  hidden: boolean;
}

export type CampaignStatus = 'scheduled' | 'active' | 'ended';

export interface EventDetail extends EventSummary {
  original: EventOriginal;
  current: EventCurrent;
  flags: Record<string, boolean>;
  campaigns: CampaignWithMeta[];
  /** Id atual e os absorvidos pelo dedupe: todos valem como este evento. */
  ownIds: string[];
  /** Mesmo dia e mês no ano provável, quando a data é bem anterior ao post. */
  suggestedDate: string | null;
}

/** Aviso que não bloqueia a gravação. */
export interface Notice {
  code: 'sponsored-past' | 'sponsored-not-listed' | 'suspicious-year';
  message: string;
}

export type EventsCounts = Record<EventFilter, number>;

export interface EventsListResponse {
  items: EventSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: EventsCounts;
  categories: CategoryOption[];
  /** Hoje em America/Maceio (YYYY-MM-DD). */
  today: string;
  version: string;
}

export interface EventResponse {
  event: EventDetail;
  notices: Notice[];
  /** Hoje em America/Maceio (YYYY-MM-DD). */
  today: string;
  version: string;
}

export interface DesiredEvent {
  location: string;
  address: string;
  date: string;
  time: string | null;
  ticketUrl: string | null;
  title: string;
  description: string;
  note: string;
  categoryOverride: string | null;
  dance: Dance | null;
  featured: boolean;
  hidden: boolean;
}

export interface FieldError {
  field: string;
  message: string;
}

export interface SimulateEventResponse {
  valid: boolean;
  errors: FieldError[];
  warnings: string[];
  notices: Notice[];
  changedFiles: string[];
  /** Com erro só na campanha, vem o evento sem a mudança de campanha. */
  event: EventDetail | null;
}

export interface UpdateEventResponse extends EventResponse {
  changedFiles: string[];
}

export interface Campaign {
  id: string;
  sponsor: string;
  eventIds: string[];
  start: string;
  end: string;
  placements?: string[];
  instagramMediaIds?: string[];
  slugs?: string[];
}

export interface CampaignEventRef {
  id: string;
  /** Id com que o evento abre no painel; null se saiu da coleta. */
  openId: string | null;
  exists: boolean;
  title: string | null;
  datePart: string | null;
  time: string | null;
  upcoming: boolean;
}

export interface CampaignWithMeta extends Campaign {
  status: CampaignStatus;
  events: CampaignEventRef[];
}

/** Mudança de campanha enviada junto com o evento; uma por gravação. */
export type CampaignChange =
  | { action: 'create'; campaign: Campaign }
  | { action: 'update'; id: string; campaign: Campaign }
  | { action: 'attach' | 'detach' | 'delete'; id: string };

export interface CampaignsStateResponse {
  /** `orphan`: nenhum evento da campanha está mais na coleta. */
  campaigns: Array<CampaignWithMeta & { orphan: boolean }>;
  /** Problemas já existentes no arquivo (mesma validação do `test:app`). */
  errors: string[];
  version: string;
}
