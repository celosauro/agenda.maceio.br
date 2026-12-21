import type { EventFilter } from '../types';

export const FILTERS: Array<{ value: EventFilter; label: string }> = [
  { value: 'upcoming', label: 'Próximos' },
  { value: 'review', label: 'Para revisar' },
  { value: 'sponsored', label: 'Patrocinados' },
  { value: 'featured', label: 'Destaques' },
  { value: 'corrected', label: 'Corrigidos' },
  { value: 'hidden', label: 'Ocultos' },
  { value: 'outside', label: 'Fora de Maceió' },
  { value: 'duplicate', label: 'Duplicados' },
  { value: 'past', label: 'Passados' },
  { value: 'eligible', label: 'Na agenda, com passados' },
  { value: 'all', label: 'Todos' },
];
