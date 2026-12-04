import { useEffect, useRef } from 'react';
import { useConsent } from '../context/consent';
import { getAdsenseClient, loadAdsense } from '../lib/adsense';

interface AdSlotProps {
  /** ID do bloco criado no AdSense (data-ad-slot). */
  slot?: string;
  /** Formato do bloco: auto, fluid, rectangle etc. */
  format?: string;
  className?: string;
}

/**
 * Bloco de anúncio manual.
 *
 * - Em produção, só renderiza quando há client, slot e consentimento.
 * - Em desenvolvimento, renderiza uma prévia do layout e NÃO carrega o
 *   script do AdSense (evita impressões inválidas em localhost).
 * - O script é carregado sob demanda e o bloco só é empurrado uma vez.
 */
export function AdSlot({ slot, format = 'auto', className = '' }: AdSlotProps) {
  const { consent } = useConsent();
  const pushed = useRef(false);
  const client = getAdsenseClient();
  const enabled = Boolean(client && slot && consent?.advertising);
  const isDev = import.meta.env.DEV;

  useEffect(() => {
    if (isDev || !enabled || pushed.current) return;

    let cancelled = false;

    void loadAdsense()
      .then(() => {
        if (cancelled || pushed.current) return;
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
          pushed.current = true;
        } catch {
          // O script pode ainda não estar pronto; o Auto Ads assume o bloco.
        }
      })
      .catch(() => {
        // Bloco permanece vazio se o script não carregar.
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, isDev]);

  if (isDev) {
    return (
      <AdPreview
        slot={slot}
        format={format}
        className={className}
        hasClient={Boolean(client)}
        consentGranted={Boolean(consent?.advertising)}
      />
    );
  }

  if (!enabled) return null;

  return (
    <aside className={`mx-auto w-full max-w-3xl ${className}`} aria-label="Publicidade">
      <p className="mb-1 text-center text-[11px] font-medium uppercase tracking-wider text-gray-400">
        Publicidade
      </p>
      <ins
        className="adsbygoogle block min-h-[90px] w-full"
        style={{ display: 'block' }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  );
}

interface AdPreviewProps {
  slot?: string;
  format: string;
  className: string;
  hasClient: boolean;
  consentGranted: boolean;
}

/**
 * Prévia visível apenas no `vite dev`. Reproduz a largura, o rótulo e a
 * altura mínima do bloco real para validar o layout antes do deploy.
 */
function AdPreview({
  slot,
  format,
  className,
  hasClient,
  consentGranted,
}: AdPreviewProps) {
  return (
    <aside
      className={`mx-auto w-full max-w-3xl ${className}`}
      aria-label="Prévia do bloco de anúncio"
    >
      <div className="mb-1 flex flex-wrap items-center justify-center gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400">
          Publicidade
        </span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
          Prévia local
        </span>
      </div>

      <div
        data-ad-preview="true"
        className="flex min-h-[90px] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-sky-300 bg-gradient-to-br from-sky-50 to-white px-4 py-5 text-center dark:border-sky-700 dark:from-slate-900 dark:to-slate-800"
      >
        <span className="text-sm font-semibold text-sky-900 dark:text-sky-100">
          Espaço reservado para anúncio
        </span>
        <span className="text-xs text-sky-700 dark:text-sky-300">
          Bloco responsivo · altura mínima de 90 px · largura máxima de 768 px
        </span>
        <span className="mt-1 text-[11px] text-gray-500 dark:text-slate-400">
          slot:{' '}
          <code className="rounded bg-white px-1 py-0.5 font-mono dark:bg-slate-900">
            {slot || 'não configurado'}
          </code>
          {' · '}formato:{' '}
          <code className="rounded bg-white px-1 py-0.5 font-mono dark:bg-slate-900">{format}</code>
        </span>
        <span className="text-[11px] text-gray-400 dark:text-slate-500">
          {hasClient ? 'client configurado' : 'VITE_ADSENSE_CLIENT não configurado'} ·{' '}
          {consentGranted ? 'consentimento concedido' : 'aguardando consentimento'}
        </span>
      </div>
    </aside>
  );
}
