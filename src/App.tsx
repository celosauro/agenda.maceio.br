import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { CookieConsent } from './components/CookieConsent';
import { FeedbackWidget } from './components/FeedbackWidget';
import { ToastHost } from './components/Toast';
import { ConsentProvider } from './context/ConsentProvider';
import { ThemeProvider } from './context/ThemeProvider';
import { NotFoundPage } from './pages/NotFoundPage';

// Code-splitting por rota: o bundle do detalhe só baixa quando necessário.
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const EventDetailsPage = lazy(() =>
  import('./pages/EventDetailsPage').then((m) => ({ default: m.EventDetailsPage })),
);
const DateCollectionPage = lazy(() =>
  import('./pages/CollectionPage').then((m) => ({ default: m.DateCollectionPage })),
);
const CategoryCollectionPage = lazy(() =>
  import('./pages/CollectionPage').then((m) => ({ default: m.CategoryCollectionPage })),
);
const VenueCollectionPage = lazy(() =>
  import('./pages/CollectionPage').then((m) => ({ default: m.VenueCollectionPage })),
);
const DanceCollectionPage = lazy(() =>
  import('./pages/CollectionPage').then((m) => ({ default: m.DanceCollectionPage })),
);
const GuidesHubPage = lazy(() =>
  import('./pages/GuidePage').then((m) => ({ default: m.GuidesHubPage })),
);
const GuidePage = lazy(() =>
  import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })),
);

/**
 * Reseta o scroll ao trocar de rota, antes mesmo do chunk lazy carregar.
 * A home é exceção: lá o HomePage restaura o card de origem (ou vai ao topo).
 * 'instant' porque o CSS global usa scroll-behavior: smooth.
 */
function ScrollToTopOnNavigate() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    if (pathname === '/') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  return null;
}

function App() {
  // O scroll no POP é restaurado manualmente (ver HomePage): sem isso, a
  // restauração nativa do browser sobrescreve o foco/posição do card.
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  return (
    <ThemeProvider>
      <ConsentProvider>
        <BrowserRouter>
          <ScrollToTopOnNavigate />
          <Suspense fallback={
            <div className="min-h-[100dvh] flex items-center justify-center bg-gray-50 dark:bg-slate-950" role="status" aria-live="polite">
              <span className="sr-only">Carregando…</span>
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-sky-500 dark:border-sky-900" aria-hidden="true" />
            </div>
          }>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/evento/:slug" element={<EventDetailsPage />} />
              <Route path="/eventos" element={<DateCollectionPage pageKey="all" />} />
              <Route path="/eventos-hoje" element={<DateCollectionPage pageKey="today" />} />
              <Route
                path="/eventos/fim-de-semana"
                element={<DateCollectionPage pageKey="weekend" />}
              />
              <Route
                path="/eventos/proximos-7-dias"
                element={<DateCollectionPage pageKey="next-days" />}
              />
              <Route path="/categorias/:slug" element={<CategoryCollectionPage />} />
              {/* Rota de dança: resolve estilo e família pelo slug. */}
              <Route path="/categorias/danca/:slug" element={<DanceCollectionPage />} />
              <Route path="/locais/:slug" element={<VenueCollectionPage />} />
              <Route path="/guias" element={<GuidesHubPage />} />
              <Route path="/guias/:slug" element={<GuidePage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
          <ToastHost />
          <FeedbackWidget />
        </BrowserRouter>
        <CookieConsent />
      </ConsentProvider>
    </ThemeProvider>
  );
}

export default App;
