import type { DateFilter } from '../types/event';

/**
 * Fonte única de verdade do filtro de data: ordem temporal canônica (do mais
 * imediato ao mais abrangente) e rótulos compartilhados pelo card da home,
 * sheet mobile e demais superfícies de UI. As landing pages (SEO) usam o
 * `shortLabel` de landing-pages.json, na mesma ordem relativa.
 */
export const DATE_FILTERS: { value: DateFilter; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'tomorrow', label: 'Amanhã' },
  { value: 'weekend', label: 'Fim de semana' },
  { value: 'next-days', label: 'Próximos 7 dias' },
  { value: 'next-week', label: 'Semana que vem' },
  { value: 'next-30-days', label: 'Próximos 30 dias' },
  { value: 'all', label: 'Qualquer data' },
];
