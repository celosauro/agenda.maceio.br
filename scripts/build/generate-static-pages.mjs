/**
 * Gera, depois do `vite build`:
 *  - a imagem de compartilhamento da home e uma imagem por evento;
 *  - uma página HTML estática por evento em dist/evento/<slug>/index.html
 *    (HTTP 200, título/description/canonical/OG/JSON-LD próprios e conteúdo
 *    pré-renderizado para crawlers);
 *  - dist/sitemap.xml com home, eventos e páginas institucionais;
 *  - dist/ads.txt quando VITE_ADSENSE_CLIENT está configurado.
 *
 * O HTML usa o dist/index.html do Vite como base para manter os assets com hash.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildEventMetaDescription,
  buildEventMetaTitle,
  buildEvents,
  CATEGORY_LABELS,
  escapeHtml,
  escapeXml,
  eventTime,
  formatDate,
  formatMetaDate,
  generateEventSlug,
  hasMadrugadaExtension,
  isMadrugada,
  isUpcomingDate,
  parseLocalDate,
  priceLabel,
  slugify,
  todayISO,
  truncate,
} from '../lib/events.mjs';
import { isAdEligibleEvent, isExpiredEvent } from '../lib/content-policy.mjs';
import { buildVenues, resolveVenue, resolveVenueSlug } from '../lib/venues.mjs';
import {
  generateEventShareImage,
  generateHomeShareImage,
  pruneShareCache,
} from './generate-share-images.mjs';
import { isWeekendDate, selectWeekendHighlights } from '../lib/highlights.mjs';
import { sponsoredFirst } from '../lib/sponsorship.mjs';
import {
  isResponsiveImage,
  readImageSize,
  responsivePreloadHref,
  responsiveSrcSet,
  responsiveVariantPath,
} from '../lib/images.mjs';
import { DANCE_FAMILIES, DANCE_STYLES } from '../lib/dance-styles.js';
import {
  danceGenreBlock,
  danceHubBlock,
  dancePageKeys,
  genreDanceBlock,
} from '../lib/genre-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
const LANDING_PAGES = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/landing-pages.json'), 'utf8'),
);
const GUIDES_DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/guides.json'), 'utf8'),
);
// Última alteração editorial de cada página estática de public/. O lastmod do
// sitemap sai daqui, e não da data do build, para o Google confiar no valor.
const STATIC_PAGE_LASTMOD = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/static-pages.json'), 'utf8'),
);
const CATEGORY_PATHS = new Map(
  LANDING_PAGES.categories.map((page) => [page.key, page.path]),
);
const CATEGORY_PAGES = new Map(
  LANDING_PAGES.categories.map((page) => [page.key, page]),
);
const DATE_PATHS = new Map(LANDING_PAGES.dates.map((page) => [page.key, page.path]));

/**
 * Rótulo de categoria usado em links internos e breadcrumbs. Sai de
 * landing-pages.json para o link apontar para a mesma página com a âncora que
 * descreve a intenção de busca ("Shows em Maceió", não "Show").
 */
function categoryLabel(key) {
  const page = CATEGORY_PAGES.get(key);
  return page?.shortLabel || page?.h1 || CATEGORY_LABELS[key] || key;
}

// Carrega .env antes de resolver SITE_URL: o build local e o CI devem usar a
// mesma URL nos cards, no canonical e no sitemap.
loadEnvFiles();

const SITE_URL = (process.env.SITE_URL || 'https://agenda.maceio.br').replace(/\/+$/, '');
const TODAY = todayISO();

