/**
 * Gera, depois do `vite build`:
 *  - uma página HTML estática por evento em dist/evento/<slug>/index.html
 *    (HTTP 200, título/description/canonical/OG/JSON-LD próprios e conteúdo
 *    pré-renderizado para crawlers);
 *  - dist/sitemap.xml com home, eventos e páginas institucionais;
 *  - dist/ads.txt quando VITE_ADSENSE_CLIENT está configurado.
 *
 * O HTML usa o dist/index.html do Vite como base para manter os assets com hash.
 *
 * Importante: a normalização/dedupe abaixo deve ficar em sincronia com
 * src/data/allEvents.ts (mesmas regras de data, chave e ordenação).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://agenda.maceio.br').replace(/\/+$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const CATEGORY_LABELS = {
  SHOW: 'Show',
  TEATRO: 'Teatro',
  FESTIVAL: 'Festival',
  STANDUP: 'Stand-up',
  EXPOSICAO: 'Exposição',
  CINEMA: 'Cinema',
  DANCA: 'Dança',
  BARZINHO: 'Barzinho',
};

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

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function normalizeDate(date, time) {
  if (!date) return date;
  if (/T\d{2}:\d{2}/.test(date)) return date;
  if (time && /^\d{2}:\d{2}/.test(time)) return `${date}T${time.slice(0, 5)}:00`;
  return date;
}

function normalizeKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseLocalDate(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00`);
  return new Date(value);
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

function generateEventSlug(date, title) {
  const eventDate = parseLocalDate(date);
  const day = String(eventDate.getDate()).padStart(2, '0');
  const month = String(eventDate.getMonth() + 1).padStart(2, '0');
  const year = eventDate.getFullYear();
  return `${day}-${month}-${year}-${slugify(title)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value) {
  return escapeHtml(value);
}

function absoluteUrl(value) {
  if (!value) return `${SITE_URL}/og-image.png`;
  if (/^https?:\/\//i.test(value)) return value;
  return `${SITE_URL}${value.startsWith('/') ? '' : '/'}${value}`;
}

function truncate(text, max = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

function formatDate(value) {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseLocalDate(value));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function eventTime(event) {
  return event.time || event.date.match(/T(\d{2}:\d{2})/)?.[1] || null;
}

function priceLabel(event) {
  if (event.priceNote) return event.priceNote;
  if (event.price === null || event.price === undefined || event.price === 0) return 'Gratuito';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    event.price,
  );
}

function buildEvents() {
  const sheets = readJson('src/data/events.json');
  const instagram = readJson('src/data/instagram-events.json');
  const editorial = readJson('src/data/editorial-notes.json');
  const editorialTitles = readJson('src/data/editorial-titles.json');
  const hiddenEventIds = new Set(readJson('src/data/hidden-event-ids.json'));

  const merged = [];
  const seen = new Set();

  for (const raw of [...sheets, ...instagram]) {
    if (hiddenEventIds.has(raw.id)) continue;

    const source = raw.source || (instagram.includes(raw) ? 'instagram' : 'sheets');
    const event = {
      ...raw,
      source,
      date: normalizeDate(raw.date, raw.time),
      time: raw.time ?? (raw.date.match(/T(\d{2}:\d{2})/)?.[1] ?? null),
      editorial: editorial[raw.id] || raw.editorial,
    };

    // A chave usa o título de origem; o override editorial entra depois.
    const key = `${event.date.slice(0, 10)}|${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }

  const withTitles = merged.map((event) => ({
    ...event,
    title: editorialTitles[event.id] ?? event.title,
  }));

  withTitles.sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  return withTitles;
}

function replaceTag(html, pattern, replacement) {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

function renderEventContent(event, canonical) {
  const category = CATEGORY_LABELS[event.category] || event.category;
  const time = eventTime(event);
  const image = event.thumbnail || '/og-image.png';
  const source = event.sourceUsername
    ? `@${event.sourceUsername}`
    : event.source === 'instagram'
      ? 'Instagram'
      : null;

  const bullets = [
    `<p style="margin:0 0 8px"><strong>Quando:</strong> ${escapeHtml(formatDate(event.date))}${time ? `, às ${escapeHtml(time)}` : ''}</p>`,
    `<p style="margin:0 0 8px"><strong>Onde:</strong> ${escapeHtml(event.location)}${event.address ? ` — ${escapeHtml(event.address)}` : ''}</p>`,
    `<p style="margin:0 0 8px"><strong>Valor:</strong> ${escapeHtml(priceLabel(event))}</p>`,
  ].join('');

  const editorial = event.editorial
    ? `<h2 style="margin:28px 0 8px;font-size:1.25rem">Curadoria Agenda Maceió</h2><p style="margin:0;white-space:pre-line">${escapeHtml(event.editorial)}</p>`
    : '';

  const sourceBlock = source
    ? `<p style="margin:24px 0 0;font-size:0.85rem;color:#64748b">Fonte: ${
        event.sourceUrl
          ? `<a href="${escapeHtml(event.sourceUrl)}" rel="noopener noreferrer">${escapeHtml(source)}</a>`
          : escapeHtml(source)
      }. Solicitações de correção ou remoção podem ser feitas em <a href="/contact.html">Contato</a>.</p>`
    : '';

  return `<div style="max-width:900px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;line-height:1.65">
  <p style="margin:0 0 24px"><a href="/" style="color:#0369a1;text-decoration:none;font-weight:600">← Voltar para a agenda</a></p>
  <p style="margin:0 0 8px;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.04em;color:#0284c7;font-weight:700">${escapeHtml(category)}</p>
  <h1 style="margin:0 0 16px;font-size:2rem;line-height:1.2">${escapeHtml(event.title)}</h1>
  <img src="${escapeHtml(image)}" alt="${escapeHtml(`Imagem do evento ${event.title}`)}" width="800" height="1067" style="display:block;max-width:100%;height:auto;border-radius:16px;margin-bottom:24px" />
  ${bullets}
  ${editorial}
  <h2 style="margin:28px 0 8px;font-size:1.25rem">Sobre o evento</h2>
  <p style="margin:0;white-space:pre-line">${escapeHtml(event.description)}</p>
  ${sourceBlock}
  <p style="margin:32px 0 0"><a href="/" style="color:#0369a1;font-weight:600">Ver mais eventos em Maceió</a> · <a href="${escapeHtml(canonical)}" style="color:#0369a1;font-weight:600">Link permanente deste evento</a></p>
  <p style="margin:16px 0 0;font-size:0.85rem;color:#64748b"><a href="/privacy-policy.html">Política de Privacidade</a> · <a href="/terms.html">Termos de Uso</a> · <a href="/about.html">Sobre</a> · <a href="/contact.html">Contato</a></p>
</div>`;
}

function buildEventJsonLd(event, canonical) {
  const time = eventTime(event);
  const dateOnly = event.date.slice(0, 10);
  const startDate = time ? `${dateOnly}T${time}:00-03:00` : `${dateOnly}T00:00:00-03:00`;
  const image = absoluteUrl(event.thumbnail);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    description: event.editorial || event.description,
    url: canonical,
    image: [image],
    location: {
      '@type': 'Place',
      name: event.location,
      address: event.address || 'Maceió - AL',
    },
    organizer: {
      '@type': 'Organization',
      name: 'Agenda Maceió',
      url: SITE_URL,
    },
  };

  if (!event.priceNote) {
    jsonLd.offers = {
      '@type': 'Offer',
      price: event.price ?? 0,
      priceCurrency: 'BRL',
      availability: 'https://schema.org/InStock',
      url: canonical,
    };
  }

  return JSON.stringify(jsonLd).replace(/</g, '\\u003c');
}

function generateEventPages(events, baseHtml) {
  const eventDir = path.join(DIST, 'evento');
  fs.mkdirSync(eventDir, { recursive: true });

  const usedSlugs = new Set();
  const generated = [];

  for (const event of events) {
    const slug = generateEventSlug(event.date, event.title);

    if (usedSlugs.has(slug)) {
      console.warn(`  ⚠️ Slug duplicado ignorado: ${slug}`);
      continue;
    }
    usedSlugs.add(slug);

    const canonical = `${SITE_URL}/evento/${slug}`;
    const title = `${event.title} — Agenda Maceió`;
    const description = truncate(event.editorial || event.description);
    const image = absoluteUrl(event.thumbnail);
    const content = renderEventContent(event, canonical);
    const jsonLd = buildEventJsonLd(event, canonical);

    let html = baseHtml;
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
      /<meta\s+property="og:image"[^>]*>/i,
      `<meta property="og:image" content="${escapeHtml(image)}" />`,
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
    html = replaceTag(
      html,
      /<meta\s+name="twitter:image"[^>]*>/i,
      `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    );

    if (html.includes('</head>')) {
      html = html.replace(
        '</head>',
        `  <script type="application/ld+json">${jsonLd}</script>\n  </head>`,
      );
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
    generated.push({
      slug,
      date: event.date.slice(0, 10),
      hasEditorial: Boolean(event.editorial),
    });
  }

  return generated;
}

function generateSitemap(events) {
  // Eventos passados sem curadoria própria ficam fora do sitemap para não
  // convidar o crawler a indexar páginas de conteúdo apenas replicado.
  const indexableEvents = events.filter(
    (event) => event.hasEditorial || event.date >= TODAY,
  );

  const entries = [
    { loc: `${SITE_URL}/`, lastmod: TODAY, changefreq: 'daily', priority: '1.0' },
    ...indexableEvents.map((event) => ({
      loc: `${SITE_URL}/evento/${event.slug}`,
      lastmod: TODAY,
      changefreq: 'weekly',
      priority: '0.8',
    })),
    { loc: `${SITE_URL}/about.html`, lastmod: TODAY, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_URL}/contact.html`, lastmod: TODAY, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_URL}/terms.html`, lastmod: TODAY, changefreq: 'yearly', priority: '0.3' },
    {
      loc: `${SITE_URL}/privacy-policy.html`,
      lastmod: TODAY,
      changefreq: 'yearly',
      priority: '0.3',
    },
  ];

  const body = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;

  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), xml, 'utf8');
  return entries.length;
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

function main() {
  loadEnvFiles();

  const baseHtmlPath = path.join(DIST, 'index.html');
  if (!fs.existsSync(baseHtmlPath)) {
    console.error('dist/index.html não encontrado. Rode `vite build` antes deste script.');
    process.exit(1);
  }

  const baseHtml = fs.readFileSync(baseHtmlPath, 'utf8');
  const events = buildEvents();
  const generated = generateEventPages(events, baseHtml);

  const sitemapUrls = generateSitemap(generated);
  generateAdsTxt();

  console.log(`  ✓ ${generated.length} páginas de evento geradas`);
  console.log(`  ✓ sitemap.xml com ${sitemapUrls} URLs`);
}

main();
