import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquarePlus, X } from 'lucide-react';
import { useConsent } from '../context/consent';
import { FEEDBACK_EVENT } from '../utils/feedback';
import { getFocusableElements, trapFocus } from '../utils/focus';

const DEFAULT_FORM_EMBED_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSfJTVLn78Dz4fvp3RmaP59tyhCzO8GdAP7Ka-JWstWvdmY1bw/viewform?embedded=true';

const STORAGE_KEY = 'agenda-feedback-v1';
const PROMPT_DELAY_MS = 1_000;
const PROMPT_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const OPENED_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000;

const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-sky-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900';
const SECONDARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-900';

const FORM_EMBED_URL =
  (import.meta.env.VITE_FEEDBACK_FORM_URL as string | undefined)?.trim() ||
  DEFAULT_FORM_EMBED_URL;

interface FeedbackState {
  shownAt?: number;
  dismissedAt?: number;
  openedAt?: number;
}

function readFeedbackState(): FeedbackState {
  if (typeof window === 'undefined') return {};

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Partial<FeedbackState>;
    return {
      shownAt: typeof parsed.shownAt === 'number' ? parsed.shownAt : undefined,
      dismissedAt: typeof parsed.dismissedAt === 'number' ? parsed.dismissedAt : undefined,
      openedAt: typeof parsed.openedAt === 'number' ? parsed.openedAt : undefined,
    };
  } catch {
    return {};
  }
}

function writeFeedbackState(update: Partial<FeedbackState>): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readFeedbackState(), ...update }),
    );
  } catch {
    // Sem storage (modo privado restrito): o convite continua limitado à sessão.
  }
}

function canShowPrompt(now: number): boolean {
  const state = readFeedbackState();

  if (state.dismissedAt && now - state.dismissedAt < PROMPT_COOLDOWN_MS) return false;
  if (state.openedAt && now - state.openedAt < OPENED_COOLDOWN_MS) return false;

  return true;
}

/**
 * Coleta de feedback: convite proativo + botão persistente + modal com Google Form.
 * O iframe só é montado quando o modal abre, evitando carregar terceiros sem ação.
 */
