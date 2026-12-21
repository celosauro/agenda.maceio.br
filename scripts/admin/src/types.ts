export type CategoryOption = { value: string; label: string };
export type DanceStyleOption = { value: string; label: string; family: string };
export type DanceFormatOption = { value: string; label: string };

export interface Taxonomy {
  categories: CategoryOption[];
  danceStyles: DanceStyleOption[];
  danceFormats: DanceFormatOption[];
}

export type EventFilter =
  | 'all'
  | 'upcoming'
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
  sponsorship: Sponsorship | null;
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

export interface EventCampaign {
  id: string;
  sponsor: string;
  start: string;
  end: string;
  status: CampaignStatus;
}

export interface EventDetail extends EventSummary {
  original: EventOriginal;
  current: EventCurrent;
  flags: Record<string, boolean>;
  campaigns: EventCampaign[];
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
  version: string;
}

export interface EventResponse {
  event: EventDetail;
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
  changedFiles: string[];
  event: EventDetail | null;
}

export interface UpdateEventResponse {
  event: EventDetail;
  changedFiles: string[];
  warnings: string[];
  version: string;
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
  exists: boolean;
  title: string | null;
  datePart: string | null;
  time: string | null;
  slug: string;
  appears: boolean;
}

export interface CampaignWithMeta extends Campaign {
  status: CampaignStatus;
  events: CampaignEventRef[];
}

export interface CampaignsStateResponse {
  campaigns: CampaignWithMeta[];
  placements: string[];
  today: string;
  /** Problemas já existentes no arquivo (mesma validação do `test:app`). */
  errors: string[];
  version: string;
}

export interface CampaignMutationResponse extends CampaignsStateResponse {
  changedFiles: string[];
  createdId?: string;
}
