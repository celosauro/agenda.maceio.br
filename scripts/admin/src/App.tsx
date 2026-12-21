import {
  createBrowserRouter,
  Link,
  Navigate,
  Outlet,
  RouterProvider,
} from 'react-router-dom';
import { CalendarDays } from 'lucide-react';

import EventsPage from './pages/EventsPage';
import { PRIMARY_BUTTON } from './utils';

function Layout() {
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-rose-700 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
      >
        Pular para o conteúdo
      </a>
      <header className="flex min-h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-3">
        <h1>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-slate-900"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white"
            >
              <CalendarDays className="h-4 w-4" />
            </span>
            Agenda Maceió
            <span className="font-medium text-slate-600">Admin local</span>
          </Link>
        </h1>
        <p className="hidden text-xs text-slate-600 md:block">
          Grava só em <code>src/data/</code>. Revise com <code>git diff</code> antes de commitar.
        </p>
      </header>
      <main id="main" tabIndex={-1} className="min-h-0 flex-1 outline-none">
        <Outlet />
      </main>
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
      <h2 className="text-2xl font-bold text-slate-900">Página não encontrada</h2>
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
      {
        // Mesmo elemento nas duas rotas: a lista não remonta ao abrir um evento.
        element: <EventsPage />,
        children: [
          { path: '/', element: null },
          { path: '/eventos/:id', element: null },
        ],
      },
      { path: '/campanhas', element: <Navigate to="/?filtro=sponsored" replace /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
