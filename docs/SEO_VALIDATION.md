# Validação de SEO — Agenda Maceió

Documento atualizado em dezembro/2026. A arquitetura mudou desde a versão
original: a home é pré-renderizada, existem landing pages de datas/categorias/
locais e o sitemap usa a URL final servida pelo GitHub Pages.

> Para validar depois de cada deploy em produção, use o checklist específico:
> [`SEO_POS_DEPLOY.md`](./SEO_POS_DEPLOY.md).

---

## 1. Arquitetura atual

### URLs canônicas

- Home: `https://agenda.maceio.br/`
- Evento: `https://agenda.maceio.br/evento/<slug>/`
- Datas:
  - `/eventos/`
  - `/eventos-hoje/`
  - `/eventos/fim-de-semana/`
  - `/eventos/proximos-7-dias/`
- Categorias: `/categorias/<slug>/`
- Dança: `/categorias/danca/<estilo>/` e `/categorias/danca/<familia>/` (2+ eventos futuros)
- Locais: `/locais/<slug>/`
- Institucionais: `/about.html`, `/contact.html`, `/terms.html`, `/privacy-policy.html`

A barra final é obrigatória em páginas de diretório. O GitHub Pages responde
`/evento/<slug>` com 301 para `/evento/<slug>/`; por isso canonical, sitemap,
OG, JSON-LD e links internos usam a versão com barra.

Filtros da home (`?categories=`, `?date=`, `?search=`, `?dance=`) são estado de interface,
não páginas de SEO: canonicalizam para `/` e recebem `noindex, follow` via
`usePageMeta` enquanto houver query string. As combinações de categoria usam
vírgulas legíveis (`?categories=FESTIVAL,TEATRO`), sem `%2C`.

### O que é gerado no build

`scripts/build/generate-static-pages.mjs`:

1. gera a home pré-renderizada com H1, introdução, categorias, datas e os 12
   próximos eventos com links;
2. gera uma página por evento em `dist/evento/<slug>/index.html`;
3. gera landing pages de datas, categorias e locais com 2+ eventos futuros;
4. gera o `sitemap.xml` (somente URLs canônicas e eventos futuros). O
   `lastmod` dos guias e do hub `/guias/` sai de `updated` em
   `src/data/guides.json` (o hub usa a maior data da coleção), e o das páginas
   institucionais sai de `src/data/static-pages.json` — atualize esse arquivo
   ao editar `about.html`, `contact.html`, `terms.html` ou
   `privacy-policy.html`. Nenhum deles usa a data do build;
5. gera `ads.txt` quando `VITE_ADSENSE_CLIENT` está configurado.

Eventos passados continuam acessíveis por links/backlinks, mas:

- não entram no sitemap;
- recebem `noindex, follow`;
- não emitem JSON-LD de `Event`;
- mostram o aviso “Evento encerrado”.

### Motivos do Search Console que são esperados

Os três motivos abaixo aparecem em “Indexação de páginas” como problema, mas
são o comportamento correto do site. **Não exigem correção.**

| Motivo no GSC | URLs típicas | Causa | Ação |
|---|---|---|---|
| Excluída pela tag "noindex" | `/evento/<slug>/` de evento encerrado | `isUpcomingDate` → `noindex, follow` no build | nenhuma |
| Página alternativa com tag canônica adequada | `/?categories=SHOW&date=all`, `/?date=today`, `http://agenda.maceio.br/` | filtros da home e variante de esquema canonicalizam para `/` | nenhuma |
| Página com redirecionamento | `https://www.agenda.maceio.br/`, `/evento/<slug>` | `www` → apex e inclusão da barra final | nenhuma |

> Não use **“Validar correção”** nesses buckets: o `noindex`/redirect é o
> comportamento correto e a validação falhará sempre. Só há problema quando uma
> URL **do `sitemap.xml`** (evento futuro ou landing page) aparece com
> `noindex`.

O ciclo é automático: o evento entra no sitemap como futuro e, quando a data
passa, o build seguinte o remove do sitemap, troca para `noindex, follow` e
remove o JSON-LD de `Event`. Por isso a contagem de “Excluída pela tag noindex”
cresce toda semana (129 de 193 páginas de evento no build de 10/12/2026), e
eventos que estavam em “Rastreada, mas não indexada no momento” migram para esse
bucket depois que acontecem.

### Meta tags e dados estruturados

Home:

- title `Eventos em Maceió: shows e agenda cultural | Agenda Maceió`;
- `WebSite` + `Organization` (com `@id`, `areaServed`, `contactPoint` e
  `publishingPrinciples` apontando para `/about.html`);
- `CollectionPage` + `ItemList` com os próximos eventos e `dateModified`;
- description/canonical/OG/Twitter próprios.

> `WebApplication` foi removido da home: o site é uma agenda/coleção de eventos,
> não um software app. Isso elimina o rich result “Software App” e o aviso
> opcional de `aggregateRating`, que não se aplica ao projeto.

Evento:

- title no formato `[Evento] em Maceió — [dia] de [mês] | Agenda Maceió`
  (`buildEventMetaTitle`);
