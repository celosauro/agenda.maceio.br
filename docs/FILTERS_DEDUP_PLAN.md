# Plano de deduplicação e organização dos filtros — Agenda Maceió

Objetivo: eliminar controles de data duplicados entre home e páginas de coleção,
unificar ordem e rótulos dos filtros e preservar a estratégia de SEO vigente
([`SEO_PLAYBOOK.md`](./SEO_PLAYBOOK.md)).

> **Revisão (dez/2026):** o filtro "Quando" foi reduzido a quatro opções —
> Hoje, Fim de semana, Próximos 7 dias (padrão) e Qualquer data — e a busca
> passou a ser um modo sem data, que pesquisa todos os eventos futuros. As
> seções 1–3 preservam o diagnóstico original; a fonte de verdade atual é a
> seção 4.

---

## 1. Diagnóstico (estado atual)

Hoje a mesma intenção ("ver eventos de hoje", "ver tudo"…) aparece em **três
controles de data sobrepostos**, com ordens e rótulos diferentes:

| # | Local | Controle | Opções (ordem atual) | Comportamento |
|---|---|---|---|---|
| 1 | Home, abaixo do H1 (`src/pages/HomePage.tsx:182-197`) | 4 pills-link | Hoje, Fim de semana, Próximos 7 dias, Todos os eventos | Navega para landing pages SEO (`/eventos-hoje/`…) |
| 2 | Home, card desktop + sheet mobile (`src/components/FilterBar.tsx:16-23`) | Radiogroup "Quando" | Próximos dias, Hoje, Amanhã, Este fim de semana, Semana que vem, Qualquer data | Aplica query string (`?date=today`) na própria home |
| 3 | Coleção, topo (`src/pages/CollectionPage.tsx:111-125`) **e** bloco "Outras datas" (`:173-186`) | Pills-link (duas vezes) | Todos, Hoje, Fim de semana, Próximos 7 dias (ordem do JSON) | Navega entre landings; o bloco inferior duplica o superior |

Problemas concretos:

- **Duplicidade na home**: pills do topo ≈ subconjunto do "Quando". Clicar
  "Hoje" no topo leva a uma página sem filtro de categoria/busca; clicar "Hoje"
  no card filtra a home. Mesma intenção, duas experiências e dois resultados
  de URL (`/eventos-hoje/` indexável vs `/?date=today` noindex).
- **Duplicidade na coleção**: "Outras datas" repete exatamente os pills do topo
  (menos a página atual, que já aparece destacada no topo).
- **Ordens inconsistentes**: três ordens diferentes para as mesmas intenções;
  "Próximos dias" (padrão) aparece antes de "Hoje", quebrando a linha do tempo.
- **Rótulos inconsistentes**: "Próximos 7 dias" vs "Próximos dias";
  "Fim de semana" vs "Este fim de semana"; "Todos os eventos" vs "Todos" vs
  "Qualquer data".
- **Breadcrumb repete o H1** verbatim nas páginas de coleção
  ("Eventos hoje em Maceió" duas vezes seguidas).

O que **não** é duplicidade e deve ser preservado:

- Landing pages SEO (`/eventos/`, `/eventos-hoje/`, `/eventos/fim-de-semana/`,
  `/eventos/proximos-7-dias/`, `/categorias/*`, `/locais/*`): URLs estáveis,
  canonical próprio e conteúdo único — pilar do playbook de SEO.
- Links do rodapé e cross-links entre coleções: internal linking de SEO.
- Filtro de categorias da home ("Explore por categoria"): único controle de
  categoria da home; nas coleções, a seção homônima é navegação entre landings.

---

## 2. Princípios da solução

1. **Landing = página SEO; query string = atalho de UI** (regra do playbook).
   Nenhuma URL, canonical ou regra de indexação muda.
2. **Uma intenção, um controle por página.** Na home, o card de filtros é o
   único controle de data; nas coleções, os pills do topo são a única
   navegação entre datas.
3. **Fonte única de verdade** para ordem e rótulos de data, compartilhada por
   home, sheet mobile, coleções e gerador estático.
4. **Decisão aprovada**: remover os pills do topo da home (opção escolhida);
   o internal linking home → landings passa a ser garantido pelo rodapé.

---

## 3. Estado alvo

**Home (`/`)**

```
H1 "Eventos em Maceió" + intro
Carrossel de destaques
Card único de filtros (desktop) / sheet (mobile):
  ├─ Quando: Hoje · Amanhã · Fim de semana · Próximos 7 dias · Semana que vem · Qualquer data
  └─ Explore por categoria: Show · Teatro · Festival · Stand-up · Exposição · Cinema · Dança · Barzinho
Lista de eventos
```

Sem pills de data abaixo do H1. Todo filtro de data age na própria lista.

