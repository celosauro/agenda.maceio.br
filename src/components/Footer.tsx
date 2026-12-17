import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUp, Share2 } from 'lucide-react';
import { BrandMark, Wordmark } from './Wordmark';
import { CATEGORY_CONFIG, type EventCategory } from '../types/event';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useConsent } from '../context/consent';
import { openFeedback } from '../utils/feedback';
import { categoryPath, datePath, getCategoryPage } from '../utils/landingPages';
import { homeShareImageUrl, shareEvent } from '../utils/share';
import { HOME_SHARE_TITLE } from '../utils/siteMeta';

interface FooterProps {
  /** Mostra o atalho "Voltar para a agenda" no topo (páginas internas). */
  backLink?: boolean;
  /**
   * Breakpoint abaixo do qual existe uma barra fixa no pé da tela (filtros ou
   * ações). O rodapé reserva espaço para ela não cobrir a última linha.
   * `none` para páginas sem barra fixa.
   */
  mobileBar?: 'lg' | 'md' | 'none';
  /** Mostra a ação "Compartilhar agenda" (usada na home). */
  shareAgenda?: boolean;
}

const EXPLORE_LINKS = [
  { label: 'Início', to: '/' },
  { label: 'Eventos em Maceió', to: datePath('all') },
  { label: 'Eventos de hoje', to: datePath('today') },
  { label: 'Fim de semana', to: datePath('weekend') },
  { label: 'Próximos 7 dias', to: datePath('next-days') },
  { label: 'Guias', to: '/guias/' },
] as const;

// Categorias saem do enum central: incluir uma nova no tipo já a publica aqui.
// O rótulo vem de landing-pages.json (curto, ex.: "Shows"): repetir "em Maceió"
// em cada item deixaria a lista do rodapé repetitiva — a cidade já está no H1,
// no title e na âncora "Eventos em Maceió".
const CATEGORY_LINKS = (Object.keys(CATEGORY_CONFIG) as EventCategory[]).map((value) => ({
  label: getCategoryPage(value)?.shortLabel ?? CATEGORY_CONFIG[value].label,
  to: categoryPath(value),
}));

// Reserva espaço para a barra fixa no mobile e para o botão de feedback.
// No desktop, o botão fica no canto inferior direito (bottom-6) e o rodapé
// ganha padding suficiente para ele não cobrir os links legais.
const MOBILE_BAR_SPACE: Record<NonNullable<FooterProps['mobileBar']>, string> = {
  lg: 'pb-[calc(10rem+env(safe-area-inset-bottom,0px))] lg:pb-24',
  md: 'pb-[calc(10rem+env(safe-area-inset-bottom,0px))] lg:pb-24',
  none: 'pb-[calc(10rem+env(safe-area-inset-bottom,0px))] lg:pb-24',
};

// Alvo de toque de 44px sem deslocar o texto: o padding extra é compensado
// pela margem negativa, então todos os rótulos alinham na mesma coluna.
const LINK_CLASS =
  'inline-flex min-h-11 min-w-11 items-center rounded-lg px-2 -mx-2 text-sm text-gray-300 transition-colors hover:text-sky-400 hover:underline underline-offset-4';

const HEADING_CLASS =
  'mb-4 text-sm font-semibold uppercase tracking-wider text-gray-200';

const LEGAL_LINKS = [
  { label: 'Sobre', href: '/about.html' },
  { label: 'Patrocine', href: '/patrocine.html' },
  { label: 'Contato', href: '/contact.html' },
  { label: 'Termos de uso', href: '/terms.html' },
  { label: 'Política de privacidade', href: '/privacy-policy.html' },
] as const;

export function Footer({ backLink = false, mobileBar = 'lg', shareAgenda = false }: FooterProps) {
  const reducedMotion = useReducedMotion();
  const { openPreferences } = useConsent();
  const currentYear = new Date().getFullYear();

  const handleShareAgenda = () => {
    void shareEvent({
      title: HOME_SHARE_TITLE,
      url: `${window.location.origin}/`,
      imageUrl: homeShareImageUrl(),
      text: 'Confira a agenda cultural de Maceió:',
    });
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    // Leva o foco junto com o scroll: teclado/leitor de tela continuam a
    // navegação a partir do topo, e não do fim do documento.
    document.getElementById('main-content')?.focus({ preventScroll: true });
  };

  return (
    <footer className="mt-auto bg-gray-900 text-gray-300 dark:border-t dark:border-slate-800 dark:bg-slate-950">
      <div
        className={`mx-auto w-full max-w-7xl px-4 pt-12 sm:px-6 lg:px-8 ${MOBILE_BAR_SPACE[mobileBar]}`}
      >
        {backLink && (
          <div className="mb-10">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-sky-400 hover:text-sky-300 hover:underline underline-offset-4"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar para a agenda
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-[1.3fr_0.9fr_1.6fr]">
          {/* Marca e descrição */}
          <div className="md:col-span-2 lg:col-span-1">
            <Link
              to="/"
              aria-label="agenda Maceió — ir para o início"
              className="inline-flex min-h-11 items-center gap-3 rounded-lg"
            >
              {/* Cor fixa da marca (#E11D48, a mesma do logo.svg): não depende
                  da paleta ativa e mantém o contraste sobre o fundo escuro. */}
              <BrandMark className="h-10 w-10 shrink-0 text-[#E11D48]" />
              <Wordmark tone="inverse" className="text-xl" />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-gray-300">
              Conectando você aos melhores eventos de entretenimento e cultura da capital
              alagoana: shows, teatro, festivais, stand-up, exposições e muito mais.
              Encontre o próximo evento e veja horário, local e como chegar.
            </p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-gray-400">
              Um projeto aberto, feito com carinho para a comunidade maceioense.
            </p>
            {shareAgenda && (
              <button
                type="button"
                onClick={handleShareAgenda}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-sky-400 transition-colors hover:text-sky-300 hover:underline underline-offset-4"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Compartilhar agenda
              </button>
            )}
          </div>

          {/* Atalhos de navegação */}
          <nav aria-label="Explorar">
            <h2 className={HEADING_CLASS}>Explorar</h2>
            <ul className="space-y-1">
              {EXPLORE_LINKS.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className={LINK_CLASS}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Categorias */}
          <nav aria-label="Categorias de eventos">
            <h2 className={HEADING_CLASS}>Categorias</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1 lg:grid-cols-3">
              {CATEGORY_LINKS.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className={LINK_CLASS}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-center gap-3 border-t border-gray-800 pt-6 text-sm text-gray-400 sm:flex-row sm:justify-between">
          <p className="text-center sm:text-left">
            © {currentYear} Agenda Maceió. Todos os direitos reservados.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            {LEGAL_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 hover:text-sky-400 hover:underline underline-offset-4"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={openFeedback}
              aria-haspopup="dialog"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 hover:text-sky-400 hover:underline underline-offset-4"
            >
              Enviar sugestão
            </button>
            <button
              type="button"
              onClick={openPreferences}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 hover:text-sky-400 hover:underline underline-offset-4"
            >
              Preferências de cookies
            </button>
            <button
              type="button"
              onClick={handleBackToTop}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 hover:text-sky-400 hover:underline underline-offset-4"
            >
              Ir para o topo
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
