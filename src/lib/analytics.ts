/**
 * Medição de audiência (GA4) via gtag.js.
 *
 * O gtag.js é injetado no build quando VITE_GA4_ID está configurado
 * (ver vite.config.ts), junto com o Consent Mode v2. O page_view é explícito
 * por rota: o automático da carga inicial fica desligado com
 * `send_page_view: false`. Sem VITE_GA4_ID, tudo é no-op.
 */

import { ensureGtag } from './consentMode';

/** Measurement ID do GA4 configurado em VITE_GA4_ID (formato G-…). */
export function getMeasurementId(): string | undefined {
  const value = import.meta.env.VITE_GA4_ID as string | undefined;
  if (!value) return undefined;
  return /^G-[A-Z0-9]+$/i.test(value.trim()) ? value.trim() : undefined;
}

let lastPageViewKey: string | null = null;

/**
 * Envia page_view para o GA4. Chamado pelo usePageMeta depois de atualizar
 * título/canonical, o que garante page_title correto em cada rota da SPA
 * (inclusive nas rotas lazy e no 404).
 *
 * O envio acontece independentemente do consentimento: com analytics_storage
 * negado, o Google envia pings sem cookies (medição agregada).
 */
export function trackPageView(): void {
  const gtag = ensureGtag();
  if (!getMeasurementId() || !gtag) return;

  const params = {
    page_location: window.location.href,
    page_path: window.location.pathname + window.location.search,
    page_title: document.title,
  };

  // O StrictMode executa efeitos duas vezes em dev; evita envio duplicado
  // consecutivo do mesmo page_view.
  const key = `${params.page_location}|${params.page_title}`;
  if (key === lastPageViewKey) return;
  lastPageViewKey = key;

  gtag('event', 'page_view', params);
}

/** Eventos customizados: envia `gtag('event', nome, params)`. */
export function trackEvent(event: string, params: Record<string, unknown> = {}): void {
  const gtag = ensureGtag();
  if (!getMeasurementId() || !gtag) return;
  gtag('event', event, params);
}

/*
 * Patrocínios. `view_promotion`/`select_promotion` são eventos recomendados
 * do GA4: `promotion_id`, `promotion_name` e `creative_slot` já viram
 * dimensões nos relatórios, sem cadastro no painel. Nenhum parâmetro carrega
 * dado pessoal; o slug do evento é público.
 */

/** Onde o evento apareceu: carrossel da home, listas, relacionados. */
export type PromotionSlot = 'home_carousel' | 'list' | 'related';

/** Destino de um clique de saída na página do evento. */
export type OutboundLinkType = 'ticket' | 'source' | 'maps' | 'calendar';

interface TrackableEvent {
  slug: string;
  sponsorship?: { campaignId: string; sponsor: string };
}

const VIEWED_KEY = 'agenda:promotion-views';
const viewedThisSession = new Set<string>();

function storedViews(): string[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(VIEWED_KEY) ?? '[]');
    return Array.isArray(stored) ? (stored as string[]) : [];
  } catch {
    return [];
  }
}

function hasViewed(key: string): boolean {
  return viewedThisSession.has(key) || storedViews().includes(key);
}

function markViewed(key: string): void {
  viewedThisSession.add(key);
  try {
    // Soma ao que já está gravado: depois de um reload a memória começa vazia,
    // e gravar só ela faria impressões antigas serem contadas de novo.
    const views = new Set([...storedViews(), ...viewedThisSession]);
    sessionStorage.setItem(VIEWED_KEY, JSON.stringify([...views]));
  } catch {
    // Modo privado ou storage cheio: fica só a deduplicação em memória.
  }
}

function promotionParams(event: TrackableEvent, slot: PromotionSlot) {
  return {
    promotion_id: event.sponsorship!.campaignId,
    promotion_name: event.sponsorship!.sponsor,
    creative_slot: slot,
    event_slug: event.slug,
  };
}

/** Impressão de um evento patrocinado: uma vez por sessão por evento e slot. */
export function trackPromotionView(event: TrackableEvent, slot: PromotionSlot): void {
  if (!event.sponsorship) return;
  const key = `${event.sponsorship.campaignId}|${event.slug}|${slot}`;
  if (hasViewed(key)) return;
  markViewed(key);
  trackEvent('view_promotion', promotionParams(event, slot));
}

/** Clique em um evento patrocinado (card, carrossel). */
export function trackPromotionSelect(event: TrackableEvent, slot: PromotionSlot): void {
  if (!event.sponsorship) return;
  trackEvent('select_promotion', promotionParams(event, slot));
}

/**
 * Clique de saída na página do evento (ingresso, perfil de origem, mapa,
 * calendário). Vale para todos os eventos: os não patrocinados são a base de
 * comparação dos relatórios.
 */
export function trackOutbound(event: TrackableEvent, linkType: OutboundLinkType): void {
  trackEvent('outbound_click', {
    link_type: linkType,
    event_slug: event.slug,
    promotion_id: event.sponsorship?.campaignId ?? '(none)',
  });
}

/*
 * Banners próprios (ex.: Tábua de Marés). Eventos separados dos de patrocínio
 * para não entrar nos relatórios de campanha.
 */

/** Impressão de um banner próprio: uma vez por sessão por banner e slot. */
export function trackBannerView(bannerId: string, slot: string): void {
  const key = `banner|${bannerId}|${slot}`;
  if (hasViewed(key)) return;
  markViewed(key);
  trackEvent('banner_view', { banner_id: bannerId, creative_slot: slot });
}

/** Clique em um banner próprio. */
export function trackBannerClick(bannerId: string, slot: string): void {
  trackEvent('banner_click', { banner_id: bannerId, creative_slot: slot });
}
