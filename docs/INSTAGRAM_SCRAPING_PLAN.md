# Plano de Implementação: Coleta de Posts e Stories do Instagram com Extração de Eventos via IA

> [!IMPORTANT]
> **Status (v0 implementada)**: o pipeline em produção coleta **apenas posts**, via **Apify** (`apify/instagram-scraper`), com parser heurístico primeiro e **Gemini 3.5 Flash-Lite** para carrosséis, programações de perfis culturais e fallback. Stories e o provider Playwright ficam para uma fase futura. Guia de configuração: [`docs/APIFY_SETUP.md`](./APIFY_SETUP.md).

> [!NOTE]
> Documento histórico do desenho original. O fluxo em produção usa apenas Instagram (Apify) e `src/data/instagram-events.json`; não há mais planilha de eventos.

## Descrição do Objetivo

Transformar o rascunho atual de integração com o Instagram (que usa a Meta Graph API apenas para o último post do feed e não é exibido no site) em um pipeline completo de **scraping de posts e stories públicos**, **extração estruturada de eventos culturais via IA multimodal (imagem + legenda)** e **unificação automática na agenda principal** do portal Agenda Maceió.

### Contexto Atual no Repositório
- **Frontend (`src/`)**: React 19 + TypeScript + Vite + Tailwind CSS 4, consumindo `src/data/allEvents.ts` (base `instagram-events.json`) via `useEventFilters.ts` e `EventDetailsPage.tsx`.
- **Sincronização atual**: os eventos vêm dos posts dos perfis do Instagram (`fetch-instagram.yml`). O antigo `sync-events.yml` (Google Sheets) foi removido.
- **Integração Instagram**: a antiga integração via Meta Graph API (`fetch-instagram-posts.js`, que não suportava Stories de terceiros) foi removida. O fluxo atual usa Apify em `scripts/ingest/instagram-pipeline.js`, com sincronização de perfis em `scripts/ingest/sync-instagram.js`.

---

## Revisão Necessária do Usuário

> [!IMPORTANT]
> **Autenticação para Stories e Bloqueios de IP em CI (GitHub Actions)**
> O Instagram bloqueia visualizações anônimas de **Stories** e frequentemente aplica rate-limit/bloqueios nos IPs públicos do GitHub Actions. Para garantir coleta confiável de Posts + Stories:
> - **Opção recomendada (`apify`)**: Usa a API da Apify (com `APIFY_TOKEN` no GitHub Secrets) para rodar scrapers gerenciados de Posts e Stories sem risco de bloqueio de conta pessoal ou IP do runner.
> - **Opção alternativa (`playwright`)**: Usa Playwright local/CI com cookie de sessão (`INSTAGRAM_SESSION_ID`) de uma conta dedicada (não use conta pessoal principal, pois há risco de checkpoint/bloqueio).
>
> O plano implementa uma arquitetura com **provedor configurável** (`SCRAPER_PROVIDER=apify|playwright`), permitindo usar Apify em produção no GitHub Actions e Playwright localmente/como fallback.

> [!NOTE]
> **Chave de API para Extração Multimodal (IA/Visão)**
> A extração de data, horário, local, preço e categoria a partir de flyers (imagens) e legendas utiliza a API do **Google Gemini (`@google/genai`, modelo `gemini-3.5-flash-lite`)** com *Structured Outputs* (JSON Schema), exigindo o secret `GEMINI_API_KEY` configurado no repositório. O Gemini analisa todos os slides de carrosséis e é obrigatório para programações de perfis culturais; nos posts simples continua sendo o fallback do parser heurístico.

---

## Arquitetura Proposta

```mermaid
flowchart LR
    P["scripts/ingest/instagram-profiles.json<br/>(Perfis + metadados padrão)"] --> S["Scraper (Apify ou Playwright)<br/>Coleta Posts recentes + Stories ativos"]
    S --> D["Download local de imagens<br/>public/images/instagram/"]
    S --> C{"Já processado?<br/>instagram-cache.json"}
    C -- "Sim" --> M["Merge & Deduplicação"]
    C -- "Não" --> H["Parser heurístico<br/>Legenda -> Event[]"]
    H --> G{"Data e título<br/>encontrados?"}
    G -- "Sim" --> M
    G -- "Não" --> AI["Gemini 3.5 Flash-Lite<br/>Imagem + Legenda -> Event[]"]
    AI --> F{"É divulgação<br/>cultural?"}
    F -- "Não" --> C
    F -- "Sim" --> M
    M --> J["src/data/instagram-events.json"]
    J --> U["src/data/allEvents.ts<br/>(Normalização no Frontend)"]
    U --> UI["EventList / FeaturedCarousel / EventDetailsPage"]
```

