import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface MobileFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  resultCount: number;
  activeFilterCount: number;
  returnFocusTo?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.getClientRects().length > 0
  );
}

function trapFocus(event: KeyboardEvent, container: HTMLElement) {
  const focusable = getFocusableElements(container);

  if (focusable.length === 0) {
    event.preventDefault();
    container.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;

  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
    return;
  }

  if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

export function MobileFiltersSheet({
  open,
  onClose,
  onClear,
  resultCount,
  activeFilterCount,
  returnFocusTo,
  children,
}: MobileFiltersSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // Drag-to-dismiss pela alça (padrão nativo de bottom sheet em touch)
  const [drag, setDrag] = useState<{ y: number; active: boolean }>({ y: 0, active: false });
  const dragStartRef = useRef<number | null>(null);

  // Sem efeito de reset: o drag sempre termina em 0 (pointerup/cancel)
  // e o conteúdo do sheet é desmontado quando fechado.

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    dragStartRef.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ y: 0, active: true });
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragStartRef.current === null) return;
    const delta = Math.max(0, event.clientY - dragStartRef.current);
    setDrag({ y: delta, active: true });
  };

  const handlePointerUp = () => {
    if (dragStartRef.current === null) return;
    dragStartRef.current = null;
    setDrag((current) => {
      if (current.y > 96) onClose();
      return { y: 0, active: false };
    });
  };

  useEffect(() => {
    if (!open) return;

    const returnFocusElement = returnFocusTo?.current ?? null;
    restoreFocusRef.current =
      returnFocusElement ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Isola o conteúdo da aplicação para leitores de tela e navegação por teclado.
    const appRoot = document.getElementById('root');
    appRoot?.setAttribute('inert', '');

    const panel = panelRef.current;
    const firstFocusable = panel ? getFocusableElements(panel)[0] : null;
    (firstFocusable ?? panel)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (panel) {
        trapFocus(event, panel);
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      appRoot?.removeAttribute('inert');

      const target = returnFocusElement ?? restoreFocusRef.current;
      if (target && target.getClientRects().length > 0) target.focus();
    };
  }, [open, onClose, returnFocusTo]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="sheet-backdrop absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-filters-title"
        tabIndex={-1}
        style={{
          transform: drag.y ? `translateY(${drag.y}px)` : undefined,
          transition: drag.active ? 'none' : 'transform 0.22s ease-out',
        }}
        className="sheet-panel absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl bg-white shadow-2xl focus:outline-none supports-[height:100dvh]:max-h-[85dvh]"
      >
        <button
          type="button"
          aria-label="Arrastar para fechar"
          onClick={onClose}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="mx-auto mt-1 flex h-11 w-24 flex-none cursor-grab touch-none items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <span className="h-1.5 w-10 rounded-full bg-gray-300" aria-hidden="true" />
        </button>

        <div className="flex flex-none items-center justify-between border-b border-gray-100 px-4 py-2">
          <h2 id="mobile-filters-title" className="text-base font-semibold text-gray-800">
            Filtros
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar filtros"
            className="-mr-2 rounded-full p-3 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {children}
        </div>

        <div className="flex flex-none gap-3 border-t border-gray-100 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <button
            type="button"
            onClick={onClear}
            disabled={activeFilterCount === 0}
            className="flex-1 rounded-xl border border-gray-200 py-3 font-semibold text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-[1.6] rounded-xl bg-sky-500 py-3 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
          >
            Ver {resultCount} {resultCount === 1 ? 'evento' : 'eventos'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