function loadEnvFiles() {
  for (const name of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;

    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const match = trimmed.match(/^([\w.-]+)\s*=\s*(.*)?$/);
      if (!match) continue;

      const key = match[1];
      let value = (match[2] || '').trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

function replaceTag(html, pattern, replacement) {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

/** Adianta o download da imagem provável de LCP (home e detalhe). */
function injectImagePreload(html, image, sizes = null) {
  if (!image) return html;

  // Flyer de evento: preload responsivo em WebP. O `href` é o fallback para
  // navegadores sem suporte a `imagesrcset`; o tipo WebP evita baixar a
  // variante em navegadores antigos, que descobrem a imagem pelo <picture>.
  if (sizes && isResponsiveImage(image)) {
    return html.replace(
      '</head>',
      `  <link rel="preload" as="image" type="image/webp" href="${escapeHtml(responsivePreloadHref(image))}" imagesrcset="${escapeHtml(responsiveSrcSet(image))}" imagesizes="${escapeHtml(sizes)}" fetchpriority="high" />\n  </head>`,
    );
  }

  return html.replace(
    '</head>',
    `  <link rel="preload" as="image" href="${escapeHtml(image)}" fetchpriority="high" />\n  </head>`,
  );
}

/** Largura que o flyer ocupa no conteúdo pré-renderizado do evento. */
const EVENT_IMAGE_SIZES = '(min-width: 600px) 560px, calc(100vw - 40px)';
/** Moldura fixa do flyer, espelho de `FLYER_FRAME_RATIO` em src/components/FlyerFrame.tsx. */
const FLYER_FRAME_RATIO = '4 / 5';
/** Largura do slide ativo do carrossel da home (mesma referência da SPA). */
const HOME_HERO_SIZES = '(min-width: 640px) 360px, 248px';

/**
 * Adianta o chunk lazy da rota. Sem isso, o navegador só descobre o import
 * dinâmico depois de baixar e executar o bundle de entrada; com o modulepreload
 * o download começa em paralelo ao da entrada.
 */
function injectModulePreload(html, prefixes) {
  const assetsDir = path.join(DIST, 'assets');
  if (!fs.existsSync(assetsDir)) return html;

  const assets = fs.readdirSync(assetsDir);
  const links = prefixes
    .map((prefix) => assets.find((file) => file.startsWith(`${prefix}-`) && file.endsWith('.js')))
    .filter(Boolean)
    .map((file) => `<link rel="modulepreload" crossorigin href="/assets/${file}" />`)
    .join('\n  ');

  return links ? html.replace('</head>', `  ${links}\n  </head>`) : html;
}

/** Proporção 3:4 usada quando a imagem não pode ser lida do dist. */
const FALLBACK_FLYER_SIZE = { width: 800, height: 1067 };
const flyerSizeCache = new Map();

/**
 * Dimensões reais do flyer já otimizado em dist/ (o build roda depois de
 * optimize-images.mjs). Os flyers vêm em proporções diferentes (quadrado,
 * 4:5, 9:16); o `width`/`height` do `<img>` precisa da proporção real para o
 * navegador reservar o espaço certo antes de baixar a imagem.
 */
function flyerSize(src) {
  if (flyerSizeCache.has(src)) return flyerSizeCache.get(src);

  let size = null;
  if (typeof src === 'string' && src.startsWith('/') && !src.includes('..')) {
    try {
      size = readImageSize(fs.readFileSync(path.join(DIST, src)));
    } catch {
      size = null;
    }
  }
  const result = size?.width && size?.height ? size : FALLBACK_FLYER_SIZE;
  flyerSizeCache.set(src, result);
  return result;
}

/**
 * <picture> responsivo para o HTML estático. O fallback é o JPEG otimizado e o
 * `srcset` WebP usa as variantes geradas por optimize-images.mjs.
 */
function renderResponsivePicture({
  src,
  alt,
  sizes,
  width,
  height,
  className = '',
  style = '',
  pictureStyle = 'display:block',
  priority = false,
}) {
  const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${width}" height="${height}"${
    priority
      ? ' loading="eager" fetchpriority="high" decoding="sync"'
      : ' decoding="async"'
  }${className ? ` class="${className}"` : ''}${style ? ` style="${style}"` : ''} />`;

  if (!isResponsiveImage(src)) return img;

  return `<picture style="${pictureStyle}"><source type="image/webp" srcset="${escapeHtml(responsiveSrcSet(src))}" sizes="${escapeHtml(sizes)}" />${img}</picture>`;
}

/**
 * Atualiza todas as metatags de imagem (OG + Twitter) em uma página.
 * A imagem gerada é sempre 1200×630 JPEG; o alt recebe contexto do evento.
 */
function applyShareMeta(html, share, altText) {
  const image = escapeHtml(share.absoluteUrl);
  const alt = escapeHtml(altText);
  const width = share.width || 1200;
  const height = share.height || 630;

  const replacements = [
    [
      /<meta\s+property="og:image"[^>]*>/i,
      `<meta property="og:image" content="${image}" />`,
    ],
    [
      /<meta\s+property="og:image:width"[^>]*>/i,
      `<meta property="og:image:width" content="${width}" />`,
    ],
    [
      /<meta\s+property="og:image:height"[^>]*>/i,
      `<meta property="og:image:height" content="${height}" />`,
    ],
    [
      /<meta\s+property="og:image:type"[^>]*>/i,
      '<meta property="og:image:type" content="image/jpeg" />',
    ],
    [
      /<meta\s+property="og:image:alt"[^>]*>/i,
      `<meta property="og:image:alt" content="${alt}" />`,
    ],
    [
      /<meta\s+name="twitter:image"[^>]*>/i,
      `<meta name="twitter:image" content="${image}" />`,
    ],
    [
      /<meta\s+name="twitter:image:alt"[^>]*>/i,
      `<meta name="twitter:image:alt" content="${alt}" />`,
    ],
  ];

  return replacements.reduce(
    (result, [pattern, replacement]) => replaceTag(result, pattern, replacement),
    html,
  );
}

/**
 * Nome canônico do local para exibição. Mantém a mesma identidade usada pelos
 * agrupamentos e páginas de local (ex.: "Rex Jazz Bar novasraizes_" → REX BAR).
 */
function eventVenueName(event) {
  return resolveVenue(event)?.name ?? event.location;
}

function renderEventContent(
  event,
  canonical,
  image,
  { isPast = false, related = [], venuePath = null } = {},
) {
  const category = categoryLabel(event.category);
  const categoryPath = CATEGORY_PATHS.get(event.category) || '/eventos/';
  const venueName = eventVenueName(event);
  const locationHtml = venuePath
    ? `<a href="${escapeHtml(venuePath)}" style="color:#0369a1;text-decoration:none">${escapeHtml(venueName)}</a>`
    : escapeHtml(venueName);
  const time = eventTime(event);
  const isShareImage = image.startsWith('/share/');
  const { width: imageWidth, height: imageHeight } = isShareImage
    ? { width: 1200, height: 630 }
    : flyerSize(image);
  const source = event.sourceUsername
    ? `@${event.sourceUsername}`
    : event.source === 'instagram'
      ? 'Instagram'
      : null;

  const picture = renderResponsivePicture({
    src: image,
    alt: `Imagem do evento ${event.title}`,
    sizes: EVENT_IMAGE_SIZES,
    width: imageWidth,
    height: imageHeight,
    style: isShareImage
      ? 'display:block;max-width:100%;height:auto;border-radius:16px;margin-bottom:24px'
      : 'position:relative;display:block;width:100%;height:100%;object-fit:contain',
    pictureStyle: isShareImage ? 'display:block' : 'display:block;width:100%;height:100%',
    priority: true,
  });
  // Flyer na mesma moldura 4:5 da SPA: imagem inteira e sobras preenchidas pela
  // própria imagem desfocada (decorativa, fora da árvore de acessibilidade).
  const backdrop = responsiveVariantPath(image, 320) || image;
  const imageMarkup = isShareImage
    ? picture
    : `<div data-event-image-frame style="position:relative;width:100%;max-width:560px;aspect-ratio:${FLYER_FRAME_RATIO};overflow:hidden;border-radius:16px;margin-bottom:24px;background:linear-gradient(135deg,#e0f2fe,#f0f9ff)"><div aria-hidden="true" style="position:absolute;inset:-10%;background:url(&quot;${escapeHtml(backdrop)}&quot;) center/cover no-repeat;filter:blur(40px) brightness(.9) saturate(1.25)"></div>${picture}</div>`;

  const bullets = [
    `<p style="margin:0 0 8px"><strong>Quando:</strong> ${escapeHtml(formatDate(event.date))}${time ? `, às ${escapeHtml(time)}` : ''}</p>`,
    `<p style="margin:0 0 8px"><strong>Onde:</strong> ${locationHtml}${event.address ? ` — ${escapeHtml(event.address)}` : ''}</p>`,
    `<p style="margin:0 0 8px"><strong>Valor:</strong> ${escapeHtml(priceLabel(event))}</p>`,
  ].join('');

  // Transparência publicitária: mesmo selo da SPA (SponsoredBadge).
  const sponsoredBadge = event.sponsorship
    ? `  <p style="margin:0 0 8px"><span style="display:inline-block;padding:2px 10px;border:1px solid #fcd34d;border-radius:999px;background:#fffbeb;color:#78350f;font-size:0.8rem;font-weight:600">Patrocinado</span></p>`
    : '';

  const pastNotice = isPast
    ? `<div style="margin:0 0 20px;padding:12px 16px;border:1px solid #fed7aa;border-radius:12px;background:#fff7ed;color:#9a3412"><strong>Evento encerrado.</strong> Este evento já aconteceu. <a href="/" style="color:#9a3412;text-decoration:underline">Veja os próximos eventos em Maceió</a>.</div>`
    : '';

  const editorial = event.editorial
    ? `<h2 style="margin:28px 0 8px;font-size:1.25rem">Curadoria Agenda Maceió</h2><p style="margin:0;white-space:pre-line">${escapeHtml(event.editorial)}</p>`
    : '';

  const sourceBlock = source
    ? `<p style="margin:24px 0 0;font-size:0.85rem;color:#64748b">${
        event.descriptionEditorial
          ? `Resumo elaborado pela curadoria da Agenda Maceió a partir da divulgação original. Fonte: ${
              event.sourceUrl
                ? `<a href="${escapeHtml(event.sourceUrl)}" rel="noopener noreferrer">${escapeHtml(source)}</a>`
                : escapeHtml(source)
            }.`
          : `Fonte: ${
              event.sourceUrl
                ? `<a href="${escapeHtml(event.sourceUrl)}" rel="noopener noreferrer">${escapeHtml(source)}</a>`
                : escapeHtml(source)
            }.`
      } Solicitações de correção ou remoção podem ser feitas em <a href="/contact.html">Contato</a>.</p>`
    : '';

  const relatedBlock =
    related.length > 0
      ? `<h2 style="margin:28px 0 8px;font-size:1.25rem">Veja também</h2>
  <ul style="margin:0;padding:0;list-style:none">${related
    .map((item) => {
      const slug = generateEventSlug(item.date, item.title);
      return `<li style="padding:10px 0;border-bottom:1px solid #e2e8f0"><a href="/evento/${escapeHtml(slug)}/" style="color:#0369a1;font-weight:600;text-decoration:none">${escapeHtml(item.title)}</a><br><span style="color:#64748b;font-size:0.85rem">${escapeHtml(formatDate(item.date))} · ${escapeHtml(eventVenueName(item))}</span></li>`;
    })
    .join('')}</ul>`
      : '';

  return `<div style="max-width:900px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.65">
  <p style="margin:0 0 20px"><a href="/" style="color:#0369a1;text-decoration:none;font-weight:600">← Voltar para a agenda</a></p>
  <nav aria-label="Breadcrumb" style="margin:0 0 12px;font-size:0.85rem;color:#64748b"><a href="/" style="color:#0369a1;text-decoration:none">Eventos em Maceió</a> › <a href="${escapeHtml(categoryPath)}" style="color:#0369a1;text-decoration:none">${escapeHtml(category)}</a></nav>
${sponsoredBadge}
  <h1 style="margin:0 0 16px;font-size:2rem;line-height:1.2">${escapeHtml(event.title)}</h1>
  ${pastNotice}
  ${imageMarkup}
  ${bullets}
  ${editorial}
  <h2 style="margin:28px 0 8px;font-size:1.25rem">Sobre o evento</h2>
  <p style="margin:0;white-space:pre-line">${escapeHtml(event.description)}</p>
  ${sourceBlock}
  ${relatedBlock}
  <p style="margin:32px 0 0"><a href="/eventos/" style="color:#0369a1;font-weight:600">Ver mais eventos em Maceió</a> · <a href="${escapeHtml(canonical)}" style="color:#0369a1;font-weight:600">Link permanente deste evento</a></p>
</div>`;
}

/**
 * O Google espera PostalAddress no rich result de Event, não uma string solta.
 * A base atual só tem `location` e `address`; separamos o que é rua do que é
 * cidade/UF sem inventar dados que não existem.
 */
function buildPostalAddress(event) {
  const raw = String(event.address || '')
    .replace(/\s+/g, ' ')
    .trim();

  const cityOnly =
    /^macei[oó](\s*[-–—,]\s*(al|alagoas))?(\s*[-–—,]\s*(brasil|brazil))?$/i.test(raw) ||
    /^macei[oó],?\s*(alagoas|al|brazil|brasil)$/i.test(raw);

  const streetAddress =
    raw && !cityOnly
      ? raw.replace(/\s*[-–—]\s*macei[oó]\s*[-–—]\s*al\s*$/i, '').trim()
      : '';

  return {
    '@type': 'PostalAddress',
    ...(streetAddress ? { streetAddress } : {}),
    addressLocality: 'Maceió',
    addressRegion: 'AL',
    addressCountry: 'BR',
  };
}

function buildEventJsonLd(event, canonical, share, venuePath = null) {
  const time = eventTime(event);
  const dateOnly = event.date.slice(0, 10);
  // Sem horário confirmado, uma data pura é mais honesta que 00:00.
  const startDate = time ? `${dateOnly}T${time}:00-03:00` : dateOnly;

  const images = [];
  if (event.thumbnail) images.push(`${SITE_URL}${event.thumbnail}`);
  images.push(share.absoluteUrl);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    description: event.editorial || event.description,
    url: canonical,
    image: images,
    inLanguage: 'pt-BR',
    location: {
      '@type': 'Place',
      name: eventVenueName(event),
      ...(venuePath ? { url: `${SITE_URL}${venuePath}` } : {}),
      address: buildPostalAddress(event),
    },
  };

  // Preço desconhecido/“Consulte” não pode virar Offer de R$ 0: isso gera
  // informação enganosa no rich result. Só publicamos oferta com preço real.
  if (!event.priceNote && event.price !== null && event.price !== undefined) {
    jsonLd.offers = {
      '@type': 'Offer',
      price: event.price,
      priceCurrency: 'BRL',
      availability: 'https://schema.org/InStock',
      url: canonical,
    };
    if (event.price === 0) jsonLd.isAccessibleForFree = true;
  }

  return JSON.stringify(jsonLd).replace(/</g, '\\u003c');
}

function buildBreadcrumbJsonLd(event, canonical) {
  // Home > Categoria > Evento: a categoria é a página-âncora do termo de busca
  // (ex.: /categorias/shows/ para "shows em Maceió") e precisa aparecer na
  // trilha, não só o nome do evento.
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Eventos em Maceió',
        item: `${SITE_URL}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: categoryLabel(event.category),
        item: `${SITE_URL}${CATEGORY_PATHS.get(event.category) || '/eventos/'}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: event.title,
        item: canonical,
      },
    ],
  }).replace(/</g, '\\u003c');
}

function removeJsonLdByType(html, type) {
  return html.replace(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi,
    (block, json) => {
      try {
        return JSON.parse(json)['@type'] === type ? '' : block;
      } catch {
        return block;
      }
    },
  );
}

async function generateEventPages(events, baseHtml) {
  const eventDir = path.join(DIST, 'evento');
  fs.mkdirSync(eventDir, { recursive: true });

  const usedSlugs = new Set();
  const generated = [];
  // Páginas de local publicadas (2+ eventos futuros). O mesmo mapa serve
  // para o link de endereço na página do evento.
  const venuePaths = new Map(
    buildVenues(events.filter((candidate) => isUpcomingDate(candidate, TODAY)))
      .filter((venue) => venue.hasPage && venue.path)
      .map((venue) => [venue.slug, venue.path]),
  );

  for (const event of events) {
    const slug = generateEventSlug(event.date, event.title);

    if (usedSlugs.has(slug)) {
      console.warn(`  ⚠️ Slug duplicado ignorado: ${slug}`);
      continue;
    }
    usedSlugs.add(slug);

    // Encerrado há mais de uma semana: a página vira redirect para o local ou a
    // categoria, para o site não acumular conteúdo vencido e o link antigo
    // continuar funcionando.
    if (isExpiredEvent(event, TODAY)) {
      writeRedirect(
        path.join(eventDir, slug),
        venuePathForEvent(event, venuePaths) ||
          CATEGORY_PATHS.get(event.category) ||
          '/eventos/',
        'Este evento já aconteceu.',
      );
      continue;
    }

    // O GitHub Pages serve /evento/<slug>/ (diretório com index.html).
    // Canonical, sitemap e links internos precisam usar a mesma URL final.
    const canonical = `${SITE_URL}/evento/${slug}/`;
    const venueName = eventVenueName(event);
    // Título e description levam cidade + data: é o que diferencia a página de
    // um post genérico do Instagram e casa com "shows em Maceió <mês>".
    const title = buildEventMetaTitle(event);
    const description = buildEventMetaDescription(event, venueName);
    const share = await generateEventShareImage(event, { root: ROOT, siteUrl: SITE_URL });
    const time = eventTime(event);
    const shareAlt = truncate(
      `${event.title} — ${formatDate(event.date)}${time ? `, às ${time}` : ''} — ${eventVenueName(event)}`,
      200,
    );
    const pageImage = event.thumbnail && !share.fallback ? event.thumbnail : share.url;
    const isPast = !isUpcomingDate(event, TODAY);
    const indexable = isAdEligibleEvent(event, isPast);
    const eventVenueSlug = resolveVenueSlug(event);
    const related = events
      .filter(
        (candidate) =>
          candidate.id !== event.id &&
          isUpcomingDate(candidate, TODAY) &&
          (candidate.category === event.category ||
            (eventVenueSlug && resolveVenueSlug(candidate) === eventVenueSlug)),
      )
      .sort((a, b) => {
        const scoreA =
          (eventVenueSlug && resolveVenueSlug(a) === eventVenueSlug ? 2 : 0) +
          (a.category === event.category ? 1 : 0);
        const scoreB =
          (eventVenueSlug && resolveVenueSlug(b) === eventVenueSlug ? 2 : 0) +
          (b.category === event.category ? 1 : 0);
        return scoreB - scoreA || a.date.localeCompare(b.date);
      })
      .slice(0, 3);
    const venuePath = venuePathForEvent(event, venuePaths);
    const content = renderEventContent(event, canonical, pageImage, {
      isPast,
      related,
      venuePath,
    });
    // Evento passado não deve disputar rich result nem aparecer como
    // “EventScheduled”; a página continua útil para quem chega por link.
    const jsonLd = isPast ? null : buildEventJsonLd(event, canonical, share, venuePath);
    const breadcrumbJsonLd = buildBreadcrumbJsonLd(event, canonical);

    let html = baseHtml;
    html = applyShareMeta(html, share, shareAlt);
    // WebApplication não descreve uma página de evento; mantemos apenas os
    // schemas de site/organização e o Event/Breadcrumb específicos.
    html = removeJsonLdByType(html, 'WebApplication');
    html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
    html = replaceTag(
      html,
      /<meta\s+name="description"[^>]*>/i,
      `<meta name="description" content="${escapeHtml(description)}" />`,
    );
    html = replaceTag(
      html,
      /<link\s+rel="canonical"[^>]*>/i,
      `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+name="robots"[^>]*>/i,
      `<meta name="robots" content="${
        indexable
          ? 'index, follow, max-image-preview:large, max-snippet:-1'
          : 'noindex, follow'
      }" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+property="og:type"[^>]*>/i,
      '<meta property="og:type" content="article" />',
    );
    html = replaceTag(
      html,
      /<meta\s+property="og:url"[^>]*>/i,
      `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+property="og:title"[^>]*>/i,
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+name="twitter:title"[^>]*>/i,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+name="twitter:description"[^>]*>/i,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    );
    html = injectImagePreload(html, event.thumbnail || null, EVENT_IMAGE_SIZES);
    html = injectModulePreload(html, ['EventDetailsPage', 'EventCard']);

    if (html.includes('</head>')) {
      const structuredData = [
        jsonLd
          ? `<script type="application/ld+json">${jsonLd}</script>`
          : '',
        `<script type="application/ld+json">${breadcrumbJsonLd}</script>`,
      ]
        .filter(Boolean)
        .join('\n  ');

      html = html.replace('</head>', `  ${structuredData}\n  </head>`);
    }

    if (/<div id="root"><\/div>/.test(html)) {
      html = html.replace(/<div id="root"><\/div>/, `<div id="root">${content}</div>`);
    } else {
      html = html.replace('<div id="root">', `<div id="root">${content}`);
    }

    // O conteúdo do evento já está pré-renderizado; o noscript genérico da
    // home criaria um segundo H1 e texto sem relação com a página.
    html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, '');

    const pageDir = path.join(eventDir, slug);
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'index.html'), html, 'utf8');
    generated.push({ slug, date: event.date.slice(0, 10), share, indexable });
  }

  return generated;
}

