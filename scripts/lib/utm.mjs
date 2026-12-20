/**
 * Links com UTM. Fonte única para o kit de divulgação e para as campanhas
 * patrocinadas: o GA4 atribui a sessão pela origem/mídia/campanha da URL.
 */

export const SPONSOR_CAMPAIGN_PREFIX = 'patrocinio-';

/**
 * Peça → origem/mídia. `destaque` não tem link: é o espaço dentro do próprio
 * site, medido por `view_promotion`/`select_promotion`.
 */
export const PLACEMENT_UTM = {
  post: { source: 'instagram', medium: 'post' },
  story: { source: 'instagram', medium: 'story' },
  bio: { source: 'instagram', medium: 'bio' },
  whatsapp: { source: 'whatsapp', medium: 'social' },
  qr: { source: 'qr', medium: 'impresso' },
};

/** Acrescenta utm_source/medium/campaign[/content] à URL, nessa ordem. */
export function buildUtmUrl(url, { source, medium, campaign, content } = {}) {
  if (!source || !medium || !campaign) {
    throw new Error('buildUtmUrl: source, medium e campaign são obrigatórios');
  }
  const target = new URL(url);
  target.searchParams.set('utm_source', source);
  target.searchParams.set('utm_medium', medium);
  target.searchParams.set('utm_campaign', campaign);
  if (content) target.searchParams.set('utm_content', content);
  return target.toString();
}

/** Valor de utm_campaign de uma campanha patrocinada. */
export function sponsorCampaignName(campaignId) {
  return `${SPONSOR_CAMPAIGN_PREFIX}${campaignId}`;
}

/**
 * Link de uma peça patrocinada para a página do evento. Devolve `null` para
 * peças sem link (ex.: `destaque`).
 */
export function sponsorEventUrl({ siteUrl, slug, campaignId, placement, content }) {
  const utm = PLACEMENT_UTM[placement];
  if (!utm) return null;
  const base = `${String(siteUrl).replace(/\/+$/, '')}/evento/${slug}/`;
  return buildUtmUrl(base, {
    ...utm,
    campaign: sponsorCampaignName(campaignId),
    content: content || placement,
  });
}
