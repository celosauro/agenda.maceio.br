# Agenda Maceió — instruções para agentes

Agenda cultural de Maceió. SPA React 19 + TypeScript + Vite (Tailwind 4) que também gera HTML estático por evento e por coleção. SEO, acessibilidade e mobile são requisitos, não extras. Node 22+, `npm ci` para instalar. Código e documentação em português.

## Invariantes — quebrar aqui é bug
- **Paridade SPA × HTML estático:** `src/data/allEvents.ts` e `scripts/lib/events.mjs` aplicam a mesma regra de datas, dedupe, ocultação, títulos editoriais e ordenação. `npm test` já roda `test:parity`; se falhar, as duas cópias divergiram.
- **Testes por domínio:** `scripts/test-suites.json` define as suítes de `test:app`, `test:build`, `test:fetch`, `test:sync`, `test:carousel`, `test:publish` e `test:parity`. `npm test` roda todas e falha se algum `scripts/tests/**/test-*.mjs` ficar fora do manifesto. Workflows de coleta, sincronização e publicação rodam apenas a própria suíte; não volte a chamar `npm test` dentro dessas pipelines.
- **Dependências por domínio:** `scripts/ingest`, `scripts/publish`, `scripts/build` e `scripts/marketing` são workspaces npm independentes. Pipelines instalam só o workspace necessário (`npm ci -w scripts/<domínio>`); o deploy instala raiz + `scripts/build`. Não adicione dependência de um domínio no `package.json` raiz nem em outro workspace sem necessidade.
- **Fuso:** hoje, futuro e passado sempre em `America/Maceio`. Nunca usar o TZ da máquina de build.
- **Cidade:** o descarte de eventos de fora de Maceió mora em `scripts/lib/local-events.mjs` e no espelho em `allEvents.ts`; `cityOverride` (posts curados) dispensa o filtro. Cidades da região metropolitana são válidas.
- **Link do evento:** cada evento coletado carrega `url` = `${SITE_URL}/evento/<slug>/`, com o slug de `generateEventSlug` (`src/utils/date.ts` e `scripts/lib/events.mjs`). Não confundir com `sourceUrl`, o permalink do post.
- **`dist/` é saída gerada:** nunca editar à mão; regenere com o build.
- **Segredos:** `.env*` nunca versionado. `.env.example` é o contrato de configuração.
- **Privacidade:** AdSense só depois de consentimento e com conteúdo elegível; iframe de feedback só depois de ação explícita do usuário. Não contornar em dev nem em produção.
- **Serviço externo:** rode com `-- --dry-run` primeiro. Em retry, nunca chamar `media_publish` automaticamente.

## Definição de pronto
1. `npm run validate` verde (lint + testes + build). A PR roda `Validate PR` (`validate.yml`) com o mesmo gate; build quebrado barra o deploy.
2. Mexeu em interface? `npm run test:e2e` (Playwright, mobile-first).
3. Mexeu em performance? `npm run lighthouse`.
4. Mexeu em SEO ou compartilhamento? `npm run verify:seo` e `npm run verify:share`.

## Antes de alterar, leia
| Área | Fonte de verdade |
| --- | --- |
| Coleta e pipeline de dados | `docs/COLETA_RODADAS.md`, `docs/APIFY_SETUP.md`, `docs/GOOGLE_SHEETS_SETUP.md` |
| Publicação no Instagram | `docs/INSTAGRAM_PUBLISHING.md` |
| Patrocínios (campanhas, UTM, relatório) | `docs/PATROCINIOS.md`, `docs/ANALYTICS_SETUP.md` |
| Taxonomia | `src/data/taxonomy.json`, `docs/PLANO_TAXONOMIA_EVENTOS.md` |
| SEO | `docs/SEO_PLAYBOOK.md`, `docs/SEO_VALIDATION.md` |
| Painel administrativo local | `docs/ADMIN_LOCAL.md` |
| Estrutura e scripts | `README.md`, `package.json`, `scripts/test-suites.json` |

## Convenções
- **UI:** mobile primeiro, sem overflow horizontal, alvos de toque ≥ 44×44 px, navegação por teclado, gestão de foco, links de salto, `prefers-reduced-motion` e ARIA em diálogos, carrosséis e filtros.
- **Cards de compartilhamento:** mudou o visual? Suba `SHARE_TEMPLATE_VERSION` em `scripts/lib/share-theme.mjs` e rode `npm run share:static-og`.
- **PR:** título `[tipo]: resumo curto` e descrição com o que mudou, impacto e validações executadas.