/**
 * Pré-renderiza a home com os próximos eventos e links internos. Crawlers que
 * não executam JavaScript (e o primeiro paint) passam a ver conteúdo real em
 * vez de uma `div#root` vazia. O React substitui o bloco ao montar.
 */
function renderHomeContent(events, hero = null) {
  const upcoming = events.filter((event) => isUpcomingDate(event, TODAY));
  // Mesma ordem da listagem da SPA: patrocinados vigentes primeiro.
  const highlights = sponsoredFirst(upcoming, TODAY).slice(0, 12);

  const categoryLinks = LANDING_PAGES.categories
    .map(
      (page) =>
        `<a href="${escapeHtml(page.path)}" style="color:#0369a1;text-decoration:none">${escapeHtml(page.shortLabel || page.h1)}</a>`,
    )
    .join(' · ');

  const guideLinks = GUIDES_DATA.guides
    .map(
      (guide) =>
        `<a href="/guias/${escapeHtml(guide.slug)}/" style="color:#0369a1;text-decoration:none">${escapeHtml(guide.title)}</a>`,
    )
    .join(' · ');

  const eventItems = highlights
    .map((event) => {
      const slug = generateEventSlug(event.date, event.title);
      const time = eventTime(event);
      return `<li style="padding:14px 0;border-bottom:1px solid #e2e8f0">
        <a href="/evento/${escapeHtml(slug)}/" style="color:#0f172a;text-decoration:none;font-weight:700">${escapeHtml(event.title)}</a>
        <p style="margin:4px 0 0;color:#475569;font-size:0.9rem">${event.sponsorship ? '<strong>Patrocinado</strong> · ' : ''}${escapeHtml(formatDate(event.date))}${time ? `, às ${escapeHtml(time)}` : ''} · ${escapeHtml(eventVenueName(event))} · ${escapeHtml(priceLabel(event))}</p>
      </li>`;
    })
    .join('');

  // Flyer do primeiro destaque do fim de semana: é o slide ativo do carrossel
  // e o candidato a LCP da home. Fica no HTML inicial para o navegador pintar
  // antes de o React montar; o carrossel substitui o bloco ao hidratar.
  //
  // O quadro ocupa a largura toda com `object-fit: contain`: o flyer aparece
  // no mesmo tamanho do slide ativo, mas o elemento de imagem já nasce com a
  // maior área possível. Sem isso, o slide do React (que cresce ao ler a
  // proporção real) vira um novo candidato a LCP depois da montagem.
  const heroMarkup =
    hero?.thumbnail
      ? `<div style="height:331px;margin:0 0 24px">${renderResponsivePicture(
          {
            src: hero.thumbnail,
            alt: `Flyer — ${hero.title}`,
            sizes: HOME_HERO_SIZES,
            ...flyerSize(hero.thumbnail),
            style: 'display:block;width:100%;height:100%;object-fit:contain;border-radius:16px',
            pictureStyle: 'display:block;width:100%;height:100%',
            priority: true,
          },
        )}</div>`
      : '';

  return `<div style="max-width:1100px;margin:0 auto;padding:24px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.6">
  <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:20px;border-bottom:1px solid #e2e8f0">
    <a href="/" style="color:#e11d48;text-decoration:none;font-weight:800;font-size:1.2rem">Agenda Maceió</a>
    <a href="${escapeHtml(DATE_PATHS.get('all') || '/eventos/')}" style="color:#0369a1;text-decoration:none;font-size:0.9rem">Ver todos os eventos</a>
  </header>
  <main style="padding:32px 0">
    <h1 style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">Eventos em Maceió</h1>
    ${heroMarkup}
    <nav aria-label="Categorias de eventos" style="margin:0 0 8px;font-size:0.95rem"><strong>Categorias:</strong> ${categoryLinks}</nav>
    <p style="margin:0 0 8px;font-size:0.95rem"><strong>Atalhos:</strong> <a href="${escapeHtml(DATE_PATHS.get('today') || '/eventos-hoje/')}" style="color:#0369a1">Eventos de hoje</a> · <a href="${escapeHtml(DATE_PATHS.get('weekend') || '/eventos/fim-de-semana/')}" style="color:#0369a1">Fim de semana</a> · <a href="${escapeHtml(DATE_PATHS.get('next-days') || '/eventos/proximos-7-dias/')}" style="color:#0369a1">Próximos 7 dias</a> · <a href="${escapeHtml(DATE_PATHS.get('all') || '/eventos/')}" style="color:#0369a1">Todos os eventos</a></p>
    <p style="margin:0 0 28px;font-size:0.95rem"><strong>Guias:</strong> ${guideLinks}</p>
    <h2 style="margin:0 0 8px;font-size:1.35rem">Próximos eventos em Maceió</h2>
    ${
      eventItems
        ? `<ul style="list-style:none;margin:0;padding:0">${eventItems}</ul>`
        : '<p>Nenhum evento cadastrado no momento. Volte em breve!</p>'
    }
    <p style="margin:24px 0 0"><a href="${escapeHtml(DATE_PATHS.get('all') || '/eventos/')}" style="color:#0369a1;font-weight:600">Ver todos os eventos em Maceió</a></p>
  </main>
  <footer style="padding-top:20px;border-top:1px solid #e2e8f0;color:#64748b;font-size:0.85rem">
    <p style="margin:0 0 8px">Conectando você aos melhores eventos de entretenimento e cultura da capital alagoana: shows, teatro, festivais, stand-up, exposições e muito mais. Encontre o próximo evento e veja horário, local e como chegar.</p>
    <p style="margin:0">Agenda Maceió · <a href="/about.html" style="color:#0369a1">Sobre</a> · <a href="/contact.html" style="color:#0369a1">Contato</a> · <a href="/privacy-policy.html" style="color:#0369a1">Privacidade</a></p>
  </footer>
</div>`;
}

