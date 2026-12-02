/**
 * Carregamento do AdSense condicionado ao consentimento.
 *
 * O script só é injetado depois que o usuário autoriza cookies de publicidade.
 * O Consent Mode do Google é inicializado com tudo negado e atualizado quando
 * o usuário muda de decisão.
 */

type ConsentValue = 'granted' | 'denied';

interface ConsentSignals {
  ad_storage: ConsentValue;
  ad_user_data: ConsentValue;
  ad_personalization: ConsentValue;
  analytics_storage: ConsentValue;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const ADSENSE_SCRIPT_ID = 'adsense-script';

let adsensePromise: Promise<void> | null = null;
let consentDefaultsSet = false;

/** Client ID configurado em VITE_ADSENSE_CLIENT (formato ca-pub-…). */
export function getAdsenseClient(): string | undefined {
  const value = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined;
  if (!value) return undefined;
  return /^ca-pub-\d+$/.test(value.trim()) ? value.trim() : undefined;
}

function ensureGtag(): ((...args: unknown[]) => void) | undefined {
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
 * Mantém o Consent Mode alinhado com a escolha do usuário. O estado "default"
 * é sempre negado; só o "update" libera os sinais autorizados.
 */
export function updateConsentMode(
  consent: { analytics: boolean; advertising: boolean } | null,
): void {
  const gtag = ensureGtag();
  if (!gtag) return;

  if (!consentDefaultsSet) {
    const denied: ConsentSignals = {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
    };
    gtag('consent', 'default', denied);
    consentDefaultsSet = true;
  }

  const update: ConsentSignals = {
    ad_storage: consent?.advertising ? 'granted' : 'denied',
    ad_user_data: consent?.advertising ? 'granted' : 'denied',
    ad_personalization: consent?.advertising ? 'granted' : 'denied',
    analytics_storage: consent?.analytics ? 'granted' : 'denied',
  };
  gtag('consent', 'update', update);
}

/**
 * Injeta o script do AdSense uma única vez. Resolve mesmo sem client
 * configurado (nesse caso, nada é carregado).
 */
export function loadAdsense(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();

  const client = getAdsenseClient();
  if (!client) return Promise.resolve();

  if (adsensePromise) return adsensePromise;

  if (document.getElementById(ADSENSE_SCRIPT_ID)) {
    adsensePromise = Promise.resolve();
    return adsensePromise;
  }

  adsensePromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = ADSENSE_SCRIPT_ID;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    script.onload = () => resolve();
    script.onerror = () => {
      adsensePromise = null;
      reject(new Error('Não foi possível carregar o script do AdSense.'));
    };
    document.head.appendChild(script);
  });

  return adsensePromise;
}