- description de até 160 caracteres com data, local e resumo
  (`buildEventMetaDescription`);
- canonical, OG e Twitter próprios;
- `Event` com `PostalAddress`, `startDate`, `eventStatus`,
  `eventAttendanceMode`, `image` e `offers` somente quando o preço é conhecido;
- `BreadcrumbList` de três níveis: Home > Categoria > Evento;
- `WebApplication` não é usado em nenhuma página do site.

Landing pages:

- title/description/canonical/OG próprios;
- `CollectionPage` + `ItemList` + `BreadcrumbList`, com `dateModified`;
- H2 da lista (`listHeading`) e “Agenda atualizada em …” com a data do build em
  `America/Maceio`;
- HTML pré-renderizado com H1, introdução e lista de eventos.

### Imagens

`scripts/build/optimize-images.mjs` roda depois do `vite build`:

- reencoda as imagens de `dist/images/instagram` para até 1200 px de largura e
  qualidade 78 (fallback JPEG, mesmos caminhos e URLs);
- gera variantes WebP em 320/640/960/1200 px ao lado da base
  (`foto-640.webp`), sem ampliar o original;
- a SPA (`EventImage`) e as páginas estáticas usam `<picture>` + `srcset` +
  `sizes`; em desenvolvimento não há variantes e a base JPEG é usada;
- o preload da home usa o primeiro destaque do fim de semana (o slide ativo do
  carrossel) com `imagesrcset`/`imagesizes`, e o do detalhe usa o flyer do
  evento; o carrossel só baixa o slide ativo e os vizinhos;
- o hero pré-renderizado (home e evento) usa `decoding="sync"` e `src/main.tsx`
  só monta o React depois que o `PerformanceObserver` confirma o hero como
  candidato a LCP (com timeout de 800 ms e fallback para navegadores sem LCP).

### Acessibilidade e performance

- H1 na home (apenas para leitores de tela), visível nos eventos e nas landing pages;
- skip links, landmarks e foco gerenciado;
- imagens com dimensões explícitas e lazy/eager conforme prioridade;
- `prefers-reduced-motion` desativa scroll suave e animações de sheet/toast;
- Lighthouse CI exige performance ≥ 0,9, acessibilidade ≥ 0,95 e SEO ≥ 0,9.

---

## 2. Validação local

```bash
npm install
npm run build
```

O build executa, nesta ordem:

```text
tsc -b
vite build
node scripts/build/optimize-images.mjs
node scripts/build/generate-static-pages.mjs
node scripts/build/verify-share.mjs
node scripts/build/verify-seo.mjs
```

### Verificações específicas

```bash
npm run verify:share   # OG, aliases e dimensões dos cards
npm run verify:seo     # canonical, sitemap, H1, title/description, Event, noindex
npm run optimize:images
```

O `verify:seo` falha se:

- uma URL do sitemap não existir no `dist`;
- o canonical não for igual à URL do sitemap;
- um evento passado estiver no sitemap;
- houver `lastmod` futuro;
- uma página indexável tiver `noindex`, mais de um H1 ou title/description
  ausente;
- um evento futuro não tiver JSON-LD de `Event`;
- uma landing page não tiver `CollectionPage`/`BreadcrumbList`;
- um evento passado ainda tiver JSON-LD de `Event` ou não tiver `noindex`.

### Inspeção manual

```bash
npm run preview
```

Verificar:

- `http://localhost:4173/` mostra os eventos no HTML inicial (View Source);
- `http://localhost:4173/eventos-hoje/`;
- `http://localhost:4173/categorias/shows/`;
- `http://localhost:4173/locais/<slug>/`;
- `http://localhost:4173/evento/<slug>/`;
- `http://localhost:4173/sitemap.xml`;
- `http://localhost:4173/robots.txt`.

### Testes

```bash
npm test
npm run test:e2e
npm run lint
```

Os testes E2E cobrem:

- navegação SPA atualizando title/canonical;
- breadcrumb e eventos relacionados no detalhe;
- landing pages de data, categoria e local com canonical próprio;
- rodapé apontando para as landing pages;
- ausência de overflow horizontal;
- alvos de toque ≥ 44 px.

---

## 3. Validação externa (pós-deploy)

### Google Search Console

1. Verificar a propriedade `agenda.maceio.br` (DNS ou meta tag).
2. Enviar `https://agenda.maceio.br/sitemap.xml`.
3. Inspecionar a home, um evento futuro e uma landing page.
4. Acompanhar:
   - “Páginas” (indexadas, descobertas, soft 404, canonical diferente);
   - “Consultas” (não-marca × marca);
   - “Experiência” / Core Web Vitals;
   - “Melhorias” de dados estruturados.

### Bing Webmaster Tools

1. Verificar o site.
2. Enviar o sitemap.
3. Configurar IndexNow (chave em `public/<chave>.txt` + POST das URLs novas).

### Rich Results Test / Schema Markup Validator

Validar:

- `https://agenda.maceio.br/evento/<slug>/` → `Event` + `BreadcrumbList`;
- `https://agenda.maceio.br/categorias/shows/` → `CollectionPage` +
  `BreadcrumbList`.

### Open Graph

- opengraph.xyz
- Facebook Sharing Debugger
- WhatsApp: o card da home é quadrado (1200×1200) e o de evento é 1200×630.

### Core Web Vitals

- PageSpeed Insights / Chrome UX Report;
- Lighthouse mobile;
- comparar antes/depois da otimização de imagens.

Referência local (Lighthouse mobile 13.8, `vite preview` sem GA4/AdSense):

- antes (15/12/2026): performance 0,69–0,72, LCP 7,1–8,7 s, imagens ~1,6 MB;
- depois do pipeline responsivo + hero pré-renderizado + entrada enxuta:
  performance 0,95–0,99 em execuções sem carga concorrente, LCP **1,19–1,64 s**
  (hero estático nas três execuções), FCP 0,81 s, CLS < 0,03 e total ~555 KiB;
- o TBT é sensível a outros apps disputando CPU/GPU no Windows; rode
  `npm run lighthouse` com a máquina ociosa e sem processos Chrome
  `lighthouse.*` órfãos de execuções anteriores.

---

## 4. Checklist pré-deploy

```text
☐ npm run build sem erros
☐ verify-seo OK
☐ verify-share OK
☐ npm test OK
☐ npm run test:e2e OK
☐ npm run lint OK
☐ sitemap sem eventos passados e sem lastmod futuro
☐ canonical com barra final nos eventos
☐ landing pages no sitemap
☐ imagens abaixo de 500 KB (aviso do verify-seo)
☐ 404 retorna HTTP 404 e noindex
```

---

## 5. Checklist pós-deploy

```text
☐ https://agenda.maceio.br responde 200
☐ http://agenda.maceio.br redireciona 301 para HTTPS
☐ https://www.agenda.maceio.br tem certificado válido e redireciona para o apex
☐ sitemap acessível e aceito no Search Console
☐ evento futuro indexável e com Event válido
☐ evento passado com noindex e sem Event
☐ landing pages indexáveis e com canonical próprio
☐ cards OG corretos no WhatsApp/Facebook/X
☐ Core Web Vitals dentro da meta
```

> **HTTPS:** o “Enforce HTTPS” está ativo no GitHub Pages. O apex redireciona
> HTTP → HTTPS e `https://www.agenda.maceio.br/` redireciona para o apex
> (confirmado no GSC em 03/12/2026, no bucket “Página com redirecionamento”).

---

## 6. Manutenção

| Ação | Frequência | Onde |
|---|---|---|
| Revisar Search Console | Semanal | Search Console |
| Revisar títulos/descrições editoriais | A cada sync | `editorial-titles.json` / `editorial-notes.json` |
| Revisar eventos passados | A cada sync | build automático |
| Revisar CWV/Lighthouse | Mensal | PageSpeed/LHCI |
| Atualizar guias sazonais | Mensal | conteúdo editorial |
| Revisar backlinks/parcerias | Mensal | planilha/CRM |
| Validar schema após mudanças | A cada PR de SEO | `verify:seo` + Rich Results |

---

## 7. Lacunas conhecidas / próximos passos

1. **Imagens responsivas:** o pipeline gera quatro variantes WebP
   (320/640/960/1200) e o preload usa o mesmo `selectWeekendHighlights` do
   carrossel; o hero pré-renderizado da home pinta antes de o React montar (ver
   `src/main.tsx`). Ainda restam dois pontos: (a) a variante 960w é escolhida
   para cards de 378 px em DPR 1,75 (660 px reais); uma variante ~768w evitaria
   ~47 KB por card; (b) o CSS de entrada ainda bloqueia a renderização (~180 ms
   no Lighthouse) e pode ser inlinado no HTML crítico.
2. **Carrossel:** os clones triplicam o DOM e as imagens vizinhas carregam
   mesmo com `LOAD_RADIUS = 1`; virtualizar evita manter 24 slides no DOM.
3. **Cobertura editorial:** nem todos os eventos têm título/nota próprios;
   ampliar a curadoria reduz conteúdo duplicado do Instagram.
4. **Preço/ingresso:** a maior parte dos eventos está como “Consulte”; enriquecer
   preço e `ticketUrl` melhora CTR e dados estruturados.
5. **Backlinks locais:** produtores, casas e imprensa ainda são o maior vetor de
   autoridade.
6. **`www`:** resolver certificado/redirect conforme seção 5.
7. **Alias de slug:** `generateEventSlug` usa o título final, então reescrever o
   título editorial de um evento já publicado muda a URL e gera 404. Antes de
   retitular eventos antigos, criar um mapa `slug antigo → slug novo` (redirect
   estático + `canonical`) ou preservar o slug em `event-overrides.json`.
8. **Texto longo de categoria:** as landings de `/categorias/` têm H2, data de
   atualização e `CollectionPage`, mas ainda não têm conteúdo editorial próprio
   (histórico do gênero, casas, dicas). É a próxima alavanca de relevância para
   “shows em Maceió” e “eventos em Maceió”.