function buildHomeJsonLd(events) {
  const upcoming = events.filter((event) => isUpcomingDate(event, TODAY));
  const items = sponsoredFirst(upcoming, TODAY).slice(0, 12).map((event, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    url: `${SITE_URL}/evento/${generateEventSlug(event.date, event.title)}/`,
    name: event.title,
  }));

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Eventos em Maceió',
    url: `${SITE_URL}/`,
    description:
      'Agenda cultural de Maceió com shows, teatro, festivais, stand-up, exposições, cinema, dança e barzinhos.',
    inLanguage: 'pt-BR',
    // A agenda é re-derivada a cada build (coleta diária do Instagram).
    dateModified: TODAY,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: items,
    },
  }).replace(/</g, '\\u003c');
}

function injectHomeContent(baseHtml, events) {
  // A home pré-renderizada substitui o fallback <noscript> genérico: manter os
  // dois criaria dois H1s e conteúdo duplicado no HTML inicial.
  let html = baseHtml.replace(/<noscript>[\s\S]*?<\/noscript>/, '');
  // O hero precisa ser o mesmo slide ativo do carrossel (destaques do fim de
  // semana), não o primeiro evento futuro qualquer: o preload errado baixava
  // uma imagem que nunca era o LCP.
  const hero = selectWeekendHighlights(events)[0] ?? events.find((event) => isUpcomingDate(event, TODAY));
  const content = renderHomeContent(events, hero);
  html = injectImagePreload(html, hero?.thumbnail || null, HOME_HERO_SIZES);
  html = injectModulePreload(html, ['HomePage', 'EventCard']);

  if (/<div id="root"><\/div>/.test(html)) {
    html = html.replace(/<div id="root"><\/div>/, `<div id="root">${content}</div>`);
  } else {
    html = html.replace('<div id="root">', `<div id="root">${content}`);
  }

  if (html.includes('</head>')) {
    html = html.replace(
      '</head>',
      `  <script type="application/ld+json">${buildHomeJsonLd(events)}</script>\n  </head>`,
    );
  }

  return html;
}

function datePart(value) {
  return String(value || '').slice(0, 10);
}

function addDaysISO(dateISO, days) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function venuePathForEvent(event, venuePaths) {
  const identity = resolveVenue(event);
  return identity ? (venuePaths.get(identity.slug) ?? null) : null;
}

function filterEventsForCollection(events, pageKey, kind) {
  const upcoming = events.filter((event) => isUpcomingDate(event, TODAY));

  if (kind === 'category') {
    return upcoming.filter((event) => event.category === pageKey);
  }

  switch (pageKey) {
    case 'today':
      return upcoming.filter(
        (event) =>
          datePart(event.date) === TODAY ||
          (isMadrugada() &&
            datePart(event.date) === addDaysISO(TODAY, -1) &&
            hasMadrugadaExtension(event)),
      );
    case 'weekend':
      return upcoming.filter((event) => isWeekendDate(event.date));
    case 'next-days':
      return upcoming.filter((event) => datePart(event.date) <= addDaysISO(TODAY, 6));
    default:
      return upcoming;
  }
}

