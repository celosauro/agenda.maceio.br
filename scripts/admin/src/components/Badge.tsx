import type { ReactNode } from 'react';

import type { CampaignStatus, EventSummary } from '../types';
import { CAMPAIGN_STATUS_LABELS } from '../utils';

type Tone = 'green' | 'rose' | 'amber' | 'sky' | 'violet' | 'slate';

const TONES: Record<Tone, string> = {
  green: 'border-emerald-200 bg-emerald-100 text-emerald-900',
  rose: 'border-rose-200 bg-rose-100 text-rose-900',
  amber: 'border-amber-200 bg-amber-100 text-amber-900',
  sky: 'border-sky-200 bg-sky-100 text-sky-900',
  violet: 'border-violet-200 bg-violet-100 text-violet-900',
  slate: 'border-slate-200 bg-slate-100 text-slate-800',
};

function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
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

export function EventStatusBadges({
  event,
}: {
  event: Pick<EventSummary, 'status' | 'hasCorrections' | 'sponsorship'>;
}) {
  const { status } = event;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Situação do evento">
      {status.appears ? (
        <li>
          <Badge tone={status.upcoming ? 'green' : 'slate'}>
            {status.upcoming ? 'Na agenda' : 'Passado'}
          </Badge>
        </li>
      ) : null}
      {status.hidden ? (
        <li>
          <Badge tone="rose">Oculto</Badge>
        </li>
      ) : null}
      {status.outsideMaceio ? (
        <li>
          <Badge tone="amber">Fora de Maceió</Badge>
        </li>
      ) : null}
      {status.deduped ? (
        <li>
          <Badge tone="amber">Duplicado</Badge>
        </li>
      ) : null}
      {!status.appears && !status.hidden && !status.outsideMaceio && !status.deduped ? (
        <li>
          <Badge>Fora da agenda</Badge>
        </li>
      ) : null}
      {event.hasCorrections ? (
        <li>
          <Badge tone="sky">Corrigido</Badge>
        </li>
      ) : null}
      {status.appears && status.featured && !event.sponsorship ? (
        <li>
          <Badge tone="amber">Destaque</Badge>
        </li>
      ) : null}
      {event.sponsorship ? (
        <li>
          <Badge tone="violet">Patrocinado · {event.sponsorship.sponsor}</Badge>
        </li>
      ) : null}
    </ul>
  );
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={CAMPAIGN_STATUS_TONES[status]}>{CAMPAIGN_STATUS_LABELS[status]}</Badge>;
}
