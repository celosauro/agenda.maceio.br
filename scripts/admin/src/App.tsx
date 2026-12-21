import {
  createBrowserRouter,
  Link,
  NavLink,
  Outlet,
  RouterProvider,
} from 'react-router-dom';
import { CalendarDays, HeartHandshake } from 'lucide-react';

import EventEditorPage from './pages/EventEditorPage';
import EventsPage from './pages/EventsPage';
import CampaignsPage from './pages/CampaignsPage';
import { PRIMARY_BUTTON } from './utils';

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return `inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${
    isActive
      ? 'bg-rose-50 text-rose-800'
      : 'text-slate-700 hover:bg-slate-100'
  }`;
}

function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-rose-700 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
      >
        Pular para o conteúdo
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-rose-600 text-white"
            >
              <CalendarDays className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">Agenda Maceió</p>
              <p className="text-xs text-slate-600">Admin local</p>
            </div>
          </div>
          <nav aria-label="Navegação principal">
            <ul className="flex flex-wrap items-center gap-1">
              <li>
                <NavLink to="/" end className={navLinkClass}>
                  <CalendarDays aria-hidden="true" className="h-4 w-4" />
                  Eventos
                </NavLink>
              </li>
              <li>
                <NavLink to="/campanhas" className={navLinkClass}>
                  <HeartHandshake aria-hidden="true" className="h-4 w-4" />
                  Campanhas
                </NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        Uso local (127.0.0.1), sem acesso à produção · grava só nos JSONs de{' '}
        <code>src/data/</code> · revise com <code>git diff</code> e rode{' '}
        <code>npm run validate</code> antes de commitar
      </footer>
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
      <h1 className="text-2xl font-bold text-slate-900">Página não encontrada</h1>
      <p className="mt-2 text-sm text-slate-600">
        Verifique o endereço ou volte para a lista de eventos.
      </p>
      <Link to="/" className={`${PRIMARY_BUTTON} mt-6`}>
        Ir para eventos
      </Link>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <EventsPage /> },
      { path: '/eventos/:id', element: <EventEditorPage /> },
      { path: '/campanhas', element: <CampaignsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
