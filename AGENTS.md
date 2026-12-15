# Guia de contribuição — Agenda Maceió
- A validação é local: rode `npm run validate` (lint + testes + build) antes do push. Não há workflow de CI por push; o deploy no GitHub Pages roda `npm run build` antes de publicar.
- `npm run test:parity` verifica a paridade entre os eventos da SPA e do HTML estático e já está incluso em `npm test`.

## Visão geral

Agenda Maceió é uma agenda cultural de Maceió. É uma SPA React que também gera HTML estático para eventos e páginas de coleção, com foco em SEO, acessibilidade e experiência mobile.

Stack principal:

- Node.js 22+ e npm (use `npm ci` para uma instalação reproduzível);
- React 19, TypeScript, Vite e React Router;
- Tailwind CSS 4 e Lucide React;
- ESLint, testes Node e Playwright;
- scripts Node para ingestão, conteúdo estático, imagens, compartilhamento e validações de SEO.

O código e a documentação do projeto são escritos em português.

## Estrutura e responsabilidades

- `src/`: aplicação React; componentes, páginas, contextos, hooks, utilitários, tipos e dados editoriais.
- `scripts/`: automações de build e pipeline de conteúdo; funções compartilhadas pertencem a `scripts/lib/`; os testes unitários do pipeline são `scripts/test-*.mjs`.
- `public/`: ativos estáticos, páginas institucionais e arquivos públicos do domínio. Os kits de divulgação são ativos de publicação, não saídas de build.
- `docs/`: guias operacionais e de integrações. Consulte a documentação específica antes de alterar SEO, Apify, Google Sheets ou divulgação.
- `.github/workflows/`: deploy no GitHub Pages, sincronização de perfis e coleta de eventos do Instagram.
- `dist/`: saída gerada. Nunca edite manualmente nem trate como fonte de verdade; regenere com o build.

## Fluxo de conteúdo e dados

```text
Google Sheets (aba Perfis)
  → scripts/sync-instagram.js
  → scripts/instagram-profiles.json e scripts/profile-metadata.json
  → Apify (posts e slides de carrossel)
  → parser heurístico; Gemini para programações/carrosséis e fallback
  → src/data/instagram-events.json e public/images/instagram/
  → normalização, curadoria e deduplicação
  → build Vite + páginas estáticas + cards de compartilhamento + SEO
  → GitHub Pages
```

- `npm run sync:instagram` sincroniza perfis; acrescente `-- --skip-posts` para não buscar posts ou `-- --backfill-new` para processar somente perfis novos (janela de 7 dias).
- `npm run fetch:instagram` coleta e processa posts. Carrosséis e programações de perfis culturais são enviados ao Gemini com todos os slides; posts simples continuam no parser heurístico.
- Ao coletar eventos, cada evento deve retornar também o link da sua página na aplicação: `${SITE_URL}/evento/<slug>/`, com o `slug` gerado a partir da data e do título (mesmo formato de `generateEventSlug` em `src/utils/date.ts` e `scripts/lib/events.mjs`, ex.: `15-01-2025-show-do-safadao`). Esse link precisa ser preservado na normalização, deduplicação e curadoria, sem confundir com `sourceUrl`, que continua sendo o permalink do post de origem.
- Use `-- --dry-run` ao apenas validar qualquer fluxo que acesse serviços externos ou possa alterar dados.
- A curadoria manual usa `src/data/editorial-notes.json`, `src/data/editorial-titles.json`, `src/data/editorial-descriptions.json`, `src/data/event-overrides.json`, `src/data/category-overrides.json`, `src/data/hidden-event-ids.json` e, opcionalmente, `src/data/featured-event-ids.json`. Posts específicos de perfis que não ficam em Maceió são listados na aba `Posts` da planilha e exportados para `src/data/curated-posts.json`; esses eventos recebem `cityOverride` e dispensam o filtro automático de cidade. A cada coleta, o pipeline recalcula `destaque` em `src/data/instagram-events.json`: eventos do próximo fim de semana (sexta a domingo em `America/Maceio`, excluindo os já encerrados e mantendo a regra da madrugada de segunda) recebem `"sim"`; os demais, `"nao"`. O carrossel da home usa esses eventos ordenados por proximidade, limitados a 8. `featured-event-ids.json` serve apenas como override manual; sem destaques na janela (por exemplo, coleta pausada), entram automaticamente os eventos do fim de semana mais próximos. Revise títulos, descrições, imagens e direitos de uso antes de publicar.
- Os guias editoriais ficam em `src/data/guides.json` e são publicados em `/guias/` e `/guias/<slug>/` (SPA e HTML estático). Cada guia declara `categories`; a lista de eventos futuros é montada no build, então guias não geram links para eventos passados nem páginas vazias.
- A publicação no Instagram é feita por `scripts/publish-instagram.mjs` e pelos workflows `publish-today.yml` (Rola hoje, 08:00 em Maceió) e `publish-weekend.yml` (sexta, 09:00), ambos com aprovação no Environment `instagram`, estado em `src/data/instagram-posts.json` e guia em `docs/INSTAGRAM_PUBLISHING.md`. Rode `npm run ig:publish -- --dir <saída> --dry-run` antes de publicar e nunca chame `media_publish` automaticamente em retry.

## Regras técnicas obrigatórias

### Eventos, datas e SEO

- Ao alterar normalização de datas, deduplicação, ocultação, títulos editoriais ou ordenação, mantenha `src/data/allEvents.ts` e `scripts/lib/events.mjs` com a mesma regra. A aplicação e a geração estática precisam produzir a mesma lista de eventos.
- Eventos claramente de outra cidade são descartados na coleta e na publicação por `scripts/lib/local-events.mjs`; a regra espelhada em `src/data/allEvents.ts` precisa acompanhar, inclusive o bypass `cityOverride` dos posts curados. Cidades da região metropolitana seguem válidas; ajuste `NON_LOCAL_CITIES` quando a curadoria mudar.
- Use `America/Maceio` ao decidir o que é hoje, futuro ou passado. Não dependa do fuso horário da máquina de build.
- Preserve URLs canônicas, metatags Open Graph/Twitter, JSON-LD `Event`, sitemap e as regras de `noindex` para visualizações filtradas e eventos passados. Para mudanças que afetem isso, rode `npm run verify:seo` e `npm run verify:share`.
- No Search Console, "Excluída pela tag noindex" (eventos encerrados), "Página alternativa com tag canônica adequada" (filtros da home) e "Página com redirecionamento" (`www`, barra final) são esperados. Só investigue se a URL afetada estiver no `sitemap.xml`.
- Se alterar o visual dos cards de compartilhamento, atualize `SHARE_TEMPLATE_VERSION` em `scripts/lib/share-theme.mjs` e gere novamente o fallback com `npm run share:static-og`.

### Interface, acessibilidade e privacidade

- Mobile é requisito de primeira classe. Preserve layouts sem overflow horizontal, alvos de toque de ao menos 44×44 px, navegação por teclado, gerenciamento de foco, links de salto e compatibilidade com `prefers-reduced-motion`.
- Mantenha atributos semânticos e acessíveis (rótulos, roles, estados ARIA) ao criar ou modificar interações, diálogos, carrosséis e filtros.
- O AdSense só pode carregar após consentimento apropriado e com conteúdo elegível. O iframe de feedback só pode carregar depois de uma ação explícita do usuário. Não contorne essas proteções em desenvolvimento ou produção.

## Desenvolvimento e validação

```bash
npm ci                 # instalar dependências conforme o lockfile
npm run dev            # servidor Vite local
npm run lint           # ESLint
npm test               # testes Node do pipeline e utilitários
npm run validate       # lint + testes + build (execute após qualquer alteração)
npm run test:e2e       # testes Playwright mobile-first
npm run build          # typecheck, Vite, imagens, HTML estático, cards e verificações
npm run lighthouse     # gate local de Lighthouse (mobile)
```

`npm run build` executa `tsc -b`, constrói a aplicação, otimiza imagens, gera páginas estáticas e mídias de compartilhamento, e valida compartilhamento e SEO. Execute pelo menos `npm run lint` e o teste pertinente à mudança; para mudanças em conteúdo, rotas, metadados, imagens ou build, prefira validar com `npm run build`.

**Após qualquer alteração no projeto, execute `npm run validate` antes de commitar ou dar push.** Ele roda lint, testes (incluindo a paridade entre SPA e HTML estático) e build. Se a mudança afetar interface, rode também `npm run test:e2e`; se afetar performance, rode `npm run lighthouse`.

Os testes Playwright usam Chromium e breakpoints móveis críticos. Em WSL, não presuma que WebKit esteja disponível localmente.

## Ambiente, segredos e CI

- Nunca versione `.env`, `.env.local`, tokens, chaves ou credenciais. Use `.env.example` como contrato de configuração e mantenha valores reais apenas no ambiente local ou em GitHub Secrets/Variables.
- Variáveis de integração incluem `APIFY_TOKEN`, `GEMINI_API_KEY`, `GOOGLE_CREDENTIALS`, `GOOGLE_SPREADSHEET_ID`, `GOOGLE_PROFILES_SPREADSHEET_ID` e `GOOGLE_PROFILES_SHEET_NAME`.
- Variáveis públicas/configuração de build incluem `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_SLOT_HOME`, `VITE_ADSENSE_SLOT_DETAIL`, `VITE_FEEDBACK_FORM_URL`, `VITE_SHARE_VERSION` e `SITE_URL`.
- O deploy é acionado por push em `main` e após o workflow de coleta de eventos. Os workflows de sincronização e coleta podem commitar dados automaticamente; não altere sua concorrência ou política de commits sem considerar ambos.
- A validação de código é local (`npm run validate`); não há workflow de CI por push. O `deploy.yml` apenas constrói e publica, então um build quebrado impede a publicação.

## Convenções de colaboração
- Depois de qualquer alteração, execute `npm run validate` antes de commitar ou dar push.
- Ao abrir um pull request, use `[tipo]: resumo curto` no título e preencha a descrição técnica, impacto e validações do template.

