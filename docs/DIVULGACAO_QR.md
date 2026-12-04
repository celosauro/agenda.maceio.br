# Divulgação com QR Code — Agenda Maceió

Kits de mídia prontos para divulgar a Agenda Maceió e levar o público para `https://agenda.maceio.br`. Nenhuma rota, componente ou tela do site foi alterada: os arquivos são estáticos em `public/divulgue/` e ficam disponíveis em `/divulgue/`.

## O que foi entregue

Três kits completos, com a mesma campanha em três direções de arte:

| Kit | Conceito | Headline | Onde se destaca |
|---|---|---|---|
| `kit-1-coral-editorial` | Coral `#E11D48`, tipografia branca, sol âmbar e ondas da marca | “Maceió tem agenda.” | Feed, flyer e cartaz |
| `kit-2-noite-de-maceio` | Fundo `#0F172A`, brilho coral/âmbar e clima noturno | “O que rola em Maceió?” | Stories, X/Twitter e WhatsApp |
| `kit-3-cream-minimal` | Cream `#FFFBF5`, moldura coral fina e muito respiro | “Leve Maceió no bolso.” | WhatsApp, cartão A6 e flyer |

Cada kit tem:

```text
public/divulgue/<kit>/
├── social/
│   ├── instagram-feed-1080x1440.png
│   ├── feed-1080x1350.png
│   ├── story-1080x1920.png
│   ├── x-twitter-1600x900.png
│   ├── whatsapp-status-1080x1920.png
│   └── whatsapp-post-1080x1080.png
├── impressos/
│   ├── flyer-a5-frente.pdf + .png
│   ├── cartao-a6-frente.pdf + .png
│   ├── cartaz-a4.pdf + .png
│   └── cartaz-a3.pdf + .png
├── fontes/
│   └── *.svg (uma fonte editável por peça)
└── legendas-e-alt-text.md
```

O `README.md` em `public/divulgue/` resume a matriz de canais e as especificações.

## Matriz de mídias

| Canal / peça | Arquivo | Dimensão | CTA principal |
|---|---|---|---|
| Instagram Feed | `social/instagram-feed-1080x1440.png` | 1080×1440 (3:4) | Link na legenda + QR de apoio |
| Facebook Feed | `social/feed-1080x1350.png` | 1080×1350 (4:5) | Link no post + QR de apoio |
| Instagram Stories | `social/story-1080x1920.png` | 1080×1920 (9:16) | Link sticker + QR de apoio |
| Facebook Stories | `social/story-1080x1920.png` | 1080×1920 (9:16) | Link sticker + QR de apoio |
| X / Twitter | `social/x-twitter-1600x900.png` | 1600×900 (16:9) | Link no post + QR de apoio |
| WhatsApp Status | `social/whatsapp-status-1080x1920.png` | 1080×1920 (9:16) | URL visível + QR |
| WhatsApp conversa/broadcast | `social/whatsapp-post-1080x1080.png` | 1080×1080 (1:1) | Link + QR |
| Flyer A5 — frente | `impressos/flyer-a5-frente.pdf` | 148×210 mm | QR principal |
| Cartão A6 — frente | `impressos/cartao-a6-frente.pdf` | 105×148 mm | QR principal |
| Cartaz A4 | `impressos/cartaz-a4.pdf` | 210×297 mm | QR principal |
| Cartaz A3 | `impressos/cartaz-a3.pdf` | 297×420 mm | QR principal |

Instagram e Facebook usam artes de feed diferentes: o Instagram está em 3:4 (1080×1440), que é o enquadramento atual do feed, e o Facebook em 4:5 (1080×1350). As artes de stories continuam compartilhadas; o que muda é o link com UTM por rede. O A4 é derivado do A3 (mesma composição, com o QR ainda acima do mínimo).

## QR Codes e UTMs

O QR social é único para feed, stories, X e WhatsApp; os links das legendas é que separam cada rede. Os QR de impressão têm UTM por peça.

| Uso | URL |
|---|---|
| QR social | `https://agenda.maceio.br/?utm_source=qr&utm_medium=social&utm_campaign=divulgacao` |
| QR do flyer | `https://agenda.maceio.br/?utm_source=qr&utm_medium=flyer&utm_campaign=divulgacao` |
| QR do cartão | `https://agenda.maceio.br/?utm_source=qr&utm_medium=cartao&utm_campaign=divulgacao` |
| QR do cartaz | `https://agenda.maceio.br/?utm_source=qr&utm_medium=cartaz&utm_campaign=divulgacao` |
| Link Instagram | `https://agenda.maceio.br/?utm_source=instagram&utm_medium=social&utm_campaign=divulgacao` |
| Link Facebook | `https://agenda.maceio.br/?utm_source=facebook&utm_medium=social&utm_campaign=divulgacao` |
| Link X/Twitter | `https://agenda.maceio.br/?utm_source=twitter&utm_medium=social&utm_campaign=divulgacao` |
| Link WhatsApp | `https://agenda.maceio.br/?utm_source=whatsapp&utm_medium=social&utm_campaign=divulgacao` |

### Especificação dos QR Codes

- Correção de erro **H** (30%).
- Zona de silêncio de **4 módulos**.
- Módulos `#0F172A` sobre fundo branco.
- Sem logo no centro.
- Tamanhos mínimos: **260 px** nas artes sociais; **35 mm** no flyer A5; **30 mm** no cartão A6; **40 mm** no cartaz A4; **50 mm** no cartaz A3.
- Os tamanhos usados ficam iguais ou acima dos mínimos. Todos os QRs das PNGs são decodificados e comparados com a URL esperada por `npm run validate:divulgue`.

## Áreas seguras e CTA

| Canal | Área segura | Observação |
|---|---|---|
| Instagram Feed 3:4 | 80 px nas laterais | Link na legenda; QR de apoio |
| Facebook Feed 4:5 | 80 px nas laterais | Link no post; QR de apoio |
| Stories IG/FB | 250 px no topo e 320 px no rodapé | Link sticker “Ver agenda”; QR de apoio |
| X/Twitter | 60 px nas laterais | Link no post; QR de apoio |
| WhatsApp Status | 200 px no topo e no rodapé | Status não tem link clicável; a URL está na arte |
| WhatsApp 1:1 | 60 px nas laterais | Link + QR |
| Flyer A5 | 10,7 mm | QR principal |
| Cartão A6 | 10 mm | QR principal |
| Cartaz A3/A4 | 10,7 mm | QR principal |

Nas redes mobile o CTA principal é o link/link sticker; o QR funciona como apoio para quem estiver com outra tela por perto. No impresso, o QR é o CTA principal.

## Impressão

- **300 DPI**, **sRGB**, PDFs em tamanho final e arte até a borda.
- Sem sangria e sem marcas de corte. Para offset, peça à gráfica uma variante com **3 mm de sangria** e conversão para CMYK com prova, pois o coral pode variar.
- Papel sugerido:
  - Flyer A5: 150–250 g, fosco.
  - Cartão A6: 250–300 g, fosco.
  - Cartaz: 120–180 g; A3 para rua, A4 para ambientes internos.
- Os SVGs em `fontes/` são a fonte vetorial editável. Os textos são convertidos em contornos para preservar a tipografia; para alterar copy, edite `scripts/lib/divulgue-theme.mjs` e regenere. Os PDFs são gerados a partir da mesma arte e servem para impressão direta em tamanho final.
- Antes da tiragem, faça uma prova e teste a leitura dos QR Codes com câmera de celular.

## Publicação

### Instagram

1. **Feed:** use `social/instagram-feed-1080x1440.png` (3:4) e a legenda de `legendas-e-alt-text.md`. Inclua o link `utm_source=instagram` na bio ou na legenda.
2. **Stories:** use `social/story-1080x1920.png` e adicione o link sticker “Ver agenda” com o link `utm_source=instagram`.
3. Preencha o alt text do feed com o texto indicado no arquivo de legendas.

### Facebook

1. **Feed:** use `social/feed-1080x1350.png` com o link `utm_source=facebook`.
2. **Stories:** use `social/story-1080x1920.png` com o link sticker e o link `utm_source=facebook`.

### X / Twitter

Use `social/x-twitter-1600x900.png` e o texto curto do arquivo de legendas, com o link `utm_source=twitter`.

### WhatsApp

1. **Status:** use `social/whatsapp-status-1080x1920.png`. Como o status não tem link clicável, a URL `agenda.maceio.br` está visível na própria arte.
2. **Conversa/broadcast:** use `social/whatsapp-post-1080x1080.png` e envie o link `utm_source=whatsapp` junto da mensagem.

### Impressos

1. Envie o PDF da peça em tamanho final para a gráfica.
2. Confirme papel, acabamento e prova de cor.
3. Distribua flyers/cartões e afixe os cartazes com o QR em altura confortável (entre 1,2 m e 1,6 m do chão, quando possível).

## Acessibilidade

- Todo feed tem alt text sugerido em `legendas-e-alt-text.md`.
- Stories não têm campo de alt text; mantenha o link sticker e o texto da arte legíveis.
- O contraste foi pensado para leitura em tela e impressão; ainda assim, faça a prova impressa.
- O QR tem zona de silêncio e contraste alto; não aplique filtros, sombras ou recortes sobre ele.

## Regenerar

```bash
npm run generate:divulgue
npm run validate:divulgue
```

- `generate:divulgue` recria PNGs, SVGs, PDFs, README e legendas.
- `validate:divulgue` confere dimensões, DPI, tamanho das páginas dos PDFs e decodifica cada QR.
- Para trocar domínio, UTMs, copies ou cores, edite `scripts/lib/divulgue-theme.mjs` e rode os dois comandos.
- O PDF usa Playwright/Chromium. Se necessário: `npx playwright install chromium`.

## Limitações e próximos passos

- Os PDFs não têm sangria. Se a gráfica exigir sangria, gere uma variante com 3 mm e marcas de corte.
- A conversão para CMYK não é feita automaticamente; o coral pode variar no offset.
- O QR social é compartilhado por feed/stories/X/WhatsApp. Para medir cada rede com precisão, os links das legendas usam UTMs separadas.
- Se quiser uma sequência de stories (gancho, benefícios, CTA), os SVGs e o gerador podem ser estendidos sem tocar no site.
