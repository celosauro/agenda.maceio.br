import type { Event } from '../types/event';

interface SponsoredBadgeProps {
  event: Pick<Event, 'sponsorship'>;
  size?: 'sm' | 'md';
}

/**
 * Selo de transparência publicitária: todo evento com `sponsorship`
 * (src/data/sponsored-campaigns.json) aparece identificado como patrocinado.
 */
export function SponsoredBadge({ event, size = 'sm' }: SponsoredBadgeProps) {
  if (!event.sponsorship) return null;

  const sizeClass = size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';

  return (
    <span
      className={`inline-flex items-center rounded-full border border-amber-300 bg-amber-50 font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100 ${sizeClass}`}
    >
      Patrocinado
    </span>
  );
}
