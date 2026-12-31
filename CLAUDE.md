# CLAUDE.md

As regras do projeto (invariantes, definição de pronto, convenções) estão em `AGENTS.md` e valem integralmente aqui:

@AGENTS.md

Regras locais complementares: `scripts/AGENTS.md` (pipeline de conteúdo) e `src/data/AGENTS.md` (curadoria editorial). Leia o da pasta antes de mexer nela.

## Mapa rápido

```text
Google Sheets (Perfis/Posts) ─ sync-profiles.yml (3h) ─▶ scripts/ingest/instagram-profiles.json, curated-posts.json
Apify + parser + Gemini ───── fetch-instagram.yml (5x/dia) ─▶ src/data/instagram-events.json + public/images/instagram/
                                                          │  (commit [skip ci]; deploy dispara por workflow_run)
src/data/allEvents.ts  ◀── SPA (Vite/React)               │
scripts/lib/events.mjs ◀── build estático (scripts/build) ─▶ dist/ → GitHub Pages (deploy.yml)
dist + src/data ─ publish-today/weekend.yml ─▶ carrosséis do Instagram (Environment `instagram`)
```

- **SPA:** `src/main.tsx` → `src/App.tsx` (rotas lazy: `/`, `/evento/:slug`, `/eventos*`, `/categorias/:slug`, `/categorias/danca/:slug`, `/locais/:slug`, `/guias*`). Páginas em `src/pages/`, lógica pura em `src/utils/`, consentimento/tema em `src/context/`, AdSense/GA4 em `src/lib/`.
- **Eventos:** `src/data/allEvents.ts` aplica overrides (`event-overrides.json`, `category-overrides.json`, `dance-style-overrides.json`), títulos/descrições/notas editoriais, `hidden-event-ids.json`, filtro de cidade e dedupe. `scripts/lib/events.mjs` (`buildEvents`) é o espelho Node para o build estático; qualquer mudança vai nos dois lados, e `npm run test:parity` confere.
- **Datas:** `src/utils/date.ts` ↔ `scripts/lib/events.mjs` (`generateEventSlug`, regra da madrugada `MADRUGADA_CUTOFF_HOUR = 6`, `MADRUGADA_CATEGORIES`). Sempre `America/Maceio`; a data do build entra na SPA como `__BUILD_DATE__` (`vite.config.ts`).
- **Categorias:** hoje o enum vive em `src/types/event.ts` (`EventCategory` + `CATEGORY_CONFIG`) e `CATEGORY_LABELS` em `scripts/lib/events.mjs`.
- **Consentimento:** `vite.config.ts` injeta o bootstrap do Consent Mode/GA4; `stored.version` ali precisa acompanhar `CONSENT_VERSION` em `src/context/ConsentProvider.tsx`.

## Comandos do dia a dia

```bash
npm ci                     # raiz + todos os workspaces (scripts/ingest|publish|build|marketing)
npm run dev                # http://localhost:5173
npm run admin              # painel local http://127.0.0.1:4317 (grava JSONs de src/data/)
npm run validate           # lint + admin:typecheck + testes + build — gate obrigatório
npm run test:<suíte>       # app | build | fetch | sync | carousel | publish | parity | admin
node --test scripts/tests/app/test-date-utils.mjs   # um arquivo de teste isolado
npm run test:e2e           # Playwright, 4 viewports mobile (Chromium), sobe o dev server sozinho
npx playwright test e2e/mobile.spec.ts --project=iphone-se-320
```

Teste novo: crie `scripts/tests/<domínio>/test-*.mjs` (runner `node --test`) **e** registre-o em `scripts/test-suites.json`, senão `npm test` falha.

## Armadilhas conhecidas

- O ambiente é WSL acessado pelo Windows (`\\wsl.localhost\...`): `git` pode recusar com "dubious ownership"; rode git de dentro do WSL ou peça ao usuário para adicionar `safe.directory`. O WebKit do Playwright não roda no WSL, por isso os projetos forçam Chromium.
- `dist/`, `out/`, `output/`, `test-results/` e `.lighthouseci/` são saídas geradas. Não edite nem versione.
- Não leia nem imprima `.env`/`.env.local`; use `.env.example` como referência.
- **Docs à frente do código:** `AGENTS.md`, `src/data/AGENTS.md` e o README citam `src/data/taxonomy.json`, `taxonomy-overrides.json`, `docs/PLANO_TAXONOMIA_EVENTOS.md`, o script `audit:taxonomy` e as categorias novas (Festas e Shows, Teatros e Espetáculos…). Nada disso existe neste checkout; o código ainda usa o enum antigo (`SHOW`, `SAMBA`, `PAGODE`…). Confirme com o usuário antes de assumir qualquer um dos dois lados.
