# Kits de divulgação — Agenda Maceió

Três kits completos com a mesma campanha e três direções de arte. Todos os arquivos são públicos e ficam disponíveis em `/divulgue/`; nenhuma rota ou componente do site é alterado.

- **kit-1-coral-editorial** — coral, tipografia branca e sol âmbar.
- **kit-2-noite-de-maceio** — fundo escuro, brilho coral/âmbar.
- **kit-3-cream-minimal** — cream, moldura fina e QR em destaque.

Cada pasta tem `social/` (PNGs), `impressos/` (PDFs e PNGs) e `fontes/` (SVGs editáveis), além de `legendas-e-alt-text.md`.

## Matriz de canais

| Canal / peça | Arquivo | Dimensão | CTA principal |
|---|---|---|---|
| Instagram Feed | `social/instagram-feed-1080x1440.png` | 1080×1440 (3:4) | Link na legenda + QR de apoio |
| Facebook Feed | `social/feed-1080x1350.png` | 1080×1350 (4:5) | Link no post + QR de apoio |
| Instagram Stories | `social/story-1080x1920.png` | 1080×1920 | Link sticker + QR de apoio |
| Facebook Stories | `social/story-1080x1920.png` | 1080×1920 | Link sticker + QR de apoio |
| X / Twitter | `social/x-twitter-1600x900.png` | 1600×900 | Link no post + QR de apoio |
| WhatsApp Status | `social/whatsapp-status-1080x1920.png` | 1080×1920 | URL visível + QR |
| WhatsApp conversa/broadcast | `social/whatsapp-post-1080x1080.png` | 1080×1080 | Link + QR |
| Flyer A5 — frente | `impressos/flyer-a5-frente.pdf` | 148×210 mm | QR principal |
| Cartão A6 — frente | `impressos/cartao-a6-frente.pdf` | 105×148 mm | QR principal |
| Cartaz A4 | `impressos/cartaz-a4.pdf` | 210×297 mm | QR principal |
| Cartaz A3 | `impressos/cartaz-a3.pdf` | 297×420 mm | QR principal |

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

- Instagram: `https://agenda.maceio.br/?utm_source=instagram&utm_medium=social&utm_campaign=divulgacao`
- Facebook: `https://agenda.maceio.br/?utm_source=facebook&utm_medium=social&utm_campaign=divulgacao`
- X/Twitter: `https://agenda.maceio.br/?utm_source=twitter&utm_medium=social&utm_campaign=divulgacao`
- WhatsApp: `https://agenda.maceio.br/?utm_source=whatsapp&utm_medium=social&utm_campaign=divulgacao`

QR Codes:

- Social (feed, stories, X e WhatsApp): `https://agenda.maceio.br/?utm_source=qr&utm_medium=social&utm_campaign=divulgacao`
- Flyer: `https://agenda.maceio.br/?utm_source=qr&utm_medium=flyer&utm_campaign=divulgacao`
- Cartão: `https://agenda.maceio.br/?utm_source=qr&utm_medium=cartao&utm_campaign=divulgacao`
- Cartaz: `https://agenda.maceio.br/?utm_source=qr&utm_medium=cartaz&utm_campaign=divulgacao`

A URL visível nas peças é sempre `agenda.maceio.br`. O QR social é compartilhado porque a arte é a mesma família; os links das legendas separam cada rede.

## QR Code

- Correção de erro **H**, zona de silêncio de 4 módulos, módulos `#0F172A` sobre branco e sem logo no centro.
- Tamanhos mínimos: 260 px nas artes sociais; 35 mm no A5; 30 mm no A6; 40 mm no A4; 50 mm no A3.
- Os QR Codes das PNGs são decodificados automaticamente por `npm run validate:divulgue`.

## Impressão

- 300 DPI, sRGB, PDFs em tamanho final e arte até a borda.
- Flyer A5: papel 150–250 g, fosco.
- Cartão A6: papel 250–300 g, fosco.
- Cartaz: papel 120–180 g; A3 para rua, A4 para ambientes internos.
- Os PDFs não têm sangria nem marcas de corte. Para offset, peça à gráfica uma variante com 3 mm de sangria e converse sobre a conversão para CMYK — o coral pode variar.
- Faça uma prova impressa e teste a leitura dos QR Codes antes de rodar a tiragem.

## Regenerar e validar

```bash
npm run generate:divulgue
npm run validate:divulgue
```

O PDF é gerado com Playwright/Chromium. Se o navegador não estiver instalado, rode `npx playwright install chromium`. Para trocar domínio, UTMs ou textos, edite `scripts/lib/divulgue-theme.mjs` e rode os dois comandos de novo.