function renderCollectionContent({
  h1,
  intro,
  events,
  address,
  instagram = null,
  danceLinks = [],
  relatedLinks = null,
  listHeading = null,
  updated = null,
}) {
  const eventItems = events
    .map((event) => {
      const slug = generateEventSlug(event.date, event.title);
      const time = eventTime(event);
      return `<li style="padding:14px 0;border-bottom:1px solid #e2e8f0">
        <a href="/evento/${escapeHtml(slug)}/" style="color:#0f172a;text-decoration:none;font-weight:700">${escapeHtml(event.title)}</a>
        <p style="margin:4px 0 0;color:#475569;font-size:0.9rem">${escapeHtml(formatDate(event.date))}${time ? `, às ${escapeHtml(time)}` : ''} · ${escapeHtml(eventVenueName(event))} · ${escapeHtml(priceLabel(event))}</p>
      </li>`;
    })
    .join('');

  const categoryLinks = LANDING_PAGES.categories
    .map(
      (page) =>
        `<a href="${escapeHtml(page.path)}" style="color:#0369a1;text-decoration:none">${escapeHtml(page.h1)}</a>`,
    )
    .join(' · ');

  const dateLinks = LANDING_PAGES.dates
    .map(
      (page) =>
        `<a href="${escapeHtml(page.path)}" style="color:#0369a1;text-decoration:none">${escapeHtml(page.shortLabel || page.h1)}</a>`,
    )
    .join(' · ');

  const danceNav = danceLinks.length
    ? `<nav aria-label="Estilos de dança" style="margin:0 0 28px;font-size:0.95rem"><strong>Estilos de dança:</strong> ${danceLinks
        .map(
          (item) =>
            `<a href="${escapeHtml(item.path)}" style="color:#a21caf;text-decoration:none">${escapeHtml(item.label)}</a>`,
        )
        .join(' · ')}</nav>`
    : '';

  const relatedAside =
    relatedLinks && relatedLinks.links.length
      ? `<aside aria-label="Veja também" style="margin:0 0 16px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;font-size:0.95rem">
        <p style="margin:0 0 8px;color:#475569">${escapeHtml(relatedLinks.intro)}</p>
        <nav aria-label="Links relacionados" style="display:flex;flex-wrap:wrap;gap:8px">
          ${relatedLinks.links
            .map(
              (item) =>
                `<a href="${escapeHtml(item.path)}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid #bae6fd;border-radius:999px;background:#f0f9ff;color:#075985;text-decoration:none;font-weight:600">${escapeHtml(item.label)}</a>`,
            )
            .join('')}
        </nav>
      </aside>`
      : '';

  return `<div style="max-width:1100px;margin:0 auto;padding:24px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.6">
  <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:20px;border-bottom:1px solid #e2e8f0">
    <a href="/" style="color:#e11d48;text-decoration:none;font-weight:800;font-size:1.2rem">Agenda Maceió</a>
    <a href="/" style="color:#0369a1;text-decoration:none;font-size:0.9rem">Ir para a home</a>
  </header>
  <main style="padding:32px 0">
    <p style="margin:0 0 16px;font-size:0.9rem"><a href="/" style="color:#0369a1;text-decoration:none">Eventos em Maceió</a> › ${escapeHtml(h1)}</p>
    <h1 style="margin:0 0 12px;font-size:2rem;line-height:1.2">${escapeHtml(h1)}</h1>
    <p style="margin:0 0 16px;max-width:780px;color:#475569">${escapeHtml(intro)}</p>
    ${address ? `<p style="margin:0 0 16px;color:#64748b;font-size:0.9rem">Endereço: ${escapeHtml(address)}</p>` : ''}
    ${instagram ? `<p style="margin:0 0 16px;font-size:0.9rem"><a href="https://www.instagram.com/${escapeHtml(instagram)}/" rel="noopener noreferrer" style="color:#0369a1;text-decoration:none">@${escapeHtml(instagram)}</a></p>` : ''}
    ${relatedAside}
    <nav aria-label="Datas" style="margin:0 0 10px;font-size:0.95rem"><strong>Datas:</strong> ${dateLinks}</nav>
    <nav aria-label="Categorias" style="margin:0 0 28px;font-size:0.95rem"><strong>Categorias:</strong> ${categoryLinks}</nav>
    ${danceNav}
    <h2 style="margin:0 0 8px;font-size:1.35rem">${escapeHtml(listHeading || `${events.length} ${events.length === 1 ? 'evento encontrado' : 'eventos encontrados'}`)}</h2>
    <p style="margin:0 0 16px;color:#64748b;font-size:0.9rem">${events.length} ${events.length === 1 ? 'evento encontrado' : 'eventos encontrados'}${updated ? ` · Agenda atualizada em <time datetime="${escapeHtml(updated)}">${escapeHtml(formatMetaDate(updated))}</time>` : ''}</p>
    ${
      eventItems
        ? `<ul style="list-style:none;margin:0;padding:0">${eventItems}</ul>`
        : '<p>Nenhum evento encontrado para esta seleção no momento. <a href="/eventos/" style="color:#0369a1">Ver todos os eventos</a>.</p>'
    }
  </main>
  <footer style="padding-top:20px;border-top:1px solid #e2e8f0;color:#64748b;font-size:0.85rem">
    <p style="margin:0">Agenda Maceió · <a href="/about.html" style="color:#0369a1">Sobre</a> · <a href="/contact.html" style="color:#0369a1">Contato</a> · <a href="/privacy-policy.html" style="color:#0369a1">Privacidade</a></p>
  </footer>
</div>`;
}

function buildCollectionJsonLd(page, canonical, events) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: page.h1,
    description: page.description,
    url: canonical,
    inLanguage: 'pt-BR',
    // Recalculado a cada build: a lista de eventos da página muda com a coleta.
    dateModified: TODAY,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: events.map((event, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `${SITE_URL}/evento/${generateEventSlug(event.date, event.title)}/`,
        name: event.title,
      })),
    },
  }).replace(/</g, '\\u003c');
}

function buildPageBreadcrumbJsonLd(name, canonical) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Eventos em Maceió',
        item: `${SITE_URL}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name,
        item: canonical,
      },
    ],
  }).replace(/</g, '\\u003c');
}

function writeCollectionPage(baseHtml, page, events, options = {}) {
  const canonical = `${SITE_URL}${page.path}`;
  const htmlContent = renderCollectionContent({
    h1: page.h1,
    intro: page.intro,
    events,
    address: options.address,
    instagram: options.instagram,
    danceLinks: options.danceLinks,
    relatedLinks: options.relatedLinks,
    listHeading: page.listHeading,
    updated: TODAY,
  });

  let html = baseHtml;
  html = removeJsonLdByType(html, 'WebApplication');
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(page.title)}</title>`);
  html = replaceTag(
    html,
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
  );
  html = replaceTag(
    html,
    /<link\s+rel="canonical"[^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="robots"[^>]*>/i,
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />',
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:type"[^>]*>/i,
    '<meta property="og:type" content="website" />',
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:url"[^>]*>/i,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:title"[^>]*>/i,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:description"[^>]*>/i,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:title"[^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:description"[^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`,
  );
  html = injectModulePreload(html, ['CollectionPage', 'EventCard']);

  const jsonLd = [
    `<script type="application/ld+json">${buildCollectionJsonLd(page, canonical, events)}</script>`,
    `<script type="application/ld+json">${buildPageBreadcrumbJsonLd(page.h1, canonical)}</script>`,
  ].join('\n  ');

  if (html.includes('</head>')) {
    html = html.replace('</head>', `  ${jsonLd}\n  </head>`);
  }

  if (/<div id="root"><\/div>/.test(html)) {
    html = html.replace(/<div id="root"><\/div>/, `<div id="root">${htmlContent}</div>`);
  } else {
    html = html.replace('<div id="root">', `<div id="root">${htmlContent}`);
  }

  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, '');

  const outputDir = path.join(DIST, page.path.replace(/^\/|\/$/g, ''));
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'index.html'), html, 'utf8');

  return {
    loc: canonical,
    lastmod: TODAY,
    changefreq: options.changefreq || 'weekly',
    priority: options.priority || '0.8',
  };
}

function writeVenueRedirect(slug, targetPath) {
  writeRedirect(path.join(DIST, 'locais', slug), targetPath, 'Este local mudou de endereço.');
}

