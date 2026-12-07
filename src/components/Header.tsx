import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { Wordmark } from './Wordmark';

interface HeaderProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  /** Chamado no submit explícito (Enter ou botão), após aplicar a busca. */
  onSearchSubmit?: (value: string) => void;
  /** Chamado ao limpar a busca pelo botão do campo. */
  onSearchClear?: () => void;
}

export function Header({ searchValue, onSearchChange, onSearchSubmit, onSearchClear }: HeaderProps) {
  const [inputValue, setInputValue] = useState(searchValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincronizar input com valor externo
  useEffect(() => {
    setInputValue(searchValue);
  }, [searchValue]);

  // Debounce da busca
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputValue(value);

    // Limpar timer anterior
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Criar novo timer
    debounceTimerRef.current = setTimeout(() => {
      onSearchChange(value);
    }, 300);
  };

  // Limpar timer ao desmontar
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Cancelar debounce e aplicar imediatamente
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    onSearchChange(inputValue);
    onSearchSubmit?.(inputValue);
  };

  const handleClear = () => {
    setInputValue('');
    if (onSearchClear) {
      onSearchClear();
    } else {
      onSearchChange('');
    }
    inputRef.current?.focus();
  };

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-gray-100 dark:border-slate-800 sticky top-0 z-40 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-3 sm:gap-6">
          {/* Assinatura da marca */}
          <Link
            to="/"
            aria-label="Agenda Maceió — página inicial"
            className="tap-zone rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-950"
          >
            {/* Mobile: empilhado, para preservar espaço da busca */}
            <span className="sm:hidden">
              <Wordmark variant="stacked" className="text-[1.05rem]" />
            </span>
            {/* Desktop: uma linha */}
            <span className="hidden sm:inline-flex">
              <Wordmark variant="horizontal" className="text-[1.15rem] lg:text-[1.3rem]" />
            </span>
          </Link>

          {/* Campo de busca - mais evidente */}
          <form 
            onSubmit={handleSubmit}
            className="flex-1 min-w-0 max-w-2xl"
            role="search"
          >
            <label htmlFor="search-events" className="sr-only">
              Buscar eventos
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                type="search"
                id="search-events"
                name="search"
                value={inputValue}
                onChange={handleInputChange}
                placeholder="Buscar evento, local ou @perfil"
                className="block w-full appearance-none pl-5 pr-14 py-3 sm:py-3.5 border-2 border-gray-200 rounded-full bg-white text-gray-800 placeholder-gray-500 focus:outline-none focus:border-sky-400 transition-colors hover:border-sky-300 shadow-sm text-base dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400 dark:hover:border-sky-700"
                autoComplete="off"
              />
              {inputValue ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="tap-zone absolute inset-y-0 right-14 rounded-full"
                  aria-label="Limpar busca"
                >
                  <X className="h-5 w-5 text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200" />
                </button>
              ) : null}
              <button
                type="submit"
                className="tap-zone absolute top-1/2 right-2 h-11 w-11 -translate-y-1/2 rounded-full"
                aria-label="Buscar"
              >
                <div className="w-10 h-10 bg-sky-500 hover:bg-sky-600 rounded-full flex items-center justify-center transition-colors shadow-md">
                  <Search className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </button>
            </div>
          </form>

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
