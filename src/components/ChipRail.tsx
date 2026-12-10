import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ChipRailProps {
  children: ReactNode;
  /** Nome usado nos rótulos acessíveis das setas de rolagem. */
  label: string;
  /** Muda quando o conteúdo muda, para recalcular o overflow. */
  contentKey?: string;
}

const EDGE_TOLERANCE = 4;

/**
 * Faixa horizontal de chips em linha única. No mobile o gesto de arrastar é o
 * affordance; no desktop, setas aparecem apenas quando o conteúdo não cabe.
 */
export function ChipRail({ children, label, contentKey = '' }: ChipRailProps) {
  const railId = useId();
  const railRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const updateScroll = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;

    const maxScroll = rail.scrollWidth - rail.clientWidth;
    const next = {
      left: rail.scrollLeft > EDGE_TOLERANCE,
      right: maxScroll - rail.scrollLeft > EDGE_TOLERANCE,
    };

    setCanScroll((current) =>
      current.left === next.left && current.right === next.right ? current : next,
    );
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    let active = true;
    updateScroll();

    const observer = new ResizeObserver(updateScroll);
    observer.observe(rail);
    rail.addEventListener('scroll', updateScroll, { passive: true });

    // A fonte web pode mudar a largura dos chips depois do primeiro paint.
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (active) updateScroll();
      });
    }

    return () => {
      active = false;
      observer.disconnect();
      rail.removeEventListener('scroll', updateScroll);
    };
  }, [contentKey, updateScroll]);

  const scrollByPage = (direction: -1 | 1) => {
    const rail = railRef.current;
    if (!rail) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollBy({
      left: direction * Math.max(200, rail.clientWidth * 0.75),
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  const showControls = canScroll.left || canScroll.right;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <div
        id={railId}
        ref={railRef}
        className="scrollbar-hide -mx-1 flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 scroll-px-4"
      >
        {children}
      </div>

      {showControls && (
        <div className="hidden shrink-0 items-center gap-1 lg:flex">
          <button
            type="button"
            onClick={() => scrollByPage(-1)}
            disabled={!canScroll.left}
            aria-controls={railId}
            aria-label={`Rolar ${label} para a esquerda`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:hover:text-sky-300 dark:focus-visible:ring-offset-slate-950"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByPage(1)}
            disabled={!canScroll.right}
            aria-controls={railId}
            aria-label={`Rolar ${label} para a direita`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:hover:text-sky-300 dark:focus-visible:ring-offset-slate-950"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
