import type { CampaignStatus } from './types';

export const INPUT_CLASS =
  'block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400';

export function controlClass(hasError: boolean): string {
  return `${INPUT_CLASS} ${hasError ? 'border-red-500 bg-red-50/40' : ''}`;
}

export const LABEL_CLASS = 'block text-sm font-semibold text-slate-800';

export const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50';

export const SECONDARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

export const DANGER_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50';

export const DANGER_SOLID_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50';

/** Peças de campanha (`PLACEMENTS` em scripts/lib/sponsorship.mjs). */
export const PLACEMENT_META: Record<string, { label: string; hint: string }> = {
  destaque: { label: 'Destaque no site', hint: 'Selo Patrocinado + carrossel de destaques' },
  post: { label: 'Post', hint: 'Link na legenda ou no 1º comentário (instagram / post)' },
  story: { label: 'Story', hint: 'Figurinha de link (instagram / story)' },
  bio: { label: 'Link da bio', hint: 'Durante a campanha (instagram / bio)' },
  whatsapp: { label: 'WhatsApp', hint: 'Mensagem ou status (whatsapp / social)' },
  qr: { label: 'QR code', hint: 'Flyer, cartaz, cartão (qr / impresso)' },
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
  return `${formatDatePt(date)} · ${time ? `às ${time}` : 'sem horário'}`;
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
