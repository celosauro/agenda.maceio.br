import type { CampaignStatus, EventSummary, ReviewReason, Visibility } from './types';

export const INPUT_CLASS =
  'block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400';

export function controlClass(hasError: boolean): string {
  return `${INPUT_CLASS} ${hasError ? 'border-red-500 bg-red-50/40' : ''}`;
}

/** Link ou ação secundária dentro do texto, com área de toque de 44 px. */
export const TEXT_BUTTON =
  'inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40';

export const SUMMARY_CLASS =
  'inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-700 hover:text-slate-900';

export const LABEL_CLASS = 'block text-sm font-semibold text-slate-800';

export const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50';

export const SECONDARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

export const DANGER_SOLID_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50';

/** Peças de campanha (`PLACEMENTS` em scripts/lib/sponsorship.mjs). */
export const PLACEMENT_LABELS: Record<string, string> = {
  destaque: 'Destaque no site',
  post: 'Post',
  story: 'Story',
  bio: 'Link da bio',
  whatsapp: 'WhatsApp',
  qr: 'QR code',
};

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  scheduled: 'Agendada',
  active: 'Ativa',
  ended: 'Encerrada',
};

/** Formata YYYY-MM-DD (ou prefixo ISO) como DD/MM/AAAA sem depender do fuso do navegador. */
export function formatDatePt(date: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? '');
  if (!match) return date ? String(date) : 'Data não informada';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDateAndTime(date: string | null | undefined, time: string | null | undefined) {
  return time ? `${formatDatePt(date)} às ${time}` : formatDatePt(date);
}

/** Por que o evento não aparece no site; `null` quando está no ar. */
export function notVisibleReason({ status }: Pick<EventSummary, 'status'>): string | null {
  if (status.hidden) return 'está oculto';
  if (status.outsideMaceio) return 'foi classificado como fora de Maceió';
  if (!status.appears) return 'é duplicado de outro evento';
  return status.upcoming ? null : 'a data já passou';
}

/** DD/MM, para datas próximas em que o ano é óbvio. */
function formatDayMonth(date: string | null): string {
  return formatDatePt(date).slice(0, 5);
}

export function listText({ list, listFrom }: Visibility): string {
  return list === 'later'
    ? `Na lista da home a partir de ${formatDayMonth(listFrom)}`
    : 'Na lista da home';
}

export function carouselText({ carousel, carouselFrom }: Visibility): string {
  switch (carousel) {
    case 'in':
      return 'No carrossel';
    case 'full':
      return 'Fora do carrossel: as 8 vagas já estão ocupadas';
    case 'not-curated':
      return 'Fora do carrossel: há destaques no fim de semana e este não é um deles';
    case 'later':
      return `Pode entrar no carrossel a partir de ${formatDayMonth(carouselFrom)}`;
    default:
      return 'Fora do carrossel: ele só mostra eventos de sexta a domingo';
  }
}

export const REVIEW_LABELS: Record<ReviewReason, string> = {
  'suspicious-year': 'Ano suspeito',
  'poor-title': 'Título ruim',
  'generic-address': 'Endereço genérico',
};

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** “Hoje, 21/12”, “Amanhã, 22/12”, “Sáb, 26/12”; com ano quando não é o atual. */
export function formatDayHeading(date: string, today: string): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return formatDatePt(date);
  const days = Math.round((parsed.getTime() - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  const name = days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : WEEKDAYS[parsed.getUTCDay()];
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return `${name}, ${sameYear ? formatDayMonth(date) : formatDatePt(date)}`;
}

const SITE_URL = 'https://agenda.maceio.br';

/** Endereços só para clicar: o painel nunca os consulta. */
export function eventPageUrl(slug: string): string {
  return `${SITE_URL}/evento/${slug}/`;
}

export function instagramProfileUrl(username: string): string {
  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
}

/** Arquivo da miniatura, servido só para leitura pela API local. */
export function thumbnailUrl(thumbnail: string): string | null {
  const name = /^\/images\/instagram\/([^/]+)$/.exec(thumbnail)?.[1];
  return name ? `/api/images/${encodeURIComponent(name)}` : null;
}

export function formatPeriod(start: string, end: string): string {
  return `${formatDatePt(start)} a ${formatDatePt(end)}`;
}

/** Sugestão de id de campanha: slug do patrocinador + AAAA-MM do início. */
export function suggestCampaignId(sponsor: string, start: string): string {
  const base = sponsor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const month = /^\d{4}-\d{2}/.exec(start)?.[0] ?? '';
  return [base, month].filter(Boolean).join('-');
}

export function describedBy(...ids: Array<string | false | null | undefined>): string | undefined {
  const active = ids.filter((id): id is string => Boolean(id));
  return active.length > 0 ? active.join(' ') : undefined;
}

/** Mesmo corte do `lg` do Tailwind: lista e evento lado a lado. */
export function isWideLayout(): boolean {
  return window.matchMedia('(min-width: 64rem)').matches;
}