---

## Passo a Passo do Fluxo de Dados (Coleta → IA → Base Local)

Abaixo está o ciclo completo executado a cada rodada (via GitHub Actions a cada 6 horas ou localmente via `npm run fetch:instagram`):

### Etapa 1: Leitura da Lista de Perfis Conhecidos
1. O orquestrador `scripts/ingest/instagram-pipeline.js` lê `scripts/ingest/instagram-profiles.json`.
2. Filtra apenas perfis com `enabled !== false` (ex.: casas de show, teatros, bares culturais, coletivos e centros culturais de Maceió).
3. Carrega também os arquivos locais existentes:
   - `src/data/instagram-cache.json`: registro de `mediaId` já analisados anteriormente (evita reprocessar o mesmo post/story na hora seguinte).
   - `src/data/instagram-events.json`: base atual de eventos coletados do Instagram.

### Etapa 2: Obtenção dos Dados Brutos (Scraping de Posts e Stories Públicos)
Para cada perfil da lista, o módulo `scripts/lib/instagram-scraper.js` coleta duas fontes de mídia pública:
- **Posts do Feed (últimos `maxPosts`, padrão 3)**: captura legenda (`caption`), URL da imagem principal (ou `thumbnail` em caso de Reels/vídeo), `permalink` (`https://www.instagram.com/p/...`), `timestamp` e `id` único do post.
- **Stories ativos (últimas 24h, se `scrapeStories: true`)**: captura URL da imagem/frame do story (ou thumbnail de vídeo), textos/stickers se disponíveis, `timestamp`, `id` único do story e link para o perfil/story (`https://www.instagram.com/stories/<username>/<id>/`).

**Como os provedores obtêm esses dados:**
- **Provedor `apify` (padrão em CI)**: envia requisições HTTP para a API da Apify executando os actors de Posts e Stories para o `@username`, recebendo o JSON estruturado sem exposição do IP do GitHub Actions.
- **Provedor `playwright` (alternativo/local)**: abre um contexto Chromium headless com o cookie de sessão `INSTAGRAM_SESSION_ID`, navega para o perfil e para `/stories/<username>/`, e intercepta as respostas JSON das rotas internas do Instagram (`graphql` / `reels_media`) para extrair as URLs de mídia em alta resolução e legendas.

Ao final desta etapa, cada item coletado é padronizado no formato intermediário:
```json
{
  "id": "3489123456789012345",
  "type": "post | story",
  "username": "maikai_maceio",
  "caption": "SEXTOU NO MAIKAI! 🎶 Hoje às 21h tem...",
  "imageUrl": "https://scontent...",
  "permalink": "https://www.instagram.com/p/...",
  "timestamp": "2026-11-26T18:00:00.000Z"
}
```

### Etapa 3: Verificação de Cache e Download Local da Imagem
1. Se `item.id` já existir em `src/data/instagram-cache.json`, o item é **pulado** (não consome IA novamente e preserva os eventos já salvos).
2. Caso seja novo, o script baixa a imagem de `item.imageUrl` para a pasta estática do app:
   `public/images/instagram/<YYYY-MM-DD>-<username>-<id>.jpg`
   *(Motivo: URLs de CDN do Instagram expiram em poucas horas; salvar localmente garante que o site estático no GitHub Pages nunca fique com imagens quebradas).*

### Etapa 4: Processamento e Extração Estruturada com IA Multimodal
Para cada item novo, `scripts/lib/event-extractor.js` envia uma chamada ao **Gemini 3.5 Flash-Lite** (`@google/genai`) combinando **visão (todos os slides do post em base64)** + **texto (legenda)** + **contexto**:
- **Quando o Gemini é obrigatório**:
  - carrosséis (`type: "Sidecar"`), analisando todos os slides na ordem;
  - posts de perfis culturais (`culturalVenue: true` ou categoria `TEATRO`, `FESTIVAL`, `EXPOSICAO`, `CINEMA`, `DANCA`) com sinal de programação (`programação`, `agenda`, `temporada`, `grade`, `calendário`) ou carrossel;
  - posts simples em que o parser heurístico não encontra data e/ou título.
