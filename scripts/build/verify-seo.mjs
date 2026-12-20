/**
 * Valida o SEO técnico do build estático:
 *  - todas as URLs do sitemap existem no dist e têm canonical próprio;
 *  - URLs de evento usam a barra final (a URL que o GitHub Pages serve);
 *  - nenhum evento passado ou lastmod futuro no sitemap;
 *  - páginas indexáveis têm title, description, robots e um único H1;
 *  - páginas de evento futuras têm JSON-LD de Event.
 *
 * Roda depois de generate-static-pages.mjs no `npm run build`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildEvents,
  generateEventSlug,
  isUpcomingDate,
  todayISO,
} from '../lib/events.mjs';
import { isAdEligibleEvent, isExpiredEvent } from '../lib/content-policy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://agenda.maceio.br').replace(/\/+$/, '');
const TODAY = todayISO();
const EVENT_BY_SLUG = new Map(
  buildEvents(ROOT).map((event) => [generateEventSlug(event.date, event.title), event]),
);
const GUIDES_DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/guides.json'), 'utf8'),
);
const STATIC_PAGE_LASTMOD = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/static-pages.json'), 'utf8'),
);
const INSTITUTIONAL_PAGES = ['about.html', 'contact.html', 'terms.html', 'privacy-policy.html'];

const errors = [];
const warnings = [];

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function read(relativePath) {
  return fs.readFileSync(path.join(DIST, relativePath), 'utf8');
}

function urlToDistFile(url) {
  const parsed = new URL(url);
  const pathname = decodeURIComponent(parsed.pathname);

  if (pathname === '/') return 'index.html';
  if (pathname.endsWith('/')) return `${pathname.slice(1)}index.html`;
  return pathname.slice(1);
}

function metaContent(html, attribute, value) {
  const pattern = new RegExp(
    `<meta\\s+[^>]*${attribute}="${value}"[^>]*content="([^"]*)"[^>]*>`,
    'i',
  );
  return html.match(pattern)?.[1] || null;
}

function canonicalOf(html) {
  return html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1] || null;
}

function titleOf(html) {
  return html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() || null;
}

function descriptionOf(html) {
  return metaContent(html, 'name', 'description');
}

function robotsOf(html) {
  return metaContent(html, 'name', 'robots');
}

function h1Count(html) {
  return (html.match(/<h1\b/gi) || []).length;
}

function eventDateFromUrl(url) {
  const match = url.match(/\/evento\/(\d{2})-(\d{2})-(\d{4})-/);
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function eventDateFromSlug(slug) {
  const match = slug.match(/^(\d{2})-(\d{2})-(\d{4})-/);
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function extractUrlBlocks(xml) {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map((match) => match[1]);
}

function tagValue(block, tag) {
  return block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'))?.[1]?.trim() || null;
}

function main() {
  const sitemapPath = path.join(DIST, 'sitemap.xml');
  if (!fs.existsSync(sitemapPath)) {
    console.error('dist/sitemap.xml não encontrado. Rode generate-static-pages.mjs antes.');
    process.exit(1);
  }

  const sitemap = fs.readFileSync(sitemapPath, 'utf8');
  const blocks = extractUrlBlocks(sitemap);
  const urls = [];
  const lastmodByUrl = new Map();

  if (blocks.length === 0) fail('sitemap.xml não tem nenhuma URL');

  for (const block of blocks) {
    const loc = tagValue(block, 'loc');
    const lastmod = tagValue(block, 'lastmod');

    if (!loc) {
      fail('sitemap.xml tem um <url> sem <loc>');
      continue;
    }

    urls.push(loc);
    lastmodByUrl.set(loc, lastmod);

    if (!loc.startsWith(`${SITE_URL}/`)) {
      fail(`sitemap: URL fora de SITE_URL: ${loc}`);
    }

    if (loc.includes('?') || loc.includes('#')) {
      fail(`sitemap: URL não canônica (query/hash): ${loc}`);
    }

    const isEvent = loc.includes('/evento/');
    if (isEvent && !loc.endsWith('/')) {
      fail(`sitemap: evento sem barra final (seria 301 no GitHub Pages): ${loc}`);
    }

    if (lastmod) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) {
        fail(`sitemap: lastmod inválido em ${loc}: ${lastmod}`);
      } else if (lastmod > TODAY) {
        fail(`sitemap: lastmod futuro em ${loc}: ${lastmod}`);
      }
    }

    const eventDate = isEvent ? eventDateFromUrl(loc) : null;
    if (isEvent && !eventDate) {
      fail(`sitemap: não foi possível ler a data do evento em ${loc}`);
    } else if (eventDate && eventDate < TODAY) {
      fail(`sitemap: evento passado ainda publicado: ${loc}`);
    }

    const file = urlToDistFile(loc);
    if (!fs.existsSync(path.join(DIST, file))) {
      fail(`sitemap: arquivo ausente para ${loc} (${file})`);
      continue;
    }

    const html = read(file);
    const canonical = canonicalOf(html);
    const title = titleOf(html);
    const description = descriptionOf(html);
    const robots = robotsOf(html);
    const h1s = h1Count(html);

    if (canonical !== loc) {
      fail(`canonical diferente do sitemap em ${loc}: ${canonical || 'ausente'}`);
    }

    if (!title) fail(`title ausente em ${loc}`);
    if (!description) fail(`description ausente em ${loc}`);
    if (h1s !== 1) fail(`${h1s} H1(s) em ${loc}; esperado exatamente 1`);

    if (!robots) {
      warn(`robots ausente em ${loc}`);
    } else if (/\bnoindex\b/i.test(robots)) {
      fail(`página do sitemap com noindex: ${loc}`);
    }

    const imageMatch = html.match(/<img[^>]+src="(\/images\/[^"]+)"/i);
    if (imageMatch) {
      const imageFile = path.join(DIST, imageMatch[1].replace(/^\//, ''));
      if (fs.existsSync(imageFile) && fs.statSync(imageFile).size > 500 * 1024) {
        warn(`imagem acima de 500 KB em ${loc}: ${imageMatch[1]}`);
      }
    }

    if (isEvent && !/"@type"\s*:\s*"Event"/.test(html)) {
      fail(`JSON-LD de Event ausente em ${loc}`);
    }

    // O breadcrumb do evento precisa mostrar a hierarquia real
    // (Eventos em Maceió > Categoria > Evento); antes ele pulava a categoria.
    if (isEvent) {
      const breadcrumb = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)]
        .map((match) => {
          try {
            return JSON.parse(match[1]);
          } catch {
            return null;
          }
        })
        .find((data) => data?.['@type'] === 'BreadcrumbList');
      const levels = breadcrumb?.itemListElement?.length ?? 0;
      if (levels !== 3) {
        fail(`BreadcrumbList de evento deveria ter 3 níveis em ${loc}: ${levels}`);
      }
    }

    // O site é uma agenda/coleção, não um software app. WebApplication
    // reativa o rich result “Software App” e o aviso opcional de aggregateRating.
    if (/"@type"\s*:\s*"WebApplication"/.test(html)) {
      fail(`WebApplication não deveria estar em ${loc}`);
    }

    // Guias são artigos editoriais; o hub /guias/ continua uma CollectionPage.
    const isGuideHub = loc === `${SITE_URL}/guias/`;
    const isGuide = loc.startsWith(`${SITE_URL}/guias/`) && !isGuideHub;
    const isLanding =
      !isEvent && !isGuide && !loc.endsWith('.html') && loc !== `${SITE_URL}/`;
    if (isLanding) {
      if (!/"@type"\s*:\s*"CollectionPage"/.test(html)) {
        fail(`JSON-LD de CollectionPage ausente em ${loc}`);
      }
      if (!/"@type"\s*:\s*"BreadcrumbList"/.test(html)) {
        fail(`JSON-LD de BreadcrumbList ausente em ${loc}`);
      }
      // "Atualizado em" só é confiável se o JSON-LD acompanhar a data exibida.
      if (!/"dateModified"\s*:/.test(html)) {
        fail(`JSON-LD de CollectionPage sem dateModified em ${loc}`);
      }
    }
    if (isGuide) {
      if (!/"@type"\s*:\s*"Article"/.test(html)) {
        fail(`JSON-LD de Article ausente em ${loc}`);
      }
      if (!/"@type"\s*:\s*"BreadcrumbList"/.test(html)) {
        fail(`JSON-LD de BreadcrumbList ausente em ${loc}`);
      }
    }
  }

  const duplicates = urls.filter((url, index) => urls.indexOf(url) !== index);
  for (const duplicate of new Set(duplicates)) {
    fail(`sitemap: URL duplicada: ${duplicate}`);
  }

  // lastmod das páginas estáticas e do hub de guias precisa refletir a última
  // alteração editorial, não a data do build: lastmod que muda em todo deploy
  // é desconfiado pelo Google e contamina o sitemap inteiro.
  for (const file of INSTITUTIONAL_PAGES) {
    const expected = STATIC_PAGE_LASTMOD[file];
    if (!expected) {
      fail(`static-pages.json: falta data para ${file}`);
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expected) || expected > TODAY) {
      fail(`static-pages.json: data inválida ou futura para ${file}: ${expected}`);
      continue;
    }
    const loc = `${SITE_URL}/${file}`;
    if (lastmodByUrl.get(loc) !== expected) {
      fail(
        `sitemap: lastmod de ${loc} deveria ser ${expected} (static-pages.json), veio ${lastmodByUrl.get(loc) || 'ausente'}`,
      );
    }
  }

  const hubUrl = `${SITE_URL}/guias/`;
  const hubExpected = GUIDES_DATA.guides
    .map((guide) => guide.updated)
    .filter(Boolean)
    .sort()
    .pop();
  if (lastmodByUrl.get(hubUrl) !== hubExpected) {
    fail(
      `sitemap: lastmod do hub ${hubUrl} deveria ser ${hubExpected} (maior updated dos guias), veio ${lastmodByUrl.get(hubUrl) || 'ausente'}`,
    );
  }

  // Páginas de eventos antigos continuam no dist para links/backlinks, mas
  // precisam estar noindex e sem EventScheduled para não disputar rich result.
  const eventDir = path.join(DIST, 'evento');
  if (fs.existsSync(eventDir)) {
    for (const slug of fs.readdirSync(eventDir)) {
      const dir = path.join(eventDir, slug);
      if (!fs.statSync(dir).isDirectory()) continue;

      const file = path.join(dir, 'index.html');
      const label = `/evento/${slug}/`;
      if (!fs.existsSync(file)) {
        fail(`página de evento sem index.html: ${label}`);
        continue;
      }

      const html = fs.readFileSync(file, 'utf8');
      const date = eventDateFromSlug(slug);
      const event = EVENT_BY_SLUG.get(slug);
      const isRedirect = /http-equiv="refresh"/i.test(html);

      if (date && isExpiredEvent({ date }, TODAY)) {
        if (!isRedirect || !/\bnoindex\b/i.test(robotsOf(html) || '')) {
          fail(`evento encerrado há mais de 7 dias sem redirect noindex: ${label}`);
        }
        continue;
      }

      const canonical = canonicalOf(html);
      const robots = robotsOf(html);
      const h1s = h1Count(html);

      if (!date) {
        fail(`não foi possível ler a data do slug: ${slug}`);
      }
      if (canonical !== `${SITE_URL}${label}`) {
        fail(`canonical de evento incorreto em ${label}: ${canonical || 'ausente'}`);
      }
      if (h1s !== 1) fail(`${h1s} H1(s) em ${label}; esperado exatamente 1`);
      if (!/"@type"\s*:\s*"BreadcrumbList"/.test(html)) {
        fail(`JSON-LD de BreadcrumbList ausente em ${label}`);
      }

      // Durante a madrugada o gerador mantém indexáveis shows, festivais,
      // barzinhos e dança da noite anterior até as 06:00 de Maceió. Consulta o
      // evento para aplicar a mesma regra em vez de comparar só a data.
      const isPast = event
        ? !isUpcomingDate(event, TODAY)
        : Boolean(date && date < TODAY);

      if (isPast) {
        if (!robots || !/\bnoindex\b/i.test(robots)) {
          fail(`evento passado sem noindex: ${label}`);
        }
        if (/"@type"\s*:\s*"Event"/.test(html)) {
          fail(`evento passado ainda com JSON-LD de Event: ${label}`);
        }
      } else if (event) {
        const noindex = /\bnoindex\b/i.test(robots || '');
        if (isAdEligibleEvent(event, false) === noindex) {
          fail(
            noindex
              ? `evento com texto próprio marcado noindex: ${label}`
              : `evento sem texto próprio indexável: ${label}`,
          );
        }
      }
    }
  }

  if (warnings.length > 0) {
    for (const warning of warnings) console.warn(`  ⚠️ ${warning}`);
  }

  if (errors.length > 0) {
    console.error(`\n  ✗ ${errors.length} problema(s) de SEO encontrados:`);
    for (const error of errors) console.error(`    - ${error}`);
    process.exit(1);
  }

  console.log(`  ✓ SEO verificado: ${urls.length} URLs do sitemap com canonical próprio`);
}

main();