**Coleção (`/eventos-hoje/`, `/eventos/`, `/categorias/*`, `/locais/*`)**

```
Breadcrumb: Agenda Maceió › Hoje        (shortLabel, sem repetir o H1)
H1 + intro
Pills de data: Hoje · Fim de semana · Próximos 7 dias · Todos   (atual destacado)
Lista de eventos
Explore por categoria (cross-links)     ← mantido
                                        ← "Outras datas" REMOVIDO
```

**Rodapé**: passa a linkar as 4 landings de data (hoje falta "Próximos 7 dias").

---

## 4. Ordem e rótulos canônicos

Ordem temporal única, do mais imediato ao mais abrangente:

| Ordem | `DateFilter` | Rótulo no filtro "Quando" (UI) | `shortLabel` da landing (navegação) |
|---|---|---|---|
| 1 | `today` | Hoje | Hoje |
| 2 | `weekend` | Fim de semana | Fim de semana |
| 3 | `next-days` | Próximos 7 dias (padrão) | Próximos 7 dias |
| 4 | `all` | Qualquer data | Todos |

Notas:

- O padrão é **`next-days`**. A janela de 7 dias reflete exatamente
  `isWithinNextDays(date, days = 7)` e casa com a landing correspondente.
- `tomorrow` foi removido por ser subconjunto de `next-days`;
  `next-week` e `next-30-days` foram removidos por se sobreporem a `all`
  (e o último, na prática, já mostrava quase toda a agenda).
- Links antigos continuam funcionando via `resolveDateFilter`:
  `tomorrow` → `next-days`; `next-week` e `next-30-days` → `all`.
- "Fim de semana" usa a mesma janela de sexta a domingo da landing; quando o
  dia atual está nela, o fim de semana em curso é o exibido.
- "Todos" (navegação entre páginas) vs "Qualquer data" (valor de filtro) é uma
  distinção intencional: contextos diferentes, ordem relativa idêntica.
- A **busca é um modo sem data**: ignora/remove `?date=` e pesquisa todos os
  eventos futuros. O filtro "Quando" não é exibido nesse modo.
- Pills das coleções (4 landings) seguem a mesma ordem relativa:
  **Hoje · Fim de semana · Próximos 7 dias · Todos**.

---

## 5. Execução por fase

### Fase 1 — Fonte única de verdade (base, sem mudança visual)

- [x] **1.1** Criar `src/utils/dateFilters.ts` exportando `DATE_FILTERS`
  (array ordenado `{ value: DateFilter; label: string }[]` conforme seção 4).
- [x] **1.2** `src/components/FilterBar.tsx`: remover o array local
  `DATE_FILTERS` (linhas 16-23) e importar do novo módulo. Manter o re-export
  em `src/components/index.ts` apontando para a nova origem (API pública
  inalterada).
- [x] **1.3** `src/data/landing-pages.json`: reordenar o array `dates` para
  `today, weekend, next-days, all` (hoje: `all, today, weekend, next-days`).
  Conferir `shortLabel`: Hoje / Fim de semana / Próximos 7 dias / Todos.
  **Nenhuma URL ou texto de SEO muda.**
- [x] **1.4** Verificar consumidores da ordem do JSON:
  `CollectionPage.tsx` (pills) e `scripts/build/generate-static-pages.mjs`
  (nav "Datas:" e sitemap) iteram o array diretamente — a nova ordem propaga
  sozinha. O script indexa por `key` via `Map`, não por posição: sem quebra.

### Fase 2 — Home: um único controle de filtros

- [x] **2.1** `src/pages/HomePage.tsx`: remover o bloco
  `<nav aria-label="Explorar a agenda">` (linhas 182-197) e os imports que
  ficarem sem uso (`Link`, `datePath`).
- [x] **2.2** Inverter a ordem dentro do card desktop e do sheet mobile:
  **"Quando" primeiro**, divider, depois "Explore por categoria" (data é a
  intenção primária; mantém as duas superfícies idênticas).
- [x] **2.3** `src/components/Footer.tsx`: acrescentar
  `{ label: 'Próximos 7 dias', to: datePath('next-days') }` em `EXPLORE_LINKS`
  (linhas 24-29) — garante link interno da home para as 4 landings de data
  após a remoção dos pills.
- [x] **2.4** Conferir que o skip link "Ir para os filtros" continua apontando
  para `#event-filters` (o card permanece com esse id) e que o gatilho fixo
  mobile não muda.

### Fase 3 — Coleções: remover redundância interna

- [x] **3.1** `src/pages/CollectionPage.tsx`: remover o bloco "Outras datas"
  (h2 + nav, linhas 173-186) e a variável `otherDates` (linha 51). Os pills do
  topo já cumprem esse papel, com a página atual destacada.
- [x] **3.2** Breadcrumb (linhas 93-95): usar `page.shortLabel ?? page.h1` no
  item atual — nas páginas de data exibe "Agenda Maceió › Hoje" em vez de
  repetir o H1 inteiro. Categorias/locais (sem `shortLabel`) seguem com o h1.
  O JSON-LD `BreadcrumbList` do gerador estático continua usando o h1 completo
  (sem impacto de SEO).
- [x] **3.3** Manter intactos: pills do topo (ordem nova vinda do JSON) e a
  seção "Explore por categoria" (único cross-link de categorias da página).

### Fase 4 — Limpeza e verificação

- [x] **4.1** Remover o wrapper legado `FilterBar` (`FilterBar.tsx:174-189`) e
  seu export em `components/index.ts` — confirmar antes com
  `grep -r "FilterBar" src/` que não há consumidores (hoje só o export existe).
- [x] **4.2** `npm run lint` e `tsc -b` sem erros novo.
- [x] **4.3** Rodar a validação completa (seção 7). — lint ✅, build ✅, npm test ✅ (78/78), e2e ✅ (96 passed, 4 skips condicionais pré-existentes: lista ≤12 eventos).

---

## 6. O que NÃO muda (garantias)

- URLs, canonicals, sitemap, JSON-LD e regras de robots (`?date=`/`?categories=`
  continuam `noindex, follow` na home; landings continuam indexáveis).
- Filtro padrão `next-days`, `hasActiveFilters`, `activeFilterCount`,
  serialização de query string, paginação e restauração de scroll/foco ao
  voltar dos detalhes.
- A busca não tem data: pesquisa todos os eventos futuros e remove `?date=`
  da URL. Ao limpá-la, a home volta ao padrão de 7 dias.
- Sheet mobile, gatilho fixo "Filtros" e botão "Limpar filtros".
- Rótulo "Hoje" usado pelo e2e (`e2e/mobile.spec.ts:168` — radio "Hoje" dentro
  do dialog continua existindo com o mesmo nome).
- Categorias: enum, ordem e labels do `CATEGORY_CONFIG` inalterados.

---

## 7. Validação

Comandos:

```bash
npm run lint
npm run build        # tsc + vite + generate-static-pages + verify-share + verify-seo
npm test             # utilitários (date utils, search params…)
npm run test:e2e     # Playwright (mobile.spec.ts cobre o fluxo de filtros)
```

Checklist manual (desktop ≥1024px e mobile):

- [x] Home: H1 + intro sem pills abaixo; destaques; card único com "Quando"
      (6 opções na ordem canônica) antes de "Explore por categoria".
      (Card desktop conferido via DOM; visual no sheet mobile, viewport 1000px.)
- [x] "Próximos 7 dias" nasce selecionado (padrão); clicar "Hoje" filtra a
      lista na própria home (`/?date=today`), sem navegar para outra página.
- [x] Sheet mobile espelha o card desktop (mesma ordem e rótulos).
- [x] `/eventos-hoje/`: pills na ordem Hoje · Fim de semana · Próximos 7 dias ·
      Todos, com "Hoje" destacado; breadcrumb "Agenda Maceió › Hoje";
      **sem** bloco "Outras datas"; "Explore por categoria" presente.
- [x] Rodapé da home com link para as 4 landings de data.
- [x] HTML estático regenerado (`dist/eventos-hoje/index.html`): nav "Datas:"
      na nova ordem, canonical e JSON-LD inalterados.
- [x] Busca, categorias, "Limpar filtros" e volta dos detalhes funcionando
      como antes (coberto pelo e2e: sheet aplica/devolve foco, estado vazio,
      restauração de card e filtro ativo na URL).

---

## 8. Riscos e mitigativas

| Risco | Mitigativa |
|---|---|
| Perda de internal linking home → landings ao remover pills | Fase 2.3 completa o rodapé (4 links); coleções e sitemap seguem linkando |
| Rename "Próximos dias" → "Próximos 7 dias" quebrar testes/seletores | Grep por rótulos antigos em `e2e/` e `scripts/` antes de renomear; e2e atual usa "Hoje" (inalterado) |
| Reordenar `dates` no JSON quebrar gerador estático/sitemap | Script indexa por `key` (Map), itera sem depender de posição; validar com `npm run build` + amostra do `dist/` |
| Usuários acostumados com os pills do topo | "Quando" fica logo após os destaques, mais visível que antes; rótulos idênticos aos das landings reduzem estranheza |
| Breadcrumb curto confundir em categorias/locais | `shortLabel ?? h1`: só páginas de data (que têm shortLabel) mudam |

---

## 9. Ordem de entrega sugerida

Fases 1 → 2 → 3 → 4 em um único PR (mudança coesa, ~6 arquivos), ou dois PRs:
(1) fonte única + home; (2) coleções + limpeza. Cada fase é compilável e
testável isoladamente; a validação da seção 7 roda ao final.