- **Contexto injetado no prompt**:
  - Data/hora de publicação do post (`item.timestamp`) no fuso `America/Maceio` (fundamental para resolver expressões relativas como *"hoje"*, *"amanhã"*, *"nesta sexta"* ou *"dia 28"*).
  - Metadados do perfil (`name`, `category` padrão, `culturalVenue`, `defaultLocation`, `defaultAddress`) para preencher local/endereço quando o flyer apenas menciona *"aqui no espaço"* ou omite o endereço.
  - Índice de cada slide (`Slide 1`, `Slide 2`...) para que o evento guarde `slideIndex` e use a thumbnail correta.
- **Regras da extração**:
  1. **Classificação de relevância (`isCulturalEvent`)**: identifica se o post/story divulga um evento cultural/entretenimento futuro em Maceió. Postagens como memes, fotos de público, agradecimentos, TBT ou cardápios sem programação retornam `isCulturalEvent: false`. Eventos válidos não são descartados só porque o modelo marcou `false`.
  2. **Suporte a múltiplos eventos por mídia**: se um único flyer ou carrossel divulgar a programação do fim de semana (ex.: Sexta + Sábado + Domingo), a IA retorna múltiplos objetos no array `events`.
  3. **Uma entrada por data**: “11 a 14 de dezembro” gera quatro eventos; sessões distintas no mesmo dia (9h e 14h) geram eventos separados. Exposições/temporadas longas usam a data de abertura e mantêm o período na descrição.
  4. **Mapeamento estrito de campos (`responseSchema`)**:
     - `title`: título conciso do evento/atração.
     - `category`: obrigatoriamente um dos valores de `EventCategory` (`SHOW`, `SAMBA`, `PAGODE`, `FORRO`, `TEATRO`, `FESTIVAL`, `STANDUP`, `EXPOSICAO`, `CINEMA`, `DANCA`, `BARZINHO`, `NATAL`, `GOSPEL`). `GOSPEL` é para música cristã e grandes encontros religiosos, e vale para todo evento dentro de igreja; culto e missa de rotina não entram. `NATAL` é só para tema natalino forte (cantata, missa do galo, auto de Natal, Papai Noel, encontro natalino); "especial de Natal" em show ou bar mantém a categoria do ritmo/local. Samba, pagode e forró são categorias de ritmo; quando houver contexto explícito de dança (baile, aula, dançar, mostra, espetáculo), a categoria é `DANCA`.
     - `date`: data normalizada `YYYY-MM-DD` (ou `YYYY-MM-DDTHH:MM:00` quando houver horário).
     - `time`: horário `HH:MM` (ou `null` se não informado).
     - `description`: resumo claro com atrações, line-up e observações relevantes extraídas do flyer e da legenda.
     - `location` e `address`: extraídos do flyer/legenda ou preenchidos com `defaultLocation`/`defaultAddress` do perfil.
     - `price`: valor numérico mínimo (ex: `30`) se houver preço explícito, ou `null` para gratuito/não informado (detalhes de lotes vão na `description`).
     - `ticketUrl`: link de ingressos citado na legenda, se houver.
     - `slideIndex`: slide (1-based) de onde o evento veio; usado para escolher a thumbnail.
  5. **Limites de segurança**: até 10 slides por carrossel e até 20 eventos por post.
  6. **Falha de extração em programação cultural**: sem eventos, o post fica em `needs-review` no cache (nunca `skipped` silencioso).

### Etapa 5: Normalização, Deduplicação e Limpeza
1. Cada evento validado recebe um `id` determinístico (ex: `ig-<username>-<mediaId>-<index>`) e os campos de rastreabilidade:
   - `thumbnail`: `"/images/instagram/<YYYY-MM-DD>-<username>-<id>.jpg"`
   - `source`: `"instagram"`
   - `sourceType`: `"post"` ou `"story"`
   - `sourceUsername`: `username`
   - `sourceUrl`: `item.permalink`
2. **Deduplicação**: se o mesmo perfil divulgar o mesmo evento no Feed e nos Stories (ou em dois posts seguidos), os eventos são deduplicados pela chave normalizada `(date_YYYY_MM_DD + título/local normalizado)`, mantendo a versão mais completa (geralmente o post de feed, que possui legenda detalhada).
3. **Limpeza automática (Pruning)**: eventos com data anterior a 365 dias são removidos de `instagram-events.json` (as páginas passadas continuam acessíveis), e imagens locais não referenciadas por nenhum evento ativo são apagadas de `public/images/instagram/` para não inflar o repositório.

### Etapa 6: Persistência na Base Local e Unificação no App
1. O pipeline grava os resultados atualizados em:
   - `src/data/instagram-events.json` (lista final de eventos do Instagram)
   - `src/data/instagram-cache.json` (histórico de `mediaId` já processados)
2. No GitHub Actions, o workflow commita `src/data/instagram-events.json`, `src/data/instagram-cache.json` e `public/images/instagram/`; a conclusão do **Fetch Instagram Events** dispara o build e deploy do GitHub Pages.
3. No frontend, `src/data/allEvents.ts` importa `src/data/instagram-events.json`, aplica a curadoria (notas/títulos) e a ocultação de eventos, e entrega a lista unificada para `useEventFilters.ts` e `EventDetailsPage.tsx`.

---

## Mudanças Propostas

### 1. Configuração de Perfis e Tipagem

#### [MODIFY] `scripts/ingest/instagram-profiles.json`
Enriquecer o schema de cada perfil monitorado com campos opcionais de apoio para a IA (reduzindo erros quando o flyer omite o endereço ou nome do local):
```json
{
  "profiles": [
    {
      "username": "maikai_maceio",
      "name": "Maikai Maceió",
      "category": "BARZINHO",
      "defaultLocation": "Maikai Show Bar",
      "defaultAddress": "Av. Eng. Paulo Brandão Nogueira, 540 - Jatiúca, Maceió - AL",
      "enabled": true,
      "scrapeStories": true,
      "maxPosts": 3,
      "culturalVenue": false
    }
  ]
}
```

#### [MODIFY] `src/types/event.ts`
Alinhar a interface `Event` com campos já usados pelo pipeline do Instagram (`time`, `ticketUrl`) e adicionar metadados opcionais de rastreabilidade de origem:
```ts
export interface Event {
  id: string;
  title: string;
  category: EventCategory;
  thumbnail?: string;
  date: string; // ISO 8601: "2026-02-15T19:00:00" ou "2026-02-15"
  time?: string | null;
  description: string;
  location: string;
  address: string;
  price: number | null; // null = gratuito
  ticketUrl?: string | null;
  destaque?: 'sim' | 'nao';
  source?: 'instagram';
  sourceType?: 'post' | 'story';
  sourceUsername?: string;
  sourceUrl?: string;
}
```

---

### 2. Pipeline de Scraping (Posts + Stories) e Extração via IA

> [!NOTE]
> Separação de responsabilidades em `scripts/lib/` para manter cada módulo pequeno, testável e fácil de evoluir.

#### [NEW] `scripts/lib/instagram-scraper.js`
Abstração com interface única `scrapeProfileMedia(profile)` retornando itens normalizados `{ id, type: 'post' | 'story', username, caption, imageUrl, permalink, timestamp }`:
- **Provider `apify`**: Chama a REST API da Apify para coletar os últimos `maxPosts` posts do perfil e os `stories` ativos (se `scrapeStories !== false`).
- **Provider `playwright`**: Usa Playwright headless (com `INSTAGRAM_SESSION_ID` injetado como cookie no contexto do navegador) para visitar `https://www.instagram.com/<username>/` (posts recentes) e `https://www.instagram.com/stories/<username>/` (frames de stories), interceptando as respostas JSON internas do Instagram (`graphql` / `api/v1/feed/reels_media`) para extrair texto/imagem de alta resolução sem depender de seletores frágeis de CSS.

#### [NEW] `scripts/lib/event-extractor.js`
Módulo de extração multimodal usando `@google/genai` (`gemini-3.5-flash-lite`):
- Envia todos os slides locais (em base64, com índice) + legenda do post/story + data atual (`YYYY-MM-DD`, fuso `America/Maceio`) + `defaultLocation`/`defaultAddress`/`category`/`culturalVenue` do perfil.
- Usa `responseMimeType: 'application/json'` com `responseSchema` estrito retornando:
  - `isCulturalEvent`: `boolean` (descarta memes, fotos de bastidores, TBT ou postagens sem evento futuro).
  - `events`: array de eventos extraídos (suportando posts com programação múltipla, ex: sexta e sábado), cada um com `title`, `category` (restrita aos 8 valores de `EventCategory`), `date` (`YYYY-MM-DDTHH:MM:00` ou `YYYY-MM-DD`), `time`, `description`, `location`, `address`, `price` (`number | null`), `ticketUrl` e `slideIndex`.
- Carrosséis e programações de perfis culturais são obrigatoriamente analisados com todos os slides; o parser heurístico fica restrito a posts simples.

