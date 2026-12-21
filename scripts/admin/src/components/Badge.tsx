import type { ReactNode } from 'react';

import type { CampaignStatus, EventSummary } from '../types';
import { CAMPAIGN_STATUS_LABELS, REVIEW_LABELS } from '../utils';

type Tone = 'green' | 'rose' | 'amber' | 'sky' | 'violet' | 'slate';

const TONES: Record<Tone, string> = {
  green: 'border-emerald-200 bg-emerald-100 text-emerald-900',
  rose: 'border-rose-200 bg-rose-100 text-rose-900',
  amber: 'border-amber-200 bg-amber-100 text-amber-900',
  sky: 'border-sky-200 bg-sky-100 text-sky-900',
  violet: 'border-violet-200 bg-violet-100 text-violet-900',
  slate: 'border-slate-200 bg-slate-100 text-slate-800',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const CAMPAIGN_STATUS_TONES: Record<CampaignStatus, Tone> = {
  scheduled: 'sky',
  active: 'green',
  ended: 'slate',
};

const MAX_BADGES = 2;

/** No máximo dois selos por linha, do que mais importa para o que menos importa. */
export function EventBadges({ event }: { event: EventSummary }) {
  const { status } = event;
  const badges: Array<[string, Tone]> = [];
  if (status.hidden) badges.push(['Oculto', 'rose']);
  else if (status.outsideMaceio) badges.push(['Fora de Maceió', 'amber']);
  else if (status.deduped) badges.push(['Duplicado', 'amber']);
  else if (!status.upcoming) badges.push(['Passado', 'slate']);
  if (event.inCampaign) badges.push(['Patrocinado', 'violet']);
  else if (status.appears && status.featured) badges.push(['Destaque', 'amber']);
  if (event.hasCorrections && !status.hidden) badges.push(['Corrigido', 'sky']);
  if (badges.length === 0) return null;

  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {badges.slice(0, MAX_BADGES).map(([label, tone]) => (
        <Badge key={label} tone={tone}>
          {label}
        </Badge>
      ))}
    </span>
  );
}

/** Na fila, o motivo importa mais que a situação do evento. */
export function ReviewBadges({ event }: { event: EventSummary }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {event.review.map((reason) => (
        <Badge key={reason} tone="amber">
          {REVIEW_LABELS[reason]}
        </Badge>
      ))}
    </span>
  );
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={CAMPAIGN_STATUS_TONES[status]}>{CAMPAIGN_STATUS_LABELS[status]}</Badge>;
}
