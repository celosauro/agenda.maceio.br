import { useEffect, useRef } from 'react';
import { ArrowRight, Waves } from 'lucide-react';
import { observeHalfVisible } from '../hooks/usePromotionView';
import { trackBannerClick, trackBannerView } from '../lib/analytics';

const BANNER_ID = 'tabua-de-mares';
const SLOT = 'home';
const HREF =
  'https://tabuademares.maceio.br/?utm_source=agenda-maceio&utm_medium=banner&utm_campaign=divulgacao&utm_content=home';

/**
 * Banner próprio do Tábua de Marés Maceió. É um link comum, sem script de
 * terceiros nem cookie: não depende do consentimento de publicidade, que
 * continua valendo para o AdSense (ver AdSlot).
 */
export function TideBanner({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => observeHalfVisible(ref.current, () => trackBannerView(BANNER_ID, SLOT)), []);

  return (
    <aside ref={ref} aria-label="Publicidade: Tábua de Marés" className={className}>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-slate-400">
        Publicidade
      </p>
      <a
        href={HREF}
        target="_blank"
        rel="sponsored noopener"
        onClick={() => trackBannerClick(BANNER_ID, SLOT)}
        className="group flex items-center gap-3 rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-50 to-teal-100 p-4 shadow-sm transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 focus-visible:ring-offset-2 sm:gap-4 sm:px-6 dark:border-cyan-900 dark:from-cyan-950 dark:to-teal-950 dark:focus-visible:ring-offset-slate-950"
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-700 text-white"
        >
          <Waves className="h-6 w-6" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="min-w-0">
            <span className="block font-bold leading-snug text-cyan-950 sm:text-lg dark:text-cyan-50">
              Vai à praia? Confira a maré
            </span>
            <span className="mt-0.5 block text-sm text-cyan-900 dark:text-cyan-200">
              Horários de maré alta e baixa em Maceió
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-cyan-700 px-4 py-2 text-sm font-semibold text-white transition-colors group-hover:bg-cyan-800 sm:self-auto">
            Ver a tábua
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </span>
        <span className="sr-only">(abre em nova aba)</span>
      </a>
    </aside>
  );
}