export function FeedbackWidget() {
  const { hasDecision, preferencesOpen } = useConsent();
  const [open, setOpen] = useState(false);
  const [promptVisible, setPromptVisible] = useState(false);
  const [formLoaded, setFormLoaded] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const promptShownRef = useRef(false);
  const [promptReady, setPromptReady] = useState(false);

  const openDialog = useCallback(() => {
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement ? active : null;
    setPromptVisible(false);
    setFormLoaded(false);
    setOpen(true);
    writeFeedbackState({ openedAt: Date.now() });
  }, []);

  const closeDialog = useCallback(() => setOpen(false), []);

  const dismissPrompt = useCallback(() => {
    setPromptVisible(false);
    writeFeedbackState({ dismissedAt: Date.now() });
  }, []);

  // Permite abrir o modal pelo rodapé sem prop drilling.
  useEffect(() => {
    const handleOpen = () => openDialog();
    window.addEventListener(FEEDBACK_EVENT, handleOpen);
    return () => window.removeEventListener(FEEDBACK_EVENT, handleOpen);
  }, [openDialog]);

  // Conta o atraso a partir da visita, não da decisão de cookies: quem leva
  // tempo no banner não precisa esperar mais 40s depois de aceitar/recusar.
  useEffect(() => {
    if (promptReady) return;

    const timer = window.setTimeout(() => setPromptReady(true), PROMPT_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [promptReady]);

  // Convite proativo: só depois do consentimento e com cooldown local.
  // O atraso conta da visita; se a pessoa decidir os cookies depois, o
  // convite aparece na sequência (0ms), sem exigir mais 40s.
  useEffect(() => {
    if (!hasDecision || preferencesOpen || open || promptShownRef.current) return;
    if (!canShowPrompt(Date.now())) return;

    const timer = window.setTimeout(
      () => {
        if (promptShownRef.current) return;
        if (!canShowPrompt(Date.now())) return;

        promptShownRef.current = true;
        writeFeedbackState({ shownAt: Date.now() });
        setPromptVisible(true);
      },
      promptReady ? 0 : PROMPT_DELAY_MS,
    );

    return () => window.clearTimeout(timer);
  }, [hasDecision, preferencesOpen, open, promptReady]);

  // Focus trap, Escape, scroll lock, inert e retorno de foco.
  useEffect(() => {
    if (!open) return;

    const dialog = dialogRef.current;
    if (!dialog) return;

    const launcher = launcherRef.current;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const appRoot = document.getElementById('root');
    appRoot?.setAttribute('inert', '');

    const firstFocusable = getFocusableElements(dialog)[0];
    (firstFocusable ?? dialog).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog();
        return;
      }

      trapFocus(event, dialog);
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      appRoot?.removeAttribute('inert');

      const target = returnFocusRef.current;
      if (target && target.isConnected && target.getClientRects().length > 0) {
        target.focus();
      } else {
        launcher?.focus();
      }
    };
  }, [open, closeDialog]);

  const showLauncher = hasDecision;
  const showPrompt = hasDecision && !preferencesOpen && promptVisible && !open;

  return (
    <>
      {showLauncher && (
        <button
          ref={launcherRef}
          type="button"
          onClick={openDialog}
          aria-label="Enviar sugestão ou reclamação"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-40 inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-gray-900 px-0 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:bg-slate-700 dark:hover:bg-slate-600 dark:focus-visible:ring-offset-slate-950 sm:px-5 lg:bottom-6"
        >
          <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline">Feedback</span>
        </button>
      )}

      {showPrompt && (
        <section
          role="region"
          aria-label="Convite para enviar feedback"
          className="fixed right-4 bottom-[calc(9.5rem+env(safe-area-inset-bottom,0px))] z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl lg:bottom-24 dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">Feedback</p>
          <h2 className="mt-1 text-base font-bold text-gray-900 dark:text-slate-100">
            Sua opinião melhora a agenda
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-slate-300">
            Encontrou um erro ou tem uma sugestão? Conte para a gente.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={openDialog} className={PRIMARY_BUTTON}>
              Enviar sugestão
            </button>
            <button type="button" onClick={dismissPrompt} className={SECONDARY_BUTTON}>
              Agora não
            </button>
          </div>
        </section>
      )}

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-gray-900/60 p-3 sm:items-center sm:p-4 dark:bg-black/70"
            role="presentation"
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="feedback-dialog-title"
              aria-describedby="feedback-dialog-description"
              tabIndex={-1}
              className="flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl focus:outline-none dark:bg-slate-900 sm:rounded-2xl"
            >
              <header className="flex flex-none items-start justify-between gap-4 border-b border-gray-100 px-4 py-4 sm:px-5 dark:border-slate-800">
                <div>
                  <h2 id="feedback-dialog-title" className="text-lg font-bold text-gray-900 dark:text-slate-100">
                    Sugestões e reclamações
                  </h2>
                  <p
                    id="feedback-dialog-description"
                    className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-slate-300"
                  >
                    Conte o que podemos melhorar. O formulário é hospedado pelo Google Forms.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeDialog}
                  aria-label="Fechar formulário de feedback"
                  className="-mr-1 -mt-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </header>

              <div className="relative min-h-0 flex-1 bg-gray-50 dark:bg-slate-950">
                <div className="h-full overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
                  <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                    <iframe
                      title="Formulário de sugestões e reclamações"
                      src={FORM_EMBED_URL}
                      onLoad={() => setFormLoaded(true)}
                      className="h-[640px] w-full border-0 sm:h-[600px]"
                      loading="eager"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>
                </div>

                {!formLoaded && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-gray-50 text-sm text-gray-500 dark:bg-slate-950 dark:text-slate-400"
                  >
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-sky-200 border-t-sky-500"
                      aria-hidden="true"
                    />
                    Carregando formulário…
                  </div>
                )}
              </div>

              <footer className="flex-none border-t border-gray-100 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:pb-4 dark:border-slate-800">
                <p className="text-xs leading-relaxed text-gray-500 dark:text-slate-400">
                  O formulário é hospedado pelo Google. Consulte a{' '}
                  <a
                    href="/privacy-policy.html"
                    className="font-medium text-sky-700 underline underline-offset-2 dark:text-sky-300"
                  >
                    Política de Privacidade
                  </a>
                  .
                </p>
              </footer>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
