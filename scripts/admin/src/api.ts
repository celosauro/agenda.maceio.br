import type {
  Campaign,
  CampaignMutationResponse,
  CampaignsStateResponse,
  DesiredEvent,
  EventFilter,
  EventResponse,
  EventsListResponse,
  FieldError,
  SimulateEventResponse,
  Taxonomy,
  UpdateEventResponse,
} from './types';

export class ApiClientError extends Error {
  status: number;
  fields: FieldError[];
  warnings: string[];
  errors: string[];

  constructor(
    status: number,
    message: string,
    details: { fields?: FieldError[]; warnings?: string[]; errors?: string[] } = {},
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.fields = Array.isArray(details.fields) ? details.fields : [];
    this.warnings = Array.isArray(details.warnings) ? details.warnings : [];
    this.errors = Array.isArray(details.errors) ? details.errors : [];
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError(
      0,
      'Não foi possível conectar ao servidor local. Verifique se `npm run admin` está em execução.',
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const details =
      payload && typeof payload === 'object'
        ? (payload as { error?: string; fields?: FieldError[]; warnings?: string[]; errors?: string[] })
        : {};
    throw new ApiClientError(
      response.status,
      details.error || `Erro ${response.status} ao acessar o servidor local.`,
      details,
    );
  }

  return payload as T;
}

export function fetchEvents(
  params: { q?: string; filter?: EventFilter; page?: number; pageSize?: number },
  signal?: AbortSignal,
): Promise<EventsListResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.filter) search.set('filter', params.filter);
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  const query = search.toString();
  return request<EventsListResponse>(`/api/events${query ? `?${query}` : ''}`, { signal });
}

export function fetchTaxonomy(signal?: AbortSignal): Promise<Taxonomy> {
  return request<Taxonomy>('/api/taxonomy', { signal });
}

export function fetchEvent(id: string, signal?: AbortSignal): Promise<EventResponse> {
  return request<EventResponse>(`/api/events/${encodeURIComponent(id)}`, { signal });
}

export function simulateEvent(
  id: string,
  desired: DesiredEvent,
  signal?: AbortSignal,
): Promise<SimulateEventResponse> {
  return request<SimulateEventResponse>(`/api/events/${encodeURIComponent(id)}/simulate`, {
    method: 'POST',
    body: desired,
    signal,
  });
}

export function saveEvent(
  id: string,
  version: string,
  desired: DesiredEvent,
  signal?: AbortSignal,
): Promise<UpdateEventResponse> {
  return request<UpdateEventResponse>(`/api/events/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: { version, event: desired },
    signal,
  });
}

export function fetchCampaigns(signal?: AbortSignal): Promise<CampaignsStateResponse> {
  return request<CampaignsStateResponse>('/api/campaigns', { signal });
}

export function createCampaign(version: string, campaign: Campaign): Promise<CampaignMutationResponse> {
  return request<CampaignMutationResponse>('/api/campaigns', {
    method: 'POST',
    body: { version, campaign },
  });
}

export function updateCampaign(
  id: string,
  version: string,
  campaign: Campaign,
): Promise<CampaignMutationResponse> {
  return request<CampaignMutationResponse>(`/api/campaigns/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: { version, campaign },
  });
}

export function deleteCampaign(id: string, version: string): Promise<CampaignMutationResponse> {
  return request<CampaignMutationResponse>(`/api/campaigns/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    body: { version },
  });
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Erro inesperado.';
}