/** Página noindex que leva um link antigo para o destino atual. */
function writeRedirect(outputDir, targetPath, reason) {
  const canonical = `${SITE_URL}${targetPath}`;
  const safeUrl = escapeHtml(canonical);
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Redirecionando… — Agenda Maceió</title>
  <meta name="robots" content="noindex, follow" />
  <link rel="canonical" href="${safeUrl}" />
  <meta http-equiv="refresh" content="0; url=${safeUrl}" />
  <script>window.location.replace(${JSON.stringify(canonical).replace(/</g, '\\u003c')});</script>
</head>
<body>
  <p>${escapeHtml(reason)} <a href="${safeUrl}">Continuar para ${escapeHtml(targetPath)}</a>.</p>
</body>
</html>
`;

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'index.html'), html, 'utf8');
}

function danceNavigationLinks(events) {
  const upcomingDance = events.filter(
    (event) => event.category === 'DANCA' && isUpcomingDate(event, TODAY),
  );
  const styleCounts = new Map();
  const familyCounts = new Map();

  for (const event of upcomingDance) {
    const families = new Set();

    for (const key of new Set(event.danceStyles ?? [])) {
      styleCounts.set(key, (styleCounts.get(key) ?? 0) + 1);
      const family = DANCE_STYLES.find((style) => style.key === key)?.family;
      if (family) families.add(family);
    }

    for (const family of families) {
      familyCounts.set(family, (familyCounts.get(family) ?? 0) + 1);
    }
  }

  // Mesma regra de generateDancePages: só linkamos páginas que existem.
  const families = DANCE_FAMILIES.filter(
    (family) => (familyCounts.get(family.key) ?? 0) >= 2,
  ).map((family) => ({
    path: `/categorias/danca/${family.slug}/`,
    label: family.label,
  }));

  const styles = DANCE_STYLES.filter((style) => (styleCounts.get(style.key) ?? 0) >= 2).map(
    (style) => ({
      path: `/categorias/danca/${style.slug}/`,
      label: style.label,
    }),
  );

  return [...families, ...styles];
}

/**
 * Páginas de estilo e família de dança. A categoria continua `DANCA`; estas
 * páginas são recortes secundários. Para evitar conteúdo raso, só geramos a
 * página quando há pelo menos 2 eventos futuros daquele recorte.
 */
function generateDancePages(events, baseHtml, publishedDance) {
  const entries = [];
  const upcomingDance = events.filter(
    (event) => event.category === 'DANCA' && isUpcomingDate(event, TODAY),
  );

  const stylesOfFamily = new Map(
    DANCE_FAMILIES.map((family) => [
      family.key,
      DANCE_STYLES.filter((style) => style.family === family.key).map(
        (style) => style.key,
      ),
    ]),
  );

  for (const family of DANCE_FAMILIES) {
    const familyStyles = new Set(stylesOfFamily.get(family.key) ?? []);
    const familyEvents = upcomingDance.filter((event) =>
      (event.danceStyles ?? []).some((key) => familyStyles.has(key)),
    );
    if (familyEvents.length < 2) continue;

    entries.push(
      writeCollectionPage(
        baseHtml,
        {
          key: `dance-family:${family.key}`,
          slug: family.slug,
          path: `/categorias/danca/${family.slug}/`,
          h1: `${family.label} em Maceió`,
          title: family.title,
          description: family.description,
          intro: family.intro,
        },
        familyEvents,
        { changefreq: 'weekly', priority: '0.7' },
      ),
    );
  }

  for (const style of DANCE_STYLES) {
    const styleEvents = upcomingDance.filter((event) =>
      (event.danceStyles ?? []).includes(style.key),
    );
    if (styleEvents.length < 2) continue;

    entries.push(
      writeCollectionPage(
        baseHtml,
        {
          key: `dance-style:${style.key}`,
          slug: style.slug,
          path: `/categorias/danca/${style.slug}/`,
          h1: `${style.label} em Maceió`,
          title: style.title,
          description: style.description,
          intro: style.intro,
        },
        styleEvents,
        {
          changefreq: 'weekly',
          priority: '0.7',
          relatedLinks: danceGenreBlock(style.key),
        },
      ),
    );
  }

  return entries;
}

function generateLandingPages(events, baseHtml) {
  const entries = [];
  const publishedDance = dancePageKeys(
    events.filter((event) => isUpcomingDate(event, TODAY)),
  );

  for (const page of LANDING_PAGES.dates) {
    const pageEvents = filterEventsForCollection(events, page.key, 'date');
    entries.push(
      writeCollectionPage(baseHtml, page, pageEvents, {
        changefreq: 'daily',
        priority: page.key === 'all' ? '0.9' : '0.8',
      }),
    );
  }

  for (const page of LANDING_PAGES.categories) {
    const pageEvents = filterEventsForCollection(events, page.key, 'category');
    const relatedLinks =
      page.key === 'DANCA'
        ? danceHubBlock()
        : page.key === 'SAMBA' || page.key === 'FORRO'
          ? genreDanceBlock(page.key, publishedDance)
          : null;

    entries.push(
      writeCollectionPage(baseHtml, page, pageEvents, {
        changefreq: 'daily',
        priority: '0.8',
        danceLinks: page.key === 'DANCA' ? danceNavigationLinks(events) : [],
        relatedLinks,
      }),
    );
  }

  entries.push(...generateDancePages(events, baseHtml, publishedDance));

  const upcomingVenues = buildVenues(
    events.filter((item) => isUpcomingDate(item, TODAY)),
  );
  const usedVenueSlugs = new Set(upcomingVenues.map((venue) => venue.slug));

  for (const venue of upcomingVenues) {
    if (!venue.hasPage || !venue.path) continue;

    const page = {
      key: `venue:${venue.slug}`,
      slug: venue.slug,
      path: venue.path,
      h1: `${venue.name} em Maceió`,
      title: `${venue.name} em Maceió: programação — Agenda Maceió`,
      description: `Programação do ${venue.name} em Maceió: veja os próximos eventos, datas, horários e como chegar.`,
      intro: `Confira o que acontece no ${venue.name}, em Maceió. A agenda reúne os próximos eventos do local com data, horário e informações de acesso.`,
    };

    entries.push(
      writeCollectionPage(baseHtml, page, venue.events, {
        address: venue.address,
        instagram: venue.instagram,
        changefreq: 'weekly',
        priority: '0.7',
      }),
    );

    // Aliases (`/locais/rex-jazz-bar/`) existem como páginas de redirect
    // noindex para links antigos, sem entrar no sitemap.
    for (const alias of venue.aliases) {
      const aliasSlug = slugify(alias);
      if (!aliasSlug || aliasSlug === venue.slug || usedVenueSlugs.has(aliasSlug)) {
        continue;
      }
      usedVenueSlugs.add(aliasSlug);
      writeVenueRedirect(aliasSlug, venue.path);
    }
  }

  return entries;
}

/**
 * Guias editoriais (`/guias/`): conteúdo original da curadoria. O hub é uma
 * CollectionPage; cada guia é um Article com data de publicação/atualização.
 * A lista de eventos relacionados usa os mesmos critérios da SPA (futuros
 * das categorias do guia, até 6), para não criar links para eventos passados.
 */
const GUIDE_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** Mesma data usada no `GuidePage` da SPA: 12 de dezembro de 2026. */
function formatGuideDate(value) {
  return GUIDE_DATE_FORMATTER.format(parseLocalDate(value));
}

function guideRelatedEvents(guide, events) {
  return events
    .filter(
      (event) =>
        isUpcomingDate(event, TODAY) && guide.categories.includes(event.category),
    )
    .slice(0, 6);
}

function renderGuideContent(guide, events) {
  const related = guideRelatedEvents(guide, events);
  const relatedGuides = guide.relatedGuides
    .map((slug) => GUIDES_DATA.guides.find((item) => item.slug === slug))
    .filter(Boolean);

  const eventItems = related
    .map((event) => {
      const slug = generateEventSlug(event.date, event.title);
      const time = eventTime(event);
      return `<li style="padding:14px 0;border-bottom:1px solid #e2e8f0">
        <a href="/evento/${escapeHtml(slug)}/" style="color:#0f172a;text-decoration:none;font-weight:700">${escapeHtml(event.title)}</a>
        <p style="margin:4px 0 0;color:#475569;font-size:0.9rem">${escapeHtml(formatDate(event.date))}${time ? `, às ${escapeHtml(time)}` : ''} · ${escapeHtml(eventVenueName(event))} · ${escapeHtml(priceLabel(event))}</p>
      </li>`;
    })
    .join('');

  const sections = guide.sections
    .map(
      (section) => `<section style="margin:28px 0 0">
      <h2 style="margin:0 0 8px;font-size:1.35rem;line-height:1.3">${escapeHtml(section.heading)}</h2>
      ${section.paragraphs
        .map((paragraph) => `<p style="margin:12px 0 0;color:#334155">${escapeHtml(paragraph)}</p>`)
        .join('\n      ')}
    </section>`,
    )
    .join('\n    ');

  const categoryLinks = guide.categories
    .map(
      (key) =>
        `<a href="${escapeHtml(CATEGORY_PATHS.get(key) || '/eventos/')}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid #e2e8f0;border-radius:999px;background:#fff;color:#334155;text-decoration:none;font-weight:600">${escapeHtml(CATEGORY_LABELS[key] || key)}</a>`,
    )
    .join(' ');

  const guideLinks = relatedGuides
    .map(
      (item) =>
        `<li style="padding:8px 0"><a href="/guias/${escapeHtml(item.slug)}/" style="color:#0369a1;font-weight:600;text-decoration:none">${escapeHtml(item.title)}</a></li>`,
    )
    .join('');

  return `<div style="max-width:800px;margin:0 auto;padding:24px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.65">
  <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:20px;border-bottom:1px solid #e2e8f0">
    <a href="/" style="color:#e11d48;text-decoration:none;font-weight:800;font-size:1.2rem">Agenda Maceió</a>
    <a href="/" style="color:#0369a1;text-decoration:none;font-size:0.9rem">Ir para a agenda</a>
  </header>
  <main style="padding:32px 0">
    <p style="margin:0 0 16px;font-size:0.9rem"><a href="/" style="color:#0369a1;text-decoration:none">Agenda Maceió</a> › <a href="/guias/" style="color:#0369a1;text-decoration:none">Guias</a> › ${escapeHtml(guide.title)}</p>
    <h1 style="margin:0 0 12px;font-size:2rem;line-height:1.2">${escapeHtml(guide.title)}</h1>
    <p style="margin:0 0 16px;color:#64748b;font-size:0.9rem">Por Curadoria Agenda Maceió · <time datetime="${escapeHtml(guide.updated)}">Atualizado em ${escapeHtml(formatGuideDate(guide.updated))}</time></p>
    <p style="margin:0;color:#334155;font-size:1.05rem">${escapeHtml(guide.lead)}</p>
    ${sections}
    ${
      related.length > 0
        ? `<h2 style="margin:36px 0 8px;font-size:1.35rem">Próximos eventos para programar</h2>
    <ul style="list-style:none;margin:0;padding:0">${eventItems}</ul>`
        : ''
    }
    <h2 style="margin:36px 0 12px;font-size:1.1rem;text-transform:uppercase;letter-spacing:0.04em;color:#64748b">Continue explorando</h2>
    <nav aria-label="Categorias relacionadas" style="display:flex;flex-wrap:wrap;gap:8px">${categoryLinks}</nav>
    ${
      guideLinks
        ? `<nav aria-label="Guias relacionados"><ul style="list-style:none;margin:12px 0 0;padding:0">${guideLinks}</ul></nav>`
        : ''
    }
    <p style="margin:28px 0 0"><a href="/guias/" style="color:#0369a1;font-weight:600">Todos os guias</a> · <a href="/eventos/" style="color:#0369a1;font-weight:600">Ver todos os eventos em Maceió</a></p>
  </main>
  <footer style="padding-top:20px;border-top:1px solid #e2e8f0;color:#64748b;font-size:0.85rem">
    <p style="margin:0">Agenda Maceió · <a href="/about.html" style="color:#0369a1">Sobre</a> · <a href="/contact.html" style="color:#0369a1">Contato</a> · <a href="/privacy-policy.html" style="color:#0369a1">Privacidade</a></p>
  </footer>
</div>`;
}

function buildGuideJsonLd(guide, canonical, imageUrl) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.title,
    description: guide.description,
    datePublished: guide.published,
    dateModified: guide.updated,
    inLanguage: 'pt-BR',
    url: canonical,
    image: imageUrl,
    author: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Agenda Maceió',
      url: `${SITE_URL}/`,
    },
    publisher: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Agenda Maceió',
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.svg` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
  }).replace(/</g, '\\u003c');
}

