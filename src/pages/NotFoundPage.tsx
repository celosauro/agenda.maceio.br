import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Footer } from '../components';

/**
 * Rota catch-all: qualquer path desconhecido cai aqui.
 * Antes, URLs inválidas renderizavam uma página em branco.
 */
export function NotFoundPage() {
  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col">
      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-16 focus:outline-none"
      >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-sky-100 mb-6">
            <AlertCircle className="w-10 h-10 text-sky-500" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2">
            Página não encontrada
          </h1>
          <p className="text-gray-500 mb-6">
            O endereço acessado não existe ou foi movido.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 px-6 bg-sky-500 text-white font-medium rounded-xl hover:bg-sky-600 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2"
          >
            Voltar para a agenda
          </Link>
        </div>
      </main>

      <Footer mobileBar="none" />
    </div>
  );
}
