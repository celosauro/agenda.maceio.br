import { useEffect, type RefObject } from 'react';
import type { Event } from '../types/event';
import { generateEventSlug } from '../utils/date';
import { trackPromotionView, type PromotionSlot } from '../lib/analytics';

/** Fração do elemento que precisa estar visível para contar a impressão. */
const VISIBLE_RATIO = 0.5;

/**
 * Registra `view_promotion` quando um evento patrocinado fica ao menos metade
 * visível. Eventos sem `sponsorship` não criam observer.
 */
export function usePromotionView(
  ref: RefObject<HTMLElement | null>,
  event: Event | undefined,
  slot: PromotionSlot,
): void {
  const sponsorship = event?.sponsorship;
  const slug = event ? generateEventSlug(event.date, event.title) : '';

  useEffect(() => {
    const element = ref.current;
    if (!sponsorship || !element || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= VISIBLE_RATIO)) {
          trackPromotionView({ slug, sponsorship }, slot);
          observer.disconnect();
        }
      },
      { threshold: VISIBLE_RATIO },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, slug, sponsorship, slot]);
}
