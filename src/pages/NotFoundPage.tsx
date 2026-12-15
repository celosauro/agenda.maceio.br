import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Footer } from '../components/Footer';
import { ThemeToggle } from '../components/ThemeToggle';
import { Wordmark } from '../components/Wordmark';
import { usePageMeta } from '../hooks/usePageMeta';

/**
 * Rota catch-all: qualquer path desconhecido cai aqui.
 * Antes, URLs inválidas renderizavam uma página em branco.
 */
export function NotFoundPage() {
  usePageMeta({
    title: 'Página não encontrada — Agenda Maceió',
    description: 'O endereço acessado não existe ou foi movido. Volte para a agenda de eventos de Maceió.',
    robots: 'noindex, follow',
  });

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col dark:bg-slate-950">
      <header className="bg-white border-b border-gray-100 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-8">
          <Link
            to="/"
            aria-label="Agenda Maceió — página inicial"
            className="tap-zone rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-950"
          >
            <Wordmark className="text-lg" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-16 focus:outline-none"
      >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-sky-100 mb-6 dark:bg-sky-900/40">
            <AlertCircle className="w-10 h-10 text-sky-500 dark:text-sky-400" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2 dark:text-slate-100">
            Página não encontrada
          </h1>
          <p className="text-gray-500 mb-6 dark:text-slate-400">
            O endereço acessado não existe ou foi movido.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 px-6 bg-sky-500 text-white font-medium rounded-xl hover:bg-sky-600 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-950"
          >
            Voltar para a agenda
          </Link>
        </div>
      </main>

      <Footer mobileBar="none" />
    </div>
  );
}
