import { useEffect, useState } from 'react';
import { Check, Palette, X } from 'lucide-react';

const PALETTES = [
  { id: 'sky', name: 'Sky', note: 'atual (referência)' },
  { id: 'azul-cobalto', name: 'Azul Cobalto', note: 'credibilidade' },
  { id: 'turquesa-mare', name: 'Turquesa Maré', note: 'Maceió / litoral' },
  { id: 'roxo-palco', name: 'Roxo Palco', note: 'shows / noite' },
  { id: 'coral-sunset', name: 'Coral Sunset', note: 'energia / festival' },
  { id: 'ambar-teatro', name: 'Âmbar Teatro', note: 'premium / cultural' },
  { id: 'magenta-neon', name: 'Magenta Neon', note: 'festa / jovem' },
  { id: 'terracota', name: 'Terracota', note: 'curadoria / editorial' },
  { id: 'verde-tropical', name: 'Verde Tropical', note: 'natural / diurno' },
  { id: 'grafite-lima', name: 'Grafite + Lima', note: 'minimal / conteúdo' },
  { id: 'dourado-classico', name: 'Dourado Clássico', note: 'premium / gala' },
] as const;

export function PaletteSwitcher() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>('coral-sunset');

  useEffect(() => {
    document.documentElement.dataset.palette = active;
  }, [active]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const apply = (id: string) => setActive(id);

  return (
    <div className="fixed bottom-4 right-4 z-50 print:hidden">
      {open && (
        <div
          role="dialog"
          aria-label="Escolher paleta de cores"
          className="mb-3 w-72 max-h-[70vh] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-2 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-sm font-semibold text-gray-800 dark:text-slate-100">
              Paleta de cores
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar"
              className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              data-palette={p.id}
              onClick={() => apply(p.id)}
              aria-pressed={active === p.id}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors ${
                active === p.id ? 'bg-gray-100 dark:bg-slate-800' : 'hover:bg-gray-50 dark:hover:bg-slate-800/60'
              }`}
            >
              {/* A prévia herda a escala desta paleta sem aplicá-la à página */}
              <span className="flex -space-x-1">
                <span className="h-6 w-6 rounded-full border-2 border-white bg-sky-500 dark:border-slate-900" />
                <span className="h-6 w-6 rounded-full border-2 border-white bg-sky-700 dark:border-slate-900" />
                <span className="h-6 w-6 rounded-full border-2 border-white bg-sky-100 dark:border-slate-900" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-800 dark:text-slate-100">
                  {p.name}
                </span>
                <span className="block truncate text-xs text-gray-500 dark:text-slate-400">
                  {p.note}
                </span>
              </span>
              {active === p.id && (
                <Check className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" />
              )}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-sky-500 text-white shadow-lg transition-colors hover:bg-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-950"
      >
        <Palette className="h-5 w-5" />
        <span className="sr-only">Alterar paleta de cores</span>
      </button>
    </div>
  );
}
