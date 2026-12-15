import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

const container = document.getElementById('root')!;
const root = createRoot(container);
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);

function mount() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => root.render(app));
  });
}

// Home, eventos e coleções chegam com conteúdo pré-renderizado no HTML. Em
// conexões rápidas o React pode montar antes do primeiro paint e descartar
// esse conteúdo (inclusive o hero da home) sem que ele chegue a ser pintado.
// Se há uma imagem prioritária, espera o navegador confirmar que ela virou
// candidata a LCP antes de assumir o #root; um timeout curto evita travar a
// página se a imagem falhar ou o navegador não expor a API.
const heroImage = container.querySelector<HTMLImageElement>('img[fetchpriority="high"]');
const isPlaceholder = (heroImage?.currentSrc || heroImage?.src || '').endsWith('/images/placeholder.svg');
const supportsLcp =
  typeof PerformanceObserver !== 'undefined' &&
  PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint');

if (!container.firstElementChild) {
  root.render(app);
} else if (!heroImage || isPlaceholder || !supportsLcp) {
  mount();
} else {
  let started = false;
  let observer: PerformanceObserver | null = null;

  const start = () => {
    if (started) return;
    started = true;
    observer?.disconnect();
    window.clearTimeout(timeout);
    mount();
  };

  const timeout = window.setTimeout(start, 800);

  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if ((entry as PerformanceEntry & { element?: Element | null }).element === heroImage) {
          start();
          return;
        }
      }
    });
    observer.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    start();
  }

  // Antecipa a decodificação; o observer só libera a montagem depois do paint.
  heroImage.decode?.().catch(() => {});
}
