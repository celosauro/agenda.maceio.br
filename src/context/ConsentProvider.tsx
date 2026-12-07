import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ConsentContext, type ConsentState } from './consent';
import { updateConsentMode } from '../lib/consentMode';

const STORAGE_KEY = 'agenda-consent-v1';
// Versão 2: introduz medição de audiência (GA4 via gtag.js). Invalida decisões
// antigas para re-solicitar o consentimento. Deve acompanhar o snippet inline
// em vite.config.ts (função consentBootstrap).
const CONSENT_VERSION = 2;

function readStoredConsent(): ConsentState | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    if (parsed.version !== CONSENT_VERSION) return null;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.advertising !== 'boolean') {
      return null;
    }

    return {
      version: CONSENT_VERSION,
      analytics: parsed.analytics,
      advertising: parsed.advertising,
      timestamp:
        typeof parsed.timestamp === 'string' ? parsed.timestamp : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function shouldOpenPreferencesFromUrl(): boolean {
  if (typeof window === 'undefined') return false;

  const params = new URLSearchParams(window.location.search);
  return params.get('cookies') === 'preferences' || window.location.hash === '#cookie-preferences';
}

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<ConsentState | null>(() => readStoredConsent());
  const [preferencesOpen, setPreferencesOpen] = useState<boolean>(() =>
    shouldOpenPreferencesFromUrl(),
  );

  useEffect(() => {
    updateConsentMode(consent);
  }, [consent]);

  const persist = useCallback(
    (values: Pick<ConsentState, 'analytics' | 'advertising'>) => {
      const next: ConsentState = {
        version: CONSENT_VERSION,
        analytics: values.analytics,
        advertising: values.advertising,
        timestamp: new Date().toISOString(),
      };

      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Sem storage (modo privado restrito): mantém a decisão na sessão.
      }

      setConsent(next);
      setPreferencesOpen(false);
    },
    [],
  );

  const value = useMemo(
    () => ({
      consent,
      hasDecision: consent !== null,
      preferencesOpen,
      openPreferences: () => setPreferencesOpen(true),
      closePreferences: () => setPreferencesOpen(false),
      saveConsent: persist,
      acceptAll: () => persist({ analytics: true, advertising: true }),
      rejectNonEssential: () => persist({ analytics: false, advertising: false }),
    }),
    [consent, persist, preferencesOpen],
  );

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}
