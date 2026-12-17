/**
 * Gera os kits de divulgação da Agenda Maceió:
 *  - SVG (fonte vetorial)
 *  - PNG (redes sociais e prévia dos impressos)
 *  - PDF (impressos em tamanho final)
 *
 * Uso:
 *   node scripts/marketing/generate-divulgue.mjs
 *   node scripts/marketing/generate-divulgue.mjs --kit=kit-1-coral-editorial --no-pdf
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { chromium } from 'playwright';

import {
  DISPLAY_URL,
  KITS,
  PRINT,
  QR_URLS,
  SITE_URL,
  SOCIAL,
} from '../lib/divulgue-theme.mjs';
import {
  buildQrDataUris,
  renderA6,
  renderFeed,
  renderFlyer,
  renderInstagramFeed,
  renderPoster,
  renderStory,
  renderWhatsAppPost,
  renderWhatsAppStatus,
  renderX,
} from '../lib/divulgue-layouts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUTPUT = path.join(ROOT, 'public', 'divulgue');
const require = createRequire(import.meta.url);

const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900];
let fontsCache;

function loadFonts() {
  if (fontsCache) return fontsCache;

  fontsCache = FONT_WEIGHTS.map((weight) => ({
    name: 'Inter',
    data: fs.readFileSync(
      require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`),
    ),
    weight,
    style: 'normal',
  }));

  return fontsCache;
}

function svgDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

async function renderSvg(element, width, height) {
  return satori(element, {
    width,
    height,
    fonts: loadFonts(),
  });
}

function withPhysicalSize(svg, width, height) {
  return svg.replace(/<svg\b([^>]*)>/, (match, attrs) => {
    let next = attrs;
    next = /width="[^"]*"/.test(next)
      ? next.replace(/width="[^"]*"/, `width="${width}"`)
      : `${next} width="${width}"`;
    next = /height="[^"]*"/.test(next)
      ? next.replace(/height="[^"]*"/, `height="${height}"`)
      : `${next} height="${height}"`;
    return `<svg${next}>`;
  });
}

function ensureDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

async function renderPng(svg, width, height, density) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    background: 'white',
  });
  const rawPng = Buffer.from(resvg.render().asPng());

  return sharp(rawPng)
    .resize(width, height, { fit: 'fill' })
    .withMetadata({ density })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

function socialJobs(kit, qrs) {
  return [
    {
      key: 'instagramFeed',
      dir: 'social',
      name: 'instagram-feed-1080x1440',
      element: renderInstagramFeed(kit, qrs),
      width: SOCIAL.instagramFeed.width,
      height: SOCIAL.instagramFeed.height,
      pngWidth: SOCIAL.instagramFeed.width,
      pngHeight: SOCIAL.instagramFeed.height,
      qr: 'social',
    },
    {
      key: 'feed',
      dir: 'social',
      name: 'feed-1080x1350',
      element: renderFeed(kit, qrs),
      width: SOCIAL.feed.width,
      height: SOCIAL.feed.height,
      pngWidth: SOCIAL.feed.width,
      pngHeight: SOCIAL.feed.height,
      qr: 'social',
    },
    {
      key: 'story',
      dir: 'social',
      name: 'story-1080x1920',
      element: renderStory(kit, qrs),
      width: SOCIAL.story.width,
      height: SOCIAL.story.height,
      pngWidth: SOCIAL.story.width,
      pngHeight: SOCIAL.story.height,
      qr: 'social',
    },
    {
      key: 'x',
      dir: 'social',
      name: 'x-twitter-1600x900',
      element: renderX(kit, qrs),
      width: SOCIAL.x.width,
      height: SOCIAL.x.height,
      pngWidth: SOCIAL.x.width,
      pngHeight: SOCIAL.x.height,
      qr: 'social',
    },
    {
      key: 'whatsappStatus',
      dir: 'social',
      name: 'whatsapp-status-1080x1920',
      element: renderWhatsAppStatus(kit, qrs),
      width: SOCIAL.whatsappStatus.width,
      height: SOCIAL.whatsappStatus.height,
      pngWidth: SOCIAL.whatsappStatus.width,
      pngHeight: SOCIAL.whatsappStatus.height,
      qr: 'social',
    },
    {
      key: 'whatsappPost',
      dir: 'social',
      name: 'whatsapp-post-1080x1080',
      element: renderWhatsAppPost(kit, qrs),
      width: SOCIAL.whatsappPost.width,
      height: SOCIAL.whatsappPost.height,
      pngWidth: SOCIAL.whatsappPost.width,
      pngHeight: SOCIAL.whatsappPost.height,
      qr: 'social',
    },
  ];
}

function printJobs(kit, qrs) {
  return [
    {
      key: 'flyer',
      dir: 'impressos',
      name: 'flyer-a5-frente',
      element: renderFlyer(kit, qrs, PRINT.flyer),
      width: PRINT.flyer.designWidth,
      height: PRINT.flyer.designHeight,
      pngWidth: PRINT.flyer.pngWidth,
      pngHeight: PRINT.flyer.pngHeight,
      qr: 'flyer',
      pdfWidth: PRINT.flyer.pdfWidth,
      pdfHeight: PRINT.flyer.pdfHeight,
      svgWidth: PRINT.flyer.pdfWidth,
      svgHeight: PRINT.flyer.pdfHeight,
    },
    {
      key: 'a6',
      dir: 'impressos',
      name: 'cartao-a6-frente',
      element: renderA6(kit, qrs, PRINT.a6),
      width: PRINT.a6.designWidth,
      height: PRINT.a6.designHeight,
      pngWidth: PRINT.a6.pngWidth,
      pngHeight: PRINT.a6.pngHeight,
      qr: 'cartao',
      pdfWidth: PRINT.a6.pdfWidth,
      pdfHeight: PRINT.a6.pdfHeight,
      svgWidth: PRINT.a6.pdfWidth,
      svgHeight: PRINT.a6.pdfHeight,
    },
    {
      key: 'posterA4',
      dir: 'impressos',
      name: 'cartaz-a4',
      element: renderPoster(kit, qrs, PRINT.posterA4),
      width: PRINT.posterA4.designWidth,
      height: PRINT.posterA4.designHeight,
      pngWidth: PRINT.posterA4.pngWidth,
      pngHeight: PRINT.posterA4.pngHeight,
      qr: 'cartaz',
      pdfWidth: PRINT.posterA4.pdfWidth,
      pdfHeight: PRINT.posterA4.pdfHeight,
      svgWidth: PRINT.posterA4.pdfWidth,
      svgHeight: PRINT.posterA4.pdfHeight,
    },
    {
      key: 'posterA3',
      dir: 'impressos',
      name: 'cartaz-a3',
      element: renderPoster(kit, qrs, PRINT.posterA3),
      width: PRINT.posterA3.designWidth,
      height: PRINT.posterA3.designHeight,
      pngWidth: PRINT.posterA3.pngWidth,
      pngHeight: PRINT.posterA3.pngHeight,
      qr: 'cartaz',
      pdfWidth: PRINT.posterA3.pdfWidth,
      pdfHeight: PRINT.posterA3.pdfHeight,
      svgWidth: PRINT.posterA3.pdfWidth,
      svgHeight: PRINT.posterA3.pdfHeight,
    },
  ];
}

function renderCaptions(kit) {
  const links = {
    instagram: `${SITE_URL}/?utm_source=instagram&utm_medium=social&utm_campaign=divulgacao`,
    facebook: `${SITE_URL}/?utm_source=facebook&utm_medium=social&utm_campaign=divulgacao`,
    twitter: `${SITE_URL}/?utm_source=twitter&utm_medium=social&utm_campaign=divulgacao`,
    whatsapp: `${SITE_URL}/?utm_source=whatsapp&utm_medium=social&utm_campaign=divulgacao`,
  };
  const headline = kit.headline.join(' ');
  const alt = `Arte da campanha ${kit.name}, com o texto “${headline}”, categorias de eventos e QR code para ${DISPLAY_URL}.`;

  return `# ${kit.name} — legendas e alt text

Peças deste kit:

- Instagram Feed (3:4): \`social/instagram-feed-1080x1440.png\`
- Facebook Feed (4:5): \`social/feed-1080x1350.png\`
- Stories: \`social/story-1080x1920.png\`
- X/Twitter: \`social/x-twitter-1600x900.png\`
- WhatsApp Status: \`social/whatsapp-status-1080x1920.png\`
- WhatsApp conversa/broadcast: \`social/whatsapp-post-1080x1080.png\`

## Instagram — feed

Use \`social/instagram-feed-1080x1440.png\` (3:4, formato atual do feed).

${headline} ${kit.subhead}

Descubra a programação completa em ${links.instagram}

#AgendaMaceio #Maceio #Cultura #EventosMaceio #Alagoas

**Alt text:** ${alt}

## Instagram — stories

Use \`social/story-1080x1920.png\`. Adicione o link sticker **“Ver agenda”** apontando para:

${links.instagram}

O QR da arte é um apoio para quem estiver em outra tela. Stories não têm campo de alt text; mantenha o link sticker legível.

## Facebook — feed

Use \`social/feed-1080x1350.png\` (4:5).

${headline} ${kit.subhead}

Confira a agenda cultural de Maceió: ${links.facebook}

**Alt text:** ${alt}

## Facebook — stories

Use \`social/story-1080x1920.png\` com o link sticker **“Ver agenda”**:

${links.facebook}

## X / Twitter

${headline} A agenda cultural de Maceió em um só lugar. Descubra: ${links.twitter}

**Alt text:** Arte 16:9 da campanha ${kit.name}, com o texto “${headline}” e QR code para ${DISPLAY_URL}.

## WhatsApp — status

Use \`social/whatsapp-status-1080x1920.png\`.

Como o status não tem link clicável, a URL ${DISPLAY_URL} aparece na própria arte. O QR permite abrir a agenda em outra tela.

**Alt text (arquivo):** ${alt}

## WhatsApp — conversa e broadcast

${headline} ${kit.subhead}

Acesse a agenda: ${links.whatsapp}

**Arte:** \`social/whatsapp-post-1080x1080.png\`.

**Alt text:** ${alt}
`;
}

function renderReadme() {
  return `# Kits de divulgação — Agenda Maceió

Três kits completos com a mesma campanha e três direções de arte. Todos os arquivos são públicos e ficam disponíveis em \`/divulgue/\`; nenhuma rota ou componente do site é alterado.

- **kit-1-coral-editorial** — coral, tipografia branca e sol âmbar.
- **kit-2-noite-de-maceio** — fundo escuro, brilho coral/âmbar.
- **kit-3-cream-minimal** — cream, moldura fina e QR em destaque.

Cada pasta tem \`social/\` (PNGs), \`impressos/\` (PDFs e PNGs) e \`fontes/\` (SVGs editáveis), além de \`legendas-e-alt-text.md\`.

## Matriz de canais

| Canal / peça | Arquivo | Dimensão | CTA principal |
|---|---|---|---|
| Instagram Feed | \`social/instagram-feed-1080x1440.png\` | 1080×1440 (3:4) | Link na legenda + QR de apoio |
| Facebook Feed | \`social/feed-1080x1350.png\` | 1080×1350 (4:5) | Link no post + QR de apoio |
| Instagram Stories | \`social/story-1080x1920.png\` | 1080×1920 | Link sticker + QR de apoio |
| Facebook Stories | \`social/story-1080x1920.png\` | 1080×1920 | Link sticker + QR de apoio |
| X / Twitter | \`social/x-twitter-1600x900.png\` | 1600×900 | Link no post + QR de apoio |
| WhatsApp Status | \`social/whatsapp-status-1080x1920.png\` | 1080×1920 | URL visível + QR |
| WhatsApp conversa/broadcast | \`social/whatsapp-post-1080x1080.png\` | 1080×1080 | Link + QR |
| Flyer A5 — frente | \`impressos/flyer-a5-frente.pdf\` | 148×210 mm | QR principal |
| Cartão A6 — frente | \`impressos/cartao-a6-frente.pdf\` | 105×148 mm | QR principal |
| Cartaz A4 | \`impressos/cartaz-a4.pdf\` | 210×297 mm | QR principal |
| Cartaz A3 | \`impressos/cartaz-a3.pdf\` | 297×420 mm | QR principal |

Instagram e Facebook usam artes de feed diferentes: o Instagram está em 3:4 (1080×1440) e o Facebook em 4:5 (1080×1350). As artes de stories continuam compartilhadas; o que muda é o link com UTM por rede.

## Áreas seguras

- Instagram Feed 3:4: 80 px nas laterais.
- Facebook Feed 4:5: 80 px nas laterais.
- Stories: 250 px no topo e 320 px no rodapé (o cartão de QR termina antes da área do link sticker).
- X/Twitter: 60 px nas laterais.
- WhatsApp Status: 200 px no topo e no rodapé.
- Flyer A5 e cartazes: 10,7 mm; cartão A6: 10 mm.

## Links e UTMs

Links de publicação por rede:

- Instagram: \`${SITE_URL}/?utm_source=instagram&utm_medium=social&utm_campaign=divulgacao\`
- Facebook: \`${SITE_URL}/?utm_source=facebook&utm_medium=social&utm_campaign=divulgacao\`
- X/Twitter: \`${SITE_URL}/?utm_source=twitter&utm_medium=social&utm_campaign=divulgacao\`
- WhatsApp: \`${SITE_URL}/?utm_source=whatsapp&utm_medium=social&utm_campaign=divulgacao\`

QR Codes:

- Social (feed, stories, X e WhatsApp): \`${QR_URLS.social}\`
- Flyer: \`${QR_URLS.flyer}\`
- Cartão: \`${QR_URLS.cartao}\`
- Cartaz: \`${QR_URLS.cartaz}\`

A URL visível nas peças é sempre \`${DISPLAY_URL}\`. O QR social é compartilhado porque a arte é a mesma família; os links das legendas separam cada rede.

## QR Code

- Correção de erro **H**, zona de silêncio de 4 módulos, módulos \`#0F172A\` sobre branco e sem logo no centro.
- Tamanhos mínimos: 260 px nas artes sociais; 35 mm no A5; 30 mm no A6; 40 mm no A4; 50 mm no A3.
- Os QR Codes das PNGs são decodificados automaticamente por \`npm run validate:divulgue\`.

## Impressão

- 300 DPI, sRGB, PDFs em tamanho final e arte até a borda.
- Flyer A5: papel 150–250 g, fosco.
- Cartão A6: papel 250–300 g, fosco.
- Cartaz: papel 120–180 g; A3 para rua, A4 para ambientes internos.
- Os PDFs não têm sangria nem marcas de corte. Para offset, peça à gráfica uma variante com 3 mm de sangria e converse sobre a conversão para CMYK — o coral pode variar.
- Faça uma prova impressa e teste a leitura dos QR Codes antes de rodar a tiragem.

## Regenerar e validar

\`\`\`bash
npm run generate:divulgue
npm run validate:divulgue
\`\`\`

O PDF é gerado com Playwright/Chromium. Se o navegador não estiver instalado, rode \`npx playwright install chromium\`. Para trocar domínio, UTMs ou textos, edite \`scripts/lib/divulgue-theme.mjs\` e rode os dois comandos de novo.
`;
}

async function main() {
  const args = process.argv.slice(2);
  const kitFilter = args.find((arg) => arg.startsWith('--kit='))?.split('=')[1];
  const skipPdf = args.includes('--no-pdf');

  const qrs = await buildQrDataUris();
  const kits = kitFilter ? KITS.filter((kit) => kit.id === kitFilter) : KITS;

  if (kits.length === 0) {
    throw new Error(`Kit não encontrado: ${kitFilter}`);
  }

  fs.mkdirSync(OUTPUT, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT, 'README.md'), renderReadme());

  const browser = skipPdf ? null : await chromium.launch({ headless: true });
  const page = browser ? await browser.newPage() : null;

  try {
    for (const kit of kits) {
      const kitDir = path.join(OUTPUT, kit.id);
      fs.mkdirSync(path.join(kitDir, 'social'), { recursive: true });
      fs.mkdirSync(path.join(kitDir, 'impressos'), { recursive: true });
      fs.mkdirSync(path.join(kitDir, 'fontes'), { recursive: true });
      fs.writeFileSync(
        path.join(kitDir, 'legendas-e-alt-text.md'),
        renderCaptions(kit),
      );

      const jobs = [...socialJobs(kit, qrs), ...printJobs(kit, qrs)];

      for (const job of jobs) {
        const svg = await renderSvg(job.element, job.width, job.height);
        const sourceSvg = job.svgWidth
          ? withPhysicalSize(svg, job.svgWidth, job.svgHeight)
          : svg;

        fs.writeFileSync(
          path.join(kitDir, 'fontes', `${job.name}.svg`),
          sourceSvg,
        );

        const png = await renderPng(
          svg,
          job.pngWidth,
          job.pngHeight,
          job.svgWidth ? 300 : 72,
        );
        fs.writeFileSync(path.join(kitDir, job.dir, `${job.name}.png`), png);

        if (job.pdfWidth && page) {
          const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      @page { size: ${job.pdfWidth} ${job.pdfHeight}; margin: 0; }
      html, body { margin: 0; padding: 0; width: ${job.pdfWidth}; height: ${job.pdfHeight}; }
      img { display: block; width: 100%; height: 100%; }
    </style>
  </head>
  <body><img src="${svgDataUri(sourceSvg)}" /></body>
</html>`;

          await page.setContent(html, { waitUntil: 'load' });
          await page.pdf({
            width: job.pdfWidth,
            height: job.pdfHeight,
            printBackground: true,
            margin: { top: '0', right: '0', bottom: '0', left: '0' },
            preferCSSPageSize: true,
          }).then((pdf) => {
            fs.writeFileSync(path.join(kitDir, 'impressos', `${job.name}.pdf`), pdf);
          });
        }

        console.log(
          `  ✓ ${kit.id}/${job.dir}/${job.name}.png` +
            (job.pdfWidth && page ? ' + .pdf' : ''),
        );
      }
    }
  } finally {
    if (browser) await browser.close();
  }

  console.log('\nKits gerados em public/divulgue/.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
