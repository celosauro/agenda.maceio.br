import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TOAST_EVENT } from '../utils/toast';
import type { ToastDetail } from '../utils/toast';

/**
 * Host do toast. Montado uma vez no App (fora das rotas).
 * Posicionado acima da barra fixa de filtros no mobile e respeita
 * prefers-reduced-motion (sem animação de slide).
 */
export function ToastHost() {
  const [toast, setToast] = useState<(ToastDetail & { id: number }) | null>(null);

  useEffect(() => {
    const handleToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastDetail>).detail;
      setToast({ ...detail, id: Date.now() });
    };

    window.addEventListener(TOAST_EVENT, handleToast);
    return () => window.removeEventListener(TOAST_EVENT, handleToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return createPortal(
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 z-[60] flex justify-center"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.5rem)' }}
    >
      <p className="animate-[toast-fade-in_0.2s_ease-out] rounded-xl bg-gray-900/95 px-4 py-3 text-sm font-medium text-white shadow-lg">
        {toast.message}
      </p>
    </div>,
    document.body,
  );
}
