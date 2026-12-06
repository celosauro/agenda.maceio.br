/**
 * Medição de audiência (GA4) via Google Tag Manager.
 *
 * O container GTM é injetado no build quando VITE_GTM_ID está configurado
 * (ver vite.config.ts). O GA4 em si é configurado DENTRO do container: uma
 * tag "GA4 Event" com trigger de Custom Event `page_view` recebe os pushes
 * abaixo (ver docs/GTM_GA4_SETUP.md). Sem GTM configurado, tudo é no-op.
 */

import { ensureGtag } from './consentMode';

/** Container ID configurado em VITE_GTM_ID (formato GTM-…). */
export function getGtmId(): string | undefined {
  const value = import.meta.env.VITE_GTM_ID as string | undefined;
  if (!value) return undefined;
  return /^GTM-[A-Z0-9]+$/i.test(value.trim()) ? value.trim() : undefined;
}

let lastPageViewKey: string | null = null;

/**
 * Envia page_view para o GTM. Chamado pelo usePageMeta depois de atualizar
 * título/canonical, o que garante page_title correto em cada rota da SPA
 * (inclusive nas rotas lazy e no 404).
 *
 * O push acontece independentemente do consentimento: com analytics_storage
 * negado, o Google tag envia pings sem cookies (medição agregada).
 */
export function trackPageView(): void {
  if (!getGtmId()) return;
  if (!ensureGtag()) return;

  const payload = {
    event: 'page_view',
    page_location: window.location.href,
    page_path: window.location.pathname + window.location.search,
    page_title: document.title,
  };

  // O StrictMode executa efeitos duas vezes em dev; evita push duplicado
  // consecutivo do mesmo page_view.
  const key = `${payload.page_location}|${payload.page_title}`;
  if (key === lastPageViewKey) return;
  lastPageViewKey = key;

  window.dataLayer?.push(payload);
}

/** Eventos customizados (fase 2): empurra { event, ...params } para o GTM. */
export function trackEvent(event: string, params: Record<string, unknown> = {}): void {
  if (!getGtmId()) return;
  if (!ensureGtag()) return;
  window.dataLayer?.push({ event, ...params });
}