function buildGuideBreadcrumbJsonLd(guide, canonical) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Agenda Maceió', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Guias', item: `${SITE_URL}/guias/` },
      { '@type': 'ListItem', position: 3, name: guide.title, item: canonical },
    ],
  }).replace(/</g, '\\u003c');
}

function writeGuidePage(baseHtml, guide, events, imageUrl) {
  const canonical = `${SITE_URL}/guias/${guide.slug}/`;
  const title = `${guide.title} — Agenda Maceió`;
  const content = renderGuideContent(guide, events);

  let html = baseHtml;
  html = removeJsonLdByType(html, 'WebApplication');
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  html = replaceTag(
    html,
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${escapeHtml(guide.description)}" />`,
  );
  html = replaceTag(
    html,
    /<link\s+rel="canonical"[^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="robots"[^>]*>/i,
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />',
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:type"[^>]*>/i,
    '<meta property="og:type" content="article" />',
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:url"[^>]*>/i,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:title"[^>]*>/i,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:description"[^>]*>/i,
    `<meta property="og:description" content="${escapeHtml(guide.description)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:title"[^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:description"[^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtml(guide.description)}" />`,
  );
  html = injectModulePreload(html, ['GuidePage', 'EventCard']);

  const jsonLd = [
    `<script type="application/ld+json">${buildGuideJsonLd(guide, canonical, imageUrl)}</script>`,
    `<script type="application/ld+json">${buildGuideBreadcrumbJsonLd(guide, canonical)}</script>`,
  ].join('\n  ');

  if (html.includes('</head>')) {
    html = html.replace('</head>', `  ${jsonLd}\n  </head>`);
  }

  if (/<div id="root"><\/div>/.test(html)) {
    html = html.replace(/<div id="root"><\/div>/, `<div id="root">${content}</div>`);
  } else {
    html = html.replace('<div id="root">', `<div id="root">${content}`);
  }

  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, '');

  const outputDir = path.join(DIST, 'guias', guide.slug);
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'index.html'), html, 'utf8');

  return {
    loc: canonical,
    lastmod: guide.updated,
    changefreq: 'monthly',
    priority: '0.7',
  };
}

function renderGuidesHubContent() {
  const items = GUIDES_DATA.guides
    .map(
      (guide) => `<li style="padding:16px 0;border-bottom:1px solid #e2e8f0">
        <a href="/guias/${escapeHtml(guide.slug)}/" style="color:#0f172a;text-decoration:none;font-weight:700;font-size:1.1rem">${escapeHtml(guide.title)}</a>
        <p style="margin:6px 0 0;color:#475569;font-size:0.95rem">${escapeHtml(guide.description)}</p>
        <p style="margin:6px 0 0;color:#64748b;font-size:0.85rem"><time datetime="${escapeHtml(guide.updated)}">Atualizado em ${escapeHtml(formatGuideDate(guide.updated))}</time></p>
      </li>`,
    )
    .join('');

  return `<div style="max-width:800px;margin:0 auto;padding:24px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.65">
  <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:20px;border-bottom:1px solid #e2e8f0">
    <a href="/" style="color:#e11d48;text-decoration:none;font-weight:800;font-size:1.2rem">Agenda Maceió</a>
    <a href="/" style="color:#0369a1;text-decoration:none;font-size:0.9rem">Ir para a agenda</a>
  </header>
  <main style="padding:32px 0">
    <p style="margin:0 0 16px;font-size:0.9rem"><a href="/" style="color:#0369a1;text-decoration:none">Agenda Maceió</a> › Guias</p>
    <h1 style="margin:0 0 12px;font-size:2rem;line-height:1.2">${escapeHtml(GUIDES_DATA.hub.h1)}</h1>
    <p style="margin:0 0 16px;max-width:780px;color:#475569">${escapeHtml(GUIDES_DATA.hub.intro)}</p>
    <ul style="list-style:none;margin:0;padding:0">${items}</ul>
    <p style="margin:28px 0 0"><a href="/eventos/" style="color:#0369a1;font-weight:600">Ver todos os eventos em Maceió</a></p>
  </main>
  <footer style="padding-top:20px;border-top:1px solid #e2e8f0;color:#64748b;font-size:0.85rem">
    <p style="margin:0">Agenda Maceió · <a href="/about.html" style="color:#0369a1">Sobre</a> · <a href="/contact.html" style="color:#0369a1">Contato</a> · <a href="/privacy-policy.html" style="color:#0369a1">Privacidade</a></p>
  </footer>
</div>`;
}