#### [NEW] `scripts/ingest/instagram-pipeline.js`
Orquestrador principal (substitui a antiga integração via Meta Graph API):
1. Carrega `scripts/ingest/instagram-profiles.json` (filtrando `enabled !== false`).
2. Carrega `src/data/instagram-cache.json` (mapa `{ [mediaId]: { processedAt, eventIds } }`) e `src/data/instagram-events.json`.
3. Para cada perfil, coleta posts e stories via `instagram-scraper.js`.
4. Ignora itens cujo `id` já esteja em `instagram-cache.json` (evita chamadas repetidas à IA e custos desnecessários).
5. Baixa a imagem do item novo para `public/images/instagram/<YYYY-MM-DD>-<username>-<id>.jpg`.
6. Chama `extractEventsFromMedia(...)` e converte os resultados para o formato `Event` com `source: 'instagram'`, `sourceType`, `sourceUsername`, `sourceUrl` e `thumbnail: '/images/instagram/...'`.
7. **Limpeza e Deduplicação**:
   - Remove eventos passados (ex: `date` anterior a 2 dias atrás) e apaga imagens órfãs de `public/images/instagram/`.
   - Deduplica eventos com mesma data + título/local similar (ex: mesmo show divulgado no Story e no Feed).
8. Grava `src/data/instagram-events.json` e `src/data/instagram-cache.json`.

#### [MODIFY] `package.json`
- Adicionar dependências: `@google/genai` (e `playwright` como devDependency ou opcional caso use provider Playwright).
- Atualizar script `"fetch:instagram": "node scripts/ingest/instagram-pipeline.js"`.

---

### 3. Unificação de Dados e Exibição no Frontend

#### [NEW] `src/data/allEvents.ts`
Módulo que importa `instagram-events.json` (Scraper + IA), normaliza o campo `date` (combinando `date` + `time` quando necessário), aplica deduplicação por `(data + título normalizado)` e exporta `allEvents: Event[]`.

#### [MODIFY] `src/hooks/useEventFilters.ts`
Importar `allEvents` de `../data/allEvents` em vez do JSON bruto.

#### [MODIFY] `src/pages/EventDetailsPage.tsx`
- Substituir `eventsData` por `allEvents`.
- Quando `event.source === 'instagram'` e `event.sourceUrl` existir, exibir um badge/link discreto indicando a fonte original (ex: *"Divulgação via @maikai_maceio (Instagram)"* com link para o post/perfil).

#### [MODIFY] `src/components/EventCard.tsx`
Exibir opcionalmente um pequeno indicador de origem (`@username`) nos cards provenientes do Instagram para dar crédito aos perfis culturais.

---

### 4. Automação via GitHub Actions

#### [MODIFY] `.github/workflows/fetch-instagram.yml`
Atualizar o workflow horário para:
- Passar os secrets `SCRAPER_PROVIDER`, `APIFY_TOKEN`, `INSTAGRAM_SESSION_ID` (opcional) e `GEMINI_API_KEY`.
- Instalar navegador Playwright apenas se `SCRAPER_PROVIDER == 'playwright'`.
- Executar `npm run fetch:instagram`.
- Commitar alterações em `src/data/instagram-events.json`, `src/data/instagram-cache.json` e `public/images/instagram/`.
- Manter separação total com o `sync-profiles.yml` (Google Sheets), evitando conflitos de commit entre os dois workflows.

---

## Plano de Verificação

### Testes Automatizados
1. **Testes unitários dos utilitários de deduplicação, cache e normalização**:
   - Criar `scripts/tests/fetch/test-pipeline.mjs` (usando `node:test` nativo do Node 20+) testando:
     - Deduplicação de eventos idênticos vindos de posts diferentes (ex.: flyer e lembrete).
     - Filtragem de itens já presentes no cache.
     - Validação de schema do output da IA (mockando resposta do Gemini).
   - Comando: `node --test scripts/tests/fetch/test-pipeline.mjs`
2. **Build e Lint do Frontend**:
   - Verificar tipagem TypeScript, ESLint e bundle Vite após integrar `allEvents.ts`:
   - Comando: `npm run lint && npm run build`

### Verificação Manual
1. Configurar `.env` local com `GEMINI_API_KEY` e `APIFY_TOKEN` (ou `INSTAGRAM_SESSION_ID` para Playwright) e executar `npm run fetch:instagram` contra 1–2 perfis reais de Maceió.
2. Inspecionar o JSON gerado em `src/data/instagram-events.json` e as imagens em `public/images/instagram/`.
3. Rodar `npm run dev` e validar no navegador que os eventos extraídos aparecem unificados na listagem, funcionam com filtros de categoria/data/busca e abrem corretamente em `/evento/:slug`.
