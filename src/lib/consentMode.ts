/**
 * Google Consent Mode v2, compartilhado entre GA4 (gtag.js) e AdSense.
 *
 * O estado "default" (tudo negado) é definido pelo snippet inline injetado no
 * build (ver vite.config.ts) ANTES do gtag.js carregar; o mesmo snippet
 * restaura a escolha salva em `agenda-consent-v1` para visitantes recorrentes.
 * Aqui enviamos apenas o "update" que reflete a decisão atual do usuário.
 *
 * Sem GA4 configurado (snippet inline ausente), o default negado é definido
 * aqui como fallback — é o caso de quem usa apenas o AdSense.
 */

type ConsentValue = 'granted' | 'denied';

export interface ConsentSignals {
  ad_storage: ConsentValue;
  ad_user_data: ConsentValue;
  ad_personalization: ConsentValue;
  analytics_storage: ConsentValue;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Id do script inline que define o consent default (vite.config.ts). */
const INLINE_CONSENT_SCRIPT_ID = 'agenda-consent-default';

let fallbackDefaultSet = false;

/** Garante o stub dataLayer/gtag e o devolve (no-op em SSR). */
export function ensureGtag(): ((...args: unknown[]) => void) | undefined {
  if (typeof window === 'undefined') return undefined;

  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }

  return window.gtag;
}

/**
 * Mantém o Consent Mode alinhado com a escolha do usuário. O "update" libera
 * apenas os sinais autorizados; o restante permanece negado.
 */
export function updateConsentMode(
  consent: { analytics: boolean; advertising: boolean } | null,
): void {
  const gtag = ensureGtag();
  if (!gtag) return;

  if (!fallbackDefaultSet && !document.getElementById(INLINE_CONSENT_SCRIPT_ID)) {
    const denied: ConsentSignals = {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
    };
    gtag('consent', 'default', denied);
    fallbackDefaultSet = true;
  }

  const update: ConsentSignals = {
    ad_storage: consent?.advertising ? 'granted' : 'denied',
    ad_user_data: consent?.advertising ? 'granted' : 'denied',
    ad_personalization: consent?.advertising ? 'granted' : 'denied',
    analytics_storage: consent?.analytics ? 'granted' : 'denied',
  };
  gtag('consent', 'update', update);
}