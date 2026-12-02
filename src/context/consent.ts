import { createContext, useContext } from 'react';

export interface ConsentState {
  version: number;
  analytics: boolean;
  advertising: boolean;
  timestamp: string;
}

export interface ConsentContextValue {
  consent: ConsentState | null;
  hasDecision: boolean;
  preferencesOpen: boolean;
  openPreferences: () => void;
  closePreferences: () => void;
  saveConsent: (values: Pick<ConsentState, 'analytics' | 'advertising'>) => void;
  acceptAll: () => void;
  rejectNonEssential: () => void;
}

export const ConsentContext = createContext<ConsentContextValue | null>(null);

export function useConsent(): ConsentContextValue {
  const context = useContext(ConsentContext);
  if (!context) {
    throw new Error('useConsent deve ser usado dentro de ConsentProvider');
  }
  return context;
}
