import { useEffect } from 'react';
import { trackPageView } from '../lib/analytics';

interface PageMeta {
  title: string;
  description: string;
  /** URL canônica da rota. Sem valor, remove a canonical (ex.: 404). */
  canonical?: string;
  image?: string;
  type?: 'website' | 'article';
  robots?: string;
}

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  );

  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }

  element.setAttribute('content', content);
}

function setCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }

  element.setAttribute('href', href);
}

function removeCanonical() {
  document.head.querySelector('link[rel="canonical"]')?.remove();
}

/**
 * Mantém title/description/canonical/OG sincronizados com a rota atual.
 *
 * O HTML estático de cada página já traz as tags corretas para crawlers. Este
 * hook cobre a navegação SPA: sem ele, ao abrir um evento pela home, a aba e o
 * compartilhamento continuariam com os dados da home.
 */
export function usePageMeta({
  title,
  description,
  canonical,
  image,
  type = 'website',
  robots = 'index, follow, max-image-preview:large, max-snippet:-1',
}: PageMeta) {
  useEffect(() => {
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', type);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    setMeta('name', 'robots', robots);

    if (canonical) {
      setCanonical(canonical);
      setMeta('property', 'og:url', canonical);
    } else {
      removeCanonical();
    }

    if (image) {
      setMeta('property', 'og:image', image);
      setMeta('name', 'twitter:image', image);
    }

    // Medição (GA4): disparada depois do title/canonical corretos da rota,
    // para que o page_view leve o page_title certo. No-op sem VITE_GA4_ID.
    trackPageView();
  }, [title, description, canonical, image, type, robots]);
}
