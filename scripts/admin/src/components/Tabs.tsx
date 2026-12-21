import { useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

export type TabMark = 'changed' | 'error' | null;

export interface TabItem<T extends string> {
  value: T;
  label: string;
  mark?: TabMark;
  content: ReactNode;
}

interface TabsProps<T extends string> {
  label: string;
  items: Array<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
}

const MARKS = {
  changed: { dot: 'bg-sky-600', text: ' (alterado)' },
  error: { dot: 'bg-red-600', text: ' (com erro)' },
};

/**
 * Abas com setas, Home e End. Todos os painéis ficam montados (só ocultos),
 * para que trocar de aba nunca perca o que foi digitado.
 */
export function Tabs<T extends string>({ label, items, value, onChange }: TabsProps<T>) {
  const baseId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => item.value === value);
    const next = {
      ArrowRight: (index + 1) % items.length,
      ArrowLeft: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(items[next].value);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="sticky top-0 z-10 flex border-b border-slate-200 bg-white px-2 sm:px-4"
      >
        {items.map((item) => {
          const selected = item.value === value;
          const mark = item.mark ? MARKS[item.mark] : null;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.value}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${item.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.value)}
              className={`relative inline-flex min-h-12 flex-auto items-center justify-center border-b-2 px-2 text-sm font-semibold -outline-offset-2 sm:flex-none sm:px-4 ${
                selected
                  ? 'border-rose-600 text-rose-800'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
              {mark ? (
                <>
                  <span
                    aria-hidden="true"
                    className={`absolute right-0.5 top-2 h-2 w-2 rounded-full sm:right-1.5 ${mark.dot}`}
                  />
                  <span className="sr-only">{mark.text}</span>
                </>
              ) : null}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div
          key={item.value}
          role="tabpanel"
          id={`${baseId}-panel-${item.value}`}
          aria-labelledby={`${baseId}-tab-${item.value}`}
          hidden={item.value !== value}
          className="px-4 py-5 sm:px-6"
        >
          {item.content}
        </div>
      ))}
    </>
  );
}
