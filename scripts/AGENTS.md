# scripts/ — pipeline de conteúdo

Os scripts são separados por domínio e cada domínio é um workspace npm com as próprias dependências:

- `scripts/ingest/` — coleta, sincronização de perfis/posts curados, merge de chunks e autenticação (`@google/genai`, `googleapis`).
- `scripts/publish/` — publicação no Instagram e geração dos carrosséis `today`/`weekend` (`sharp`, `satori`, `react`, `qrcode`).
- `scripts/build/` — build estático, imagens, cards de compartilhamento e verificações de SEO/share.
- `scripts/marketing/` — divulgação (QR/PDF), setup da Meta e validações visuais (`playwright`, `sharp`, `satori`).
- `scripts/admin/` — painel administrativo **local** (`npm run admin`, 127.0.0.1:4317) que grava os JSONs de curadoria e de campanhas. Nenhum workflow o sobe (o `validate.yml` só roda typecheck e testes); o servidor só usa `fs`. Ver `docs/ADMIN_LOCAL.md`.
- `scripts/lib/` — funções compartilhadas entre domínios.
- `scripts/tests/<domínio>/test-*.mjs` — testes unitários organizados por domínio em `scripts/test-suites.json`.

`scripts/run-tests.mjs` executa uma suíte ou todas (`npm test`); todo `scripts/tests/**/test-*.mjs` precisa estar em pelo menos uma suíte e não pode existir `test-*.mjs` solto na raiz de `scripts/`.

## Fluxo

```text
Google Sheets (aba Perfis)
  → scripts/ingest/sync-instagram.js → scripts/ingest/instagram-profiles.json, scripts/ingest/profile-metadata.json
  → Apify (posts e slides de carrossel)
  → parser heurístico; Gemini para programações e carrosséis (com fallback)
  → src/data/instagram-events.json + public/images/instagram/
  → normalização, curadoria, deduplicação
  → build Vite + páginas estáticas + cards de compartilhamento + SEO
  → GitHub Pages
```

## Comandos

- Instalação local completa: `npm ci` (raiz + todos os workspaces). Em CI, cada pipeline instala só o workspace necessário com `npm ci -w scripts/<domínio>`; o deploy usa `npm ci --include-workspace-root -w scripts/build`.
- Testes por domínio: `npm run test:fetch` (coleta/merge), `npm run test:sync` (perfis e curadoria), `npm run test:carousel`, `npm run test:publish`, `npm run test:build` (HTML estático, imagens e share), `npm run test:app` (utilitários da SPA), `npm run test:marketing` (links, relatório e insights de patrocínio), `npm run test:insights` (suíte do `sponsor-insights.yml`) e `npm run test:parity`. Os workflows chamam só a suíte da própria pipeline; `npm test` roda todas. O job `merge` do fetch roda `npm run test:chunks` antes de unir os lotes.
- `npm run sync:instagram`: sincroniza perfis. `-- --skip-posts` não busca posts; `-- --backfill-new` processa só perfis novos (janela de 7 dias).
- `node scripts/ingest/plan-round.mjs --origin manual`: prévia da rodada, sem chamar a Apify.
- `npm run fetch:instagram`: coleta e processa posts. Carrosséis e programações de perfis culturais vão ao Gemini com todos os slides; posts simples ficam no parser heurístico.
- `npm run draft:editorial`: rascunhos de texto editorial (Gemini) em `output/editorial-drafts.json`; revise, marque `"approved": true` e rode com `-- --promote`. `-- --dry-run` não chama a API.
- `npm run ig:publish -- --dir <saída> --dry-run`: prévia da publicação no Instagram. Os workflows `publish-today.yml` (08:00 em Maceió) e `publish-weekend.yml` (sexta, 09:00) usam o Environment `instagram` e o estado em `src/data/instagram-posts.json`.
- `npm run ga4:check`: confere credenciais, API, acesso à propriedade e dimensões personalizadas do GA4 (só leitura, sem `--dry-run`).
- Patrocínios: `npm run sponsor:links`, `npm run sponsor:insights` e `npm run sponsor:report` (`-- --campaign <id>`, `--dry-run` primeiro). `sponsor-insights.yml` (a cada 6 h; só pede o Environment `instagram`, com aprovação manual, quando há mídia; fila própria, nunca `data-sync`) grava `src/data/sponsor-insights.json`; não instala workspace, o coletor só usa módulos nativos. Fluxo em `docs/ANALYTICS_SETUP.md`.
- `npm run build`: `tsc -b`, Vite, imagens, páginas estáticas, cards de compartilhamento, `verify-share` e `verify-seo`.
- Etapas isoladas: `npm run generate:static`, `npm run optimize:images`, `npm run share:static-og`, `npm run verify:seo`, `npm run verify:share`.

## Regras do pipeline

- A coleta agendada segue rodadas, prioridade e cota calculadas por `scripts/ingest/plan-round.mjs`, com estado em `scripts/ingest/collection-state.json` (gerado; não edite). Os horários em `scripts/apps-script/disparo-coleta.gs` precisam ser os de `FULL_ROUNDS` (`scripts/lib/collection-plan.mjs`); o teste confere. Ver `docs/COLETA_RODADAS.md`.
- Todo evento coletado precisa de `url` (página na aplicação, ver `AGENTS.md` raiz) e `sourceUrl` (permalink do post).
- A cada coleta o pipeline recalcula `destaque` em `src/data/instagram-events.json`: eventos do próximo fim de semana (sexta a domingo em `America/Maceio`, sem os já encerrados, mantendo a regra da madrugada de segunda) recebem `"sim"`; o resto, `"nao"`. O carrossel da home usa esses eventos por proximidade, no máximo 8. `src/data/featured-event-ids.json` é só override manual; sem destaques na janela (coleta pausada, por exemplo), entram os do fim de semana mais próximo.
- Guias editoriais: `src/data/guides.json` → `/guias/` e `/guias/<slug>/` na SPA e no estático. Cada guia declara `categories` e a lista de eventos futuros é montada no build, então guia não gera link para evento passado nem página vazia.
- Search Console: "Excluída pela tag noindex" (eventos encerrados), "Página alternativa com tag canônica adequada" (filtros da home) e "Página com redirecionamento" (`www`, barra final) são esperados. Só investigue se a URL estiver no `sitemap.xml`.
- Variáveis usadas por estes scripts: `APIFY_TOKEN`, `GEMINI_API_KEY`, `GOOGLE_CREDENTIALS`, `GOOGLE_SPREADSHEET_ID`, `GOOGLE_PROFILES_SPREADSHEET_ID`, `GOOGLE_PROFILES_SHEET_NAME`, `SITE_URL`.