function generateGuidePages(events, baseHtml, imageUrl) {
  const entries = [];

  // Hub /guias/: CollectionPage com a lista de guias publicados.
  const hubCanonical = `${SITE_URL}/guias/`;
  const hubContent = renderGuidesHubContent();
  let hubHtml = baseHtml;
  hubHtml = removeJsonLdByType(hubHtml, 'WebApplication');
  hubHtml = replaceTag(hubHtml, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(GUIDES_DATA.hub.title)}</title>`);
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${escapeHtml(GUIDES_DATA.hub.description)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<link\s+rel="canonical"[^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(hubCanonical)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+name="robots"[^>]*>/i,
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />',
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+property="og:type"[^>]*>/i,
    '<meta property="og:type" content="website" />',
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+property="og:url"[^>]*>/i,
    `<meta property="og:url" content="${escapeHtml(hubCanonical)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+property="og:title"[^>]*>/i,
    `<meta property="og:title" content="${escapeHtml(GUIDES_DATA.hub.title)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+property="og:description"[^>]*>/i,
    `<meta property="og:description" content="${escapeHtml(GUIDES_DATA.hub.description)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+name="twitter:title"[^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtml(GUIDES_DATA.hub.title)}" />`,
  );
  hubHtml = replaceTag(
    hubHtml,
    /<meta\s+name="twitter:description"[^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtml(GUIDES_DATA.hub.description)}" />`,
  );

  // O hub só muda quando um guia muda: usa a revisão mais recente da coleção,
  // não a data do build.
  const hubUpdated =
    GUIDES_DATA.guides
      .map((guide) => guide.updated)
      .filter(Boolean)
      .sort()
      .pop() ?? TODAY;

  const hubJsonLd = [
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: GUIDES_DATA.hub.h1,
      description: GUIDES_DATA.hub.description,
      url: hubCanonical,
      inLanguage: 'pt-BR',
      dateModified: hubUpdated,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: GUIDES_DATA.guides.map((guide, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}/guias/${guide.slug}/`,
          name: guide.title,
        })),
      },
    }).replace(/</g, '\\u003c')}</script>`,
    `<script type="application/ld+json">${buildPageBreadcrumbJsonLd('Guias', hubCanonical)}</script>`,
  ].join('\n  ');

  if (hubHtml.includes('</head>')) {
    hubHtml = hubHtml.replace('</head>', `  ${hubJsonLd}\n  </head>`);
  }
  if (/<div id="root"><\/div>/.test(hubHtml)) {
    hubHtml = hubHtml.replace(/<div id="root"><\/div>/, `<div id="root">${hubContent}</div>`);
  } else {
    hubHtml = hubHtml.replace('<div id="root">', `<div id="root">${hubContent}`);
  }
  hubHtml = hubHtml.replace(/<noscript>[\s\S]*?<\/noscript>/, '');

  const hubDir = path.join(DIST, 'guias');
  fs.mkdirSync(hubDir, { recursive: true });
  fs.writeFileSync(path.join(hubDir, 'index.html'), hubHtml, 'utf8');

  entries.push({
    loc: hubCanonical,
    lastmod: hubUpdated,
    changefreq: 'weekly',
    priority: '0.7',
  });

  for (const guide of GUIDES_DATA.guides) {
    entries.push(writeGuidePage(baseHtml, guide, events, imageUrl));
  }

  return entries;
}

function staticPageSitemapEntry(file, changefreq, priority) {
  const lastmod = STATIC_PAGE_LASTMOD[file];
  if (!lastmod) {
    console.warn(`  ⚠️ static-pages.json sem data para ${file}: lastmod omitido no sitemap`);
  }
  return {
    loc: `${SITE_URL}/${file}`,
    ...(lastmod ? { lastmod } : {}),
    changefreq,
    priority,
  };
}

function generateSitemap(events, landingPages = []) {
  // Só entram no sitemap eventos vigentes com texto da curadoria. Os demais
  // continuam acessíveis por link, com noindex.
  const indexable = events.filter((event) => event.indexable);

  const entries = [
    { loc: `${SITE_URL}/`, lastmod: TODAY, changefreq: 'daily', priority: '1.0' },
    ...landingPages,
    ...indexable.map((event) => ({
      loc: `${SITE_URL}/evento/${event.slug}/`,
      // Sem lastmod: a data do evento não é a data de modificação da página.
      // Datas futuras no lastmod são ignoradas/desencorajadas pelo Google.
      changefreq: 'weekly',
      priority: '0.8',
    })),
    staticPageSitemapEntry('about.html', 'monthly', '0.4'),
    staticPageSitemapEntry('contact.html', 'monthly', '0.4'),
    staticPageSitemapEntry('terms.html', 'yearly', '0.3'),
    staticPageSitemapEntry('privacy-policy.html', 'yearly', '0.3'),
  ];

  const body = entries
    .map((entry) => {
      const lines = [
        '  <url>',
        `    <loc>${escapeXml(entry.loc)}</loc>`,
        ...(entry.lastmod ? [`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`] : []),
        `    <changefreq>${entry.changefreq}</changefreq>`,
        `    <priority>${entry.priority}</priority>`,
        '  </url>',
      ];
      return lines.join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;

  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), xml, 'utf8');

  return { total: entries.length, events: indexable.length };
}

function generateAdsTxt() {
  const client = (process.env.VITE_ADSENSE_CLIENT || '').trim();
  if (!client) {
    console.warn(
      '  ⚠️ VITE_ADSENSE_CLIENT não configurado: ads.txt não foi gerado. ' +
        'Defina a variável com o ID ca-pub-… antes do build.',
    );
    return;
  }

  const publisherId = client.replace(/^ca-/, '');
  if (!/^pub-\d+$/.test(publisherId)) {
    console.warn(
      `  ⚠️ VITE_ADSENSE_CLIENT inválido (${client}); esperado ca-pub-<números>. ads.txt não gerado.`,
    );
    return;
  }

  fs.writeFileSync(
    path.join(DIST, 'ads.txt'),
    `google.com, ${publisherId}, DIRECT, f08c47fec0942fa0\n`,
    'utf8',
  );
  console.log(`  ✓ ads.txt gerado para ${publisherId}`);
}

async function main() {
  const baseHtmlPath = path.join(DIST, 'index.html');
  if (!fs.existsSync(baseHtmlPath)) {
    console.error('dist/index.html não encontrado. Rode `vite build` antes deste script.');
    process.exit(1);
  }

  let baseHtml = fs.readFileSync(baseHtmlPath, 'utf8');
  const events = buildEvents(ROOT);

  const homeShare = await generateHomeShareImage({
    root: ROOT,
    siteUrl: SITE_URL,
  });
  const homeAlt = 'Agenda Maceió — eventos, shows e cultura na capital alagoana';
  baseHtml = applyShareMeta(baseHtml, homeShare, homeAlt);

  // As páginas de evento usam o HTML-base limpo; a home recebe o conteúdo
  // pré-renderizado só no final, para não vazar para as páginas de evento.
  const generated = await generateEventPages(events, baseHtml);
  fs.writeFileSync(baseHtmlPath, injectHomeContent(baseHtml, events), 'utf8');

  const landingPages = generateLandingPages(events, baseHtml);
  const guidePages = generateGuidePages(events, baseHtml, homeShare.absoluteUrl);
  const sitemap = generateSitemap(generated, [...landingPages, ...guidePages]);
  generateAdsTxt();

  const prunedCards = pruneShareCache({
    root: ROOT,
    validHashes: new Set([homeShare.hash, ...generated.map((item) => item.share.hash)]),
  });
  const reusedCards =
    generated.filter((item) => item.share.cached).length + (homeShare.cached ? 1 : 0);

  console.log(`  ✓ home share: ${homeShare.url} (${Math.round(homeShare.bytes / 1024)} KB)`);
  console.log(
    `  ✓ ${generated.length} páginas de evento geradas (${sitemap.events} indexáveis no sitemap)`,
  );
  console.log(
    `  ✓ cards: ${reusedCards} do cache, ${generated.length + 1 - reusedCards} renderizados${
      prunedCards > 0 ? `, ${prunedCards} entradas podadas` : ''
    }`,
  );
  console.log(`  ✓ ${landingPages.length} landing pages geradas`);
  console.log(`  ✓ ${guidePages.length} páginas de guias geradas`);
  console.log(`  ✓ sitemap.xml com ${sitemap.total} URLs`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
