import { useEffect, useRef, useState } from 'react';
import { Cookie } from 'lucide-react';
import { useConsent } from '../context/consent';

const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-sky-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900';
const SECONDARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-900';
const TEXT_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold text-sky-700 underline underline-offset-2 transition-colors hover:text-sky-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:text-sky-300 dark:hover:text-sky-200 dark:focus-visible:ring-offset-slate-900';

export function CookieConsent() {
  const { hasDecision, preferencesOpen, acceptAll, rejectNonEssential, openPreferences } =
    useConsent();

  if (!hasDecision && !preferencesOpen) {
    return (
      <div
        className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[60] p-3 sm:bottom-4"
        role="region"
        aria-label="Aviso de cookies"
      >
        <div className="mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl sm:p-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">Cookies e privacidade</p>
              <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-slate-300">
                Usamos cookies essenciais para o site funcionar e, com seu consentimento,
                cookies de análise para medir a audiência e de publicidade para exibir
                anúncios. Você pode aceitar, recusar os não essenciais ou escolher.
                Saiba mais na{' '}
                <a
                  href="/privacy-policy.html"
                  className="inline-block py-3 font-medium text-sky-700 underline underline-offset-2 dark:text-sky-300"
                >
                  Política de Privacidade
                </a>
                .
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={acceptAll} className={PRIMARY_BUTTON}>
                  Aceitar todos
                </button>
                <button type="button" onClick={rejectNonEssential} className={SECONDARY_BUTTON}>
                  Recusar não essenciais
                </button>
                <button type="button" onClick={openPreferences} className={TEXT_BUTTON}>
                  Preferências
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!preferencesOpen) return null;

  return <CookiePreferences />;
}

/**
 * Formulário montado apenas quando o painel abre. O estado local nasce da
 * decisão salva, então não é preciso sincronizar via efeito.
 */
function CookiePreferences() {
  const { consent, rejectNonEssential, saveConsent, closePreferences } = useConsent();
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false);
  const [advertising, setAdvertising] = useState(consent?.advertising ?? false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      dialogRef.current?.querySelector<HTMLElement>('button, input, a')?.focus();
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePreferences();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [closePreferences]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-gray-900/50 p-3 sm:items-center sm:p-4 dark:bg-black/70"
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-preferences-title"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
      >
        <h2 id="cookie-preferences-title" className="text-lg font-bold text-gray-900 dark:text-slate-100">
          Preferências de cookies
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-slate-300">
          Escolha quais categorias de cookies você autoriza. Os essenciais são necessários para
          o funcionamento e a segurança do site.
        </p>

        <div className="mt-4 space-y-3">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
            <div>
              <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">Essenciais</p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-slate-400">
                Navegação, preferências de segurança e armazenamento local do próprio site.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-gray-200 px-3 py-1 text-xs font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">
              Sempre ativo
            </span>
          </div>

          <ConsentToggle
            label="Publicidade"
            description="Permite que o Google AdSense use cookies e dados para exibir anúncios personalizados e medir o desempenho."
            checked={advertising}
            onChange={setAdvertising}
          />

          <ConsentToggle
            label="Análise"
            description="Permite que o Google Analytics use cookies para medir audiência e melhorar a experiência. Sem aceite, a medição é feita de forma agregada, sem cookies de identificação."
            checked={analytics}
            onChange={setAnalytics}
          />
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={closePreferences} className={TEXT_BUTTON}>
            Cancelar
          </button>
          <button type="button" onClick={rejectNonEssential} className={SECONDARY_BUTTON}>
            Recusar não essenciais
          </button>
          <button
            type="button"
            onClick={() => saveConsent({ analytics, advertising })}
            className={PRIMARY_BUTTON}
          >
            Salvar preferências
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConsentToggleProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

function ConsentToggle({ label, description, checked, onChange }: ConsentToggleProps) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-200 p-3 dark:border-slate-700">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-slate-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className="mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
      >
        <span
          className={`block h-6 w-11 rounded-full transition-colors ${
            checked ? 'bg-sky-600' : 'bg-gray-300 dark:bg-slate-600'
          }`}
        >
          <span
            className={`mt-0.5 block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              checked ? 'translate-x-[1.375rem]' : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    </div>
  );
}

