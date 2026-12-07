/**
 * Medição de audiência (GA4) via gtag.js.
 *
 * O gtag.js é injetado no build quando VITE_GA4_ID está configurado
 * (ver vite.config.ts), junto com o Consent Mode v2. O page_view é explícito
 * por rota: o automático da carga inicial fica desligado com
 * `send_page_view: false`. Sem VITE_GA4_ID, tudo é no-op.
 */

import { ensureGtag } from './consentMode';

/** Measurement ID do GA4 configurado em VITE_GA4_ID (formato G-…). */
export function getMeasurementId(): string | undefined {
  const value = import.meta.env.VITE_GA4_ID as string | undefined;
  if (!value) return undefined;
  return /^G-[A-Z0-9]+$/i.test(value.trim()) ? value.trim() : undefined;
}

let lastPageViewKey: string | null = null;

/**
 * Envia page_view para o GA4. Chamado pelo usePageMeta depois de atualizar
 * título/canonical, o que garante page_title correto em cada rota da SPA
 * (inclusive nas rotas lazy e no 404).
 *
 * O envio acontece independentemente do consentimento: com analytics_storage
 * negado, o Google envia pings sem cookies (medição agregada).
 */
export function trackPageView(): void {
  const gtag = ensureGtag();
  if (!getMeasurementId() || !gtag) return;

  const params = {
    page_location: window.location.href,
    page_path: window.location.pathname + window.location.search,
    page_title: document.title,
  };

  // O StrictMode executa efeitos duas vezes em dev; evita envio duplicado
  // consecutivo do mesmo page_view.
  const key = `${params.page_location}|${params.page_title}`;
  if (key === lastPageViewKey) return;
  lastPageViewKey = key;

  gtag('event', 'page_view', params);
}

/** Eventos customizados: envia `gtag('event', nome, params)`. */
export function trackEvent(event: string, params: Record<string, unknown> = {}): void {
  const gtag = ensureGtag();
  if (!getMeasurementId() || !gtag) return;
  gtag('event', event, params);
}
