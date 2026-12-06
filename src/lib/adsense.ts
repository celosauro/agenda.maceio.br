/**
 * Carregamento do AdSense condicionado ao consentimento.
 *
 * O script só é injetado depois que o usuário autoriza cookies de publicidade.
 * Os sinais de Consent Mode do Google são gerenciados em ./consentMode
 * (compartilhado com o GTM/GA4).
 */

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const ADSENSE_SCRIPT_ID = 'adsense-script';

let adsensePromise: Promise<void> | null = null;

/** Client ID configurado em VITE_ADSENSE_CLIENT (formato ca-pub-…). */
export function getAdsenseClient(): string | undefined {
  const value = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined;
  if (!value) return undefined;
  return /^ca-pub-\d+$/.test(value.trim()) ? value.trim() : undefined;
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