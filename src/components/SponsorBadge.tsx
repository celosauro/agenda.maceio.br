interface SponsorBadgeProps {
  size?: 'sm' | 'md';
}

/**
 * Chip textual de patrocínio local. Não usar em `AdSlot`: anúncios do AdSense
 * continuam com o rótulo "Publicidade".
 */
export function SponsorBadge({ size = 'sm' }: SponsorBadgeProps) {
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-3 py-1 text-sm',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border border-amber-300 bg-amber-50 font-semibold text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100 ${sizeClasses[size]}`}
    >
      Patrocinado
    </span>
  );
}
