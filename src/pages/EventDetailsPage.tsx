import { useParams, Link, useNavigate } from 'react-router-dom';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  MapPin,
  Ticket,
  ArrowLeft,
  Share2,
  AlertCircle,
  Clock,
  Navigation,
  CalendarPlus,
} from 'lucide-react';
import { AdSlot, CategoryBadge, Footer, ThemeToggle } from '../components';
import {
  formatFullDate,
  formatEventTime,
  getISODate,
  formatEventPrice,
  generateEventSlug,
  isPastEvent,
} from '../utils/date';
import { googleCalendarUrl, mapsDirectionsUrl } from '../utils/links';
import { eventShareImageUrl, shareEvent } from '../utils/share';
import { allEvents } from '../data/allEvents';

export function EventDetailsPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const event = useMemo(() => {
    // Encontrar evento pelo slug (comparando o slug gerado)
    return allEvents.find((e) => generateEventSlug(e.date, e.title) === slug);
  }, [slug]);

  // Proporção real do flyer, atualizada quando a imagem carrega.
  // Garante que a moldura acompanhe a imagem e nada seja cortado.
  const [imageAspect, setImageAspect] = useState('3 / 4');

  // Ao chegar na página, o foco fica no topo do detalhe (container raiz) e o
  // scroll é resetado: sem isso o SPA herdaria a posição da lista e abriria
  // o detalhe no meio/fim da página. useLayoutEffect evita o "flash".
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    containerRef.current?.focus({ preventScroll: true });
  }, [slug]);

  // Back resiliente: em deep-links (compartilhado/aberto direto) volta para a agenda.
  const canGoBack =
    typeof window.history.state?.idx === 'number' ? window.history.state.idx > 0 : window.history.length > 1;

  if (!event) {
    return (
      <div className="min-h-[100dvh] bg-gray-50 flex items-center justify-center px-4 dark:bg-slate-950">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-sky-100 mb-6 dark:bg-sky-900/40">
            <AlertCircle className="w-10 h-10 text-sky-500 dark:text-sky-400" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2 dark:text-slate-100">
            Evento não encontrado
          </h1>
          <p className="text-gray-500 mb-6 dark:text-slate-400">
            O evento que você está procurando não existe ou foi removido.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 px-6 bg-sky-500 text-white font-medium rounded-xl hover:bg-sky-600 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-950"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            Voltar para a agenda
          </Link>
        </div>
      </div>
    );
  }

  const handleShare = () => {
    void shareEvent({
      title: event.title,
      url: window.location.href,
      imageUrl: eventShareImageUrl(slug ?? generateEventSlug(event.date, event.title)),
    });
  };

  const isPast = isPastEvent(event.date);
  const hasTickets = Boolean(event.ticketUrl) && !isPast;

  return (
    <div
      id="detalhe-evento"
      ref={containerRef}
      tabIndex={-1}
      className="min-h-[100dvh] bg-gray-50 focus:outline-none flex flex-col dark:bg-slate-950"
    >
      {/* Header com botão voltar */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-20">
            <button
              type="button"
              onClick={() => (canGoBack ? navigate(-1) : navigate('/', { replace: true }))}
              className="flex min-h-11 items-center gap-2 text-gray-600 hover:text-sky-600 font-medium focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 rounded-lg px-2 py-2 -ml-2 cursor-pointer dark:text-slate-300 dark:hover:text-sky-400 dark:focus:ring-offset-slate-950"
              aria-label={canGoBack ? 'Voltar para a página anterior' : 'Voltar para a agenda'}
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Voltar</span>
            </button>

            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={handleShare}
                className="flex min-h-11 items-center gap-2 px-4 text-gray-600 hover:text-sky-600 font-medium rounded-lg hover:bg-sky-50 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer dark:text-slate-300 dark:hover:text-sky-400 dark:hover:bg-sky-900/20 dark:focus:ring-offset-slate-950"
                aria-label="Compartilhar evento"
              >
                <Share2 className="w-5 h-5" aria-hidden="true" />
                <span className="hidden sm:inline">Compartilhar</span>
              </button>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-32 sm:py-8 md:pb-8 focus:outline-none"
      >
        <article className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col md:flex-row md:items-start">
            {/* Imagem lateral — moldura acompanha a proporção real do flyer (Opção B, sem corte) */}
            <div
              className="relative w-full aspect-[3/4] md:w-[55%] flex-shrink-0 overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50 dark:from-sky-900/40 dark:to-slate-900"
              style={{ aspectRatio: imageAspect }}
            >
              <img
                src={event.thumbnail || '/images/placeholder.svg'}
                alt={`Imagem do evento ${event.title}`}
                width={800}
                height={1067}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-contain"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setImageAspect(`${img.naturalWidth} / ${img.naturalHeight}`);
                  }
                }}
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (!target.src.endsWith('/images/placeholder.svg')) {
                    target.src = '/images/placeholder.svg';
                  }
                }}
              />
            </div>

            {/* Conteúdo lateral */}
            <div className="flex-1 md:self-stretch flex flex-col justify-center p-5 sm:p-8">
              {/* Badge de categoria */}
              <div className="mb-3">
                <CategoryBadge category={event.category} size="md" />
              </div>

              {/* Crédito da fonte quando vier do Instagram */}
              {event.source === 'instagram' && (
                <p className="mb-4 text-xs text-gray-500 dark:text-slate-400">
                  Divulgação via{' '}
                  {event.sourceUrl ? (
                    <a
                      href={event.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center -my-2 px-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      @{event.sourceUsername || 'Instagram'}
                    </a>
                  ) : (
                    <span className="font-medium">@{event.sourceUsername || 'Instagram'}</span>
                  )}
                </p>
              )}

              {/* Título */}
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-5 dark:text-slate-100">
                {event.title}
              </h1>

              {isPast && (
                <div
                  role="status"
                  className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <strong>Evento encerrado.</strong> Este evento já aconteceu.{' '}
                  <Link to="/" className="font-semibold underline underline-offset-2">
                    Ver eventos futuros
                  </Link>
                  .
                </div>
              )}

              {/* CTAs primários (tarefa principal do mobile) */}
              <div className="mb-6 grid grid-cols-2 gap-3">
                {hasTickets && (
                  <a
                    href={event.ticketUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 font-semibold text-white transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                  >
                    <Ticket className="h-5 w-5" aria-hidden="true" />
                    Ver ingressos
                  </a>
                )}
                <a
                  href={mapsDirectionsUrl(event)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 font-semibold text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-900"
                >
                  <Navigation className="h-5 w-5 text-sky-600" aria-hidden="true" />
                  Como chegar
                </a>
                <a
                  href={googleCalendarUrl(event)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 font-semibold text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-900"
                >
                  <CalendarPlus className="h-5 w-5 text-sky-600" aria-hidden="true" />
                  Calendário
                </a>
              </div>

              {/* Grid de informações */}
              <dl className="grid grid-cols-2 gap-4 mb-6">
                {/* Data */}
                <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl dark:bg-slate-800/50">
                  <div className="flex-shrink-0 w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center dark:border-slate-700 dark:bg-slate-800">
                    <CalendarDays className="w-5 h-5 text-sky-600" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide dark:text-slate-400">
                      Data
                    </dt>
                    <dd className="min-w-0">
                      <time
                        dateTime={getISODate(event.date)}
                        className="text-sm font-semibold text-gray-800 block dark:text-slate-100"
                      >
                        {formatFullDate(event.date)}
                      </time>
                    </dd>
                  </div>
                </div>

                {/* Horário */}
                <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl dark:bg-slate-800/50">
                  <div className="flex-shrink-0 w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center dark:border-slate-700 dark:bg-slate-800">
                    <Clock className="w-5 h-5 text-sky-600" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide dark:text-slate-400">
                      Horário
                    </dt>
                    <dd className="text-sm font-semibold text-gray-800 dark:text-slate-100">
                      {formatEventTime(event)}
                    </dd>
                  </div>
                </div>

                {/* Localização */}
                <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl dark:bg-slate-800/50">
                  <div className="flex-shrink-0 w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center dark:border-slate-700 dark:bg-slate-800">
                    <MapPin className="w-5 h-5 text-sky-600" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide dark:text-slate-400">
                      Local
                    </dt>
                    <dd className="text-sm font-semibold text-gray-800 dark:text-slate-100">
                      {event.location}
                    </dd>
                  </div>
                </div>

                {/* Preço */}
                <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl dark:bg-slate-800/50">
                  <div className="flex-shrink-0 w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center dark:border-slate-700 dark:bg-slate-800">
                    <Ticket className="w-5 h-5 text-sky-600" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide dark:text-slate-400">
                      Valor
                    </dt>
                    <dd
                      className={`text-sm font-semibold ${
                        event.price === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-800 dark:text-slate-100'
                      }`}
                    >
                      {formatEventPrice(event)}
                    </dd>
                  </div>
                </div>

                {/* Endereço completo */}
                <div className="col-span-2 p-4 bg-gray-50 rounded-xl dark:bg-slate-800/50">
                  <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide dark:text-slate-400 mb-1">
                    Endereço
                  </dt>
                  <dd>
                    <address className="text-sm text-gray-700 not-italic dark:text-slate-300">
                      {event.address}
                    </address>
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Curadoria própria: conteúdo original agregado ao evento */}
          {event.editorial && (
            <div className="border-t border-gray-100 px-5 sm:px-8 py-6 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-gray-800 mb-3 dark:text-slate-100">
                Curadoria Agenda Maceió
              </h2>
              <p className="text-gray-600 leading-relaxed whitespace-pre-line dark:text-slate-300">
                {event.editorial}
              </p>
            </div>
          )}

          {/* Descrição original da fonte */}
          <div className="border-t border-gray-100 px-5 sm:px-8 py-6 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-gray-800 mb-3 dark:text-slate-100">
              Sobre o evento
            </h2>
            <p className="text-gray-600 leading-relaxed whitespace-pre-line dark:text-slate-300">
              {event.description}
            </p>
            {event.source === 'instagram' && (
              <p className="mt-4 text-xs leading-relaxed text-gray-500 dark:text-slate-400">
                Texto reproduzido da publicação original. Créditos e direitos pertencem ao
                perfil{' '}
                {event.sourceUrl ? (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-sky-700 underline underline-offset-2 dark:text-sky-300"
                  >
                    @{event.sourceUsername || 'Instagram'}
                  </a>
                ) : (
                  <span className="font-medium">@{event.sourceUsername || 'Instagram'}</span>
                )}
                . Solicitações de correção ou remoção podem ser feitas em{' '}
                <a
                  href="/contact.html"
                  className="font-medium text-sky-700 underline underline-offset-2 dark:text-sky-300"
                >
                  Contato
                </a>
                .
              </p>
            )}
          </div>
        </article>

        {/* Bloco de anúncio fora dos CTAs e do rodapé fixo */}
        <AdSlot
          slot={import.meta.env.VITE_ADSENSE_SLOT_DETAIL as string | undefined}
          className="mt-8"
        />
      </main>

      {/* Barra de ação fixa (mobile): CTA principal + compartilhar sempre à mão */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.7)]">
        <div className="flex items-center gap-3">
          {hasTickets ? (
            <a
              href={event.ticketUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-sky-500 px-5 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Ticket className="h-5 w-5" aria-hidden="true" />
              Ver ingressos
            </a>
          ) : (
            <a
              href={mapsDirectionsUrl(event)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-sky-500 px-5 font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Navigation className="h-5 w-5" aria-hidden="true" />
              Como chegar
            </a>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="tap-zone flex-none rounded-full text-gray-500 hover:text-sky-600 hover:bg-sky-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:text-sky-400 dark:hover:bg-sky-900/20"
            aria-label="Compartilhar evento"
          >
            <Share2 className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Footer */}
      <Footer backLink mobileBar="md" />
    </div>
  );
}
