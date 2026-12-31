# Configuração: Apify + Gemini

Guia passo a passo para configurar o pipeline de eventos do Instagram.

Arquitetura: **Apify** coleta os posts (incluindo todos os slides de carrosséis) → **parser heurístico** extrai data, horário, título, local e preço de posts simples → **Gemini 3.5 Flash-Lite** analisa carrosséis e programações de perfis culturais, além de assumir quando data e/ou título não são encontrados.

---

## Checklist rápido

- [ ] Criar conta e token na Apify
- [ ] Confirmar o actor `apify/instagram-scraper`
- [ ] Criar chave de API do Gemini no Google AI Studio
- [ ] Preencher o `.env` local
- [ ] Configurar `scripts/ingest/instagram-profiles.json`
- [ ] Adicionar `APIFY_TOKEN` e `GEMINI_API_KEY` nos secrets do GitHub
- [ ] Rodar o pipeline localmente
- [ ] Disparar o workflow manualmente
- [ ] Confirmar o commit e o deploy

---

## 1. Token da Apify

### 1.1 Criar conta

- Cadastro: https://console.apify.com/sign-up
- Login: https://console.apify.com

### 1.2 Gerar o token

1. Abra **Apify Console → Settings → Integrations**:
   https://console.apify.com/account/integrations
2. Em **API tokens**, clique em **Create new token**.
3. Nome sugerido: `agenda-maceio-pipeline`.
4. Copie o valor imediatamente. Formato:

```text
apify_api_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

> O token dá acesso à conta. Não faça commit, não cole em issues e não exponha em logs.

### 1.3 Confirmar o actor

- Página do actor: https://apify.com/apify/instagram-scraper
- ID usado no projeto: `shu8hvrXbJbY3Eb9W`

O ID aparece em **Settings → Actor ID** ou na URL da aba **API** do actor.

Payload enviado pelo pipeline:

```json
{
  "directUrls": ["https://www.instagram.com/maikaimaceio"],
  "resultsType": "posts",
  "resultsLimit": 3,
  "onlyPostsNewerThan": "375 minutes"
}
```

Não envie `searchType`/`searchLimit`: eles não se aplicam a `directUrls`.

Esse actor atende posts curados, backfill de perfis novos e coletas locais. As
rodadas agendadas usam o `apify/instagram-post-scraper`, que pula posts fixados
e busca desde a última leitura de cada perfil; veja
[COLETA_RODADAS.md](COLETA_RODADAS.md).

A janela padrão da coleta local é **375 minutos (6h15)**. Janelas maiores
multiplicam o custo: a Apify cobra por resultado retornado, mesmo que o post já
esteja no cache local.

### 1.4 Limite de gastos

- Faturamento: https://console.apify.com/billing
- Planos: https://apify.com/pricing
- Preço do actor: aba **Pricing** em https://apify.com/apify/instagram-scraper

A conta usa limite de **US$ 19/mês**. O workflow também define:

- `APIFY_MAX_CHARGE_USD=0.25`: teto por run;
- `APIFY_CYCLE_BUDGET_USD=16.2`: gasto previsto por ciclo, que define quantos
  perfis prioritários cabem;
- guardrail que avisa em **80%** e pausa a coleta em **90%** do limite mensal.

Se usar `--limit` maior em um backfill manual, aumente `APIFY_MAX_CHARGE_USD` na
mesma proporção. O guardrail não substitui o limite configurado na conta.

### 1.5 Testar o token

**Bash:**

```bash
export APIFY_TOKEN="apify_api_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
curl -s -H "Authorization: Bearer $APIFY_TOKEN" https://api.apify.com/v2/users/me
```

**PowerShell:**

```powershell
$env:APIFY_TOKEN = "apify_api_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
curl.exe -s -H "Authorization: Bearer $env:APIFY_TOKEN" https://api.apify.com/v2/users/me
```

Esperado: JSON com os dados da sua conta.

### 1.6 Testar o actor

```bash
curl -s -X POST \
  "https://api.apify.com/v2/acts/shu8hvrXbJbY3Eb9W/run-sync-get-dataset-items" \
  -H "Authorization: Bearer $APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "directUrls": ["https://www.instagram.com/maikaimaceio"],
    "resultsType": "posts",
    "resultsLimit": 1,
    "onlyPostsNewerThan": "375 minutes"
  }'
```

Esperado: um array JSON com um post.

> Use o header `Authorization: Bearer`. Evite `?token=...` na URL, que pode vazar em logs.

---

## 2. Chave do Gemini

### 2.1 Criar a chave

1. Abra **Google AI Studio → API keys**:
   - https://aistudio.google.com/api-keys
   - Alternativa: https://aistudio.google.com/app/apikey
2. Clique em **Create API key**.
3. Selecione ou crie um projeto no Google Cloud.
4. Copie a chave. Formato:

```text
AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

### 2.2 Modelos usados

```text
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_CAROUSEL_MODEL=gemini-3.5-flash
```

Motivos:

- O Gemini 2.5 Flash está depreciado e, a partir de **1º de dezembro de 2026**, é roteado para o 3.5 Flash-Lite com os preços dele.
- O 3.5 Flash-Lite é barato, multimodal e suficiente para o fallback de posts simples.
- Carrosséis e programações culturais usam o 3.5 Flash por padrão: ele lida melhor com vários slides e reduz a omissão de eventos. Ajuste `GEMINI_CAROUSEL_MODEL` se quiser priorizar custo.

Documentação:

- Modelos: https://ai.google.dev/gemini-api/docs/models
- Preços: https://ai.google.dev/gemini-api/docs/pricing
- Limites: https://ai.google.dev/gemini-api/docs/rate-limits
- Quickstart: https://ai.google.dev/gemini-api/docs/quickstart

### 2.3 Free tier vs. pago

- **Free tier:** disponível para o 3.5 Flash-Lite. O Google pode usar o conteúdo para melhorar seus produtos. Os limites aparecem no AI Studio.
- **Pago:** ative o faturamento:
  - https://ai.google.dev/gemini-api/docs/billing
  - https://console.cloud.google.com/billing

No volume atual (2 perfis, ~120 posts/mês), o custo esperado fica **abaixo de US$ 1/mês** e provavelmente **US$ 0 no free tier**.

### 2.4 Testar a chave

**Bash:**

```bash
curl -s -X POST \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"parts":[{"text":"Responda apenas OK"}]}]}'
```

**PowerShell:**

```powershell
$body = @{
  contents = @(@{ parts = @(@{ text = "Responda apenas OK" }) })
} | ConvertTo-Json -Depth 5

Invoke-RestMethod `
  -Method Post `
  -Uri "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent" `
  -Headers @{
    "x-goog-api-key" = $env:GEMINI_API_KEY
    "Content-Type" = "application/json"
  } `
  -Body $body
```

Esperado: uma resposta contendo `OK`.

### 2.5 Restringir a chave (opcional, recomendado)

1. Abra **Google Cloud Console → APIs & Services → Credentials**:
   https://console.cloud.google.com/apis/credentials
2. Edite a chave.
3. Restrinja à **Generative Language API**.
4. Opcionalmente, restrinja por IP se ela só for usada no CI.

---

## 3. Variáveis de ambiente locais

### 3.1 Criar o `.env`

O `.env` já está no `.gitignore`. Use o `.env.example` como base:

```bash
cp .env.example .env
```

Conteúdo:

```env
# Apify (obrigatório)
APIFY_TOKEN=apify_api_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
APIFY_ACTOR_ID=shu8hvrXbJbY3Eb9W
APIFY_POSTS_NEWER_THAN=375 minutes

# Gemini (extração de carrosséis/programações e fallback)
GEMINI_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_CAROUSEL_MODEL=gemini-3.5-flash

# Opcionais
MAX_POSTS_PER_PROFILE=3
APIFY_PROFILE_CHUNK_SIZE=25
APIFY_MAX_CHARGE_USD=0.25
APIFY_BUDGET_WARN_RATIO=0.8
APIFY_BUDGET_STOP_RATIO=0.9
SCRAPER_PROVIDER=apify
MAX_PROFILES=250
MAX_NEW_PER_RUN=10

# Google Sheets (fonte da lista de perfis)
GOOGLE_SPREADSHEET_ID=seu_id_da_planilha
GOOGLE_CREDENTIALS={"type":"service_account",...}
GOOGLE_PROFILES_SPREADSHEET_ID=
GOOGLE_PROFILES_SHEET_NAME=Perfis
```

### 3.2 Referência

| Variável | Obrigatória | Padrão | Usada por |
|---|---|---|---|
| `APIFY_TOKEN` | Sim | — | Apify |
| `APIFY_ACTOR_ID` | Não | `shu8hvrXbJbY3Eb9W` | Apify |
| `APIFY_POST_ACTOR_ID` | Não | `apify~instagram-post-scraper` | Rodadas agendadas (`--detect`) |
| `APIFY_POSTS_NEWER_THAN` | Não | `375 minutes` | Janela da coleta local sem `--detect` (6h15; aceita `7 hours`, `2 days` ou data ISO) |
| `APIFY_PROFILE_CHUNK_SIZE` | Não | `25` | Perfis por job da matrix no GitHub Actions |
| `APIFY_MAX_CHARGE_USD` | Não | `0.25` | Teto de gasto por run |
| `APIFY_BUDGET_WARN_RATIO` | Não | `0.8` | Aviso do guardrail (80% do limite mensal) |
| `APIFY_BUDGET_STOP_RATIO` | Não | `0.9` | Pausa a coleta (90% do limite mensal) |
| `GEMINI_API_KEY` | Recomendada | — | Gemini (carrosséis/programações e fallback) |
| `GEMINI_MODEL` | Não | `gemini-3.5-flash-lite` | Gemini (fallback de posts simples) |
| `GEMINI_CAROUSEL_MODEL` | Não | `gemini-3.5-flash` | Gemini (carrosséis/programações culturais) |
| `MAX_POSTS_PER_PROFILE` | Não | `3` | Teto global de posts por perfil |
| `MAX_PROFILES` | Não | `250` | Teto total de perfis monitorados |
| `MAX_NEW_PER_RUN` | Não | `10` | Novos perfis adicionados por execução |
| `GOOGLE_SPREADSHEET_ID` | Sim (sync de perfis) | — | Planilha com a aba `Perfis` |
| `GOOGLE_CREDENTIALS` | Sim (sync de perfis) | — | Conta de serviço do Google Sheets |
| `GOOGLE_PROFILES_SPREADSHEET_ID` | Não | `GOOGLE_SPREADSHEET_ID` | Planilha separada só para os perfis |
| `GOOGLE_PROFILES_SHEET_NAME` | Não | `Perfis` | Nome da aba com a lista de perfis |
| `SCRAPER_PROVIDER` | Não | `apify` | Reservado para provedores futuros |

Sem `GEMINI_API_KEY`, o pipeline roda em **modo heurístico** e registra no cache os posts que precisariam de IA (`method: "pending-gemini"`). Carrosséis e programações culturais ficam pendentes até a chave ser configurada.

### 3.3 Como o `.env` é carregado

O pipeline usa o loader em `scripts/lib/env.js`, que lê o `.env` sem sobrescrever variáveis já definidas. Também é possível usar o suporte nativo do Node 20.6+:

```bash
node --env-file=.env scripts/ingest/instagram-pipeline.js
```

---

## 4. Perfis monitorados

A lista de entrada fica na aba **Perfis** da planilha configurada em `GOOGLE_SPREADSHEET_ID`, com uma única coluna:

| A |
|---|
| profile |
| https://www.instagram.com/fmacmaceio/ |
| @escritoriobotequimmcz |

A linha 1 pode ser um cabeçalho (`profile`, `perfil`, `url`...), que é ignorado. Aceita URL completa, `@handle` ou username. A planilha precisa estar compartilhada como **Leitor** com a conta de serviço de `GOOGLE_CREDENTIALS`.

Variáveis usadas pelo sync:

- `GOOGLE_SPREADSHEET_ID` — ID da planilha da lista de perfis.
- `GOOGLE_CREDENTIALS` — JSON da conta de serviço.
- `GOOGLE_PROFILES_SPREADSHEET_ID` — opcional, quando os perfis ficam em outra planilha.
- `GOOGLE_PROFILES_SHEET_NAME` — nome da aba (padrão `Perfis`).

Sem essas variáveis, `npm run sync:instagram` falha com erro explícito.

A cada execução, `npm run sync:instagram`:

1. Lê a aba.
2. Busca detalhes na Apify **apenas para perfis novos** (ou todos com `--refresh-profiles`).
3. Adiciona os novos em `scripts/ingest/instagram-profiles.json` com `enabled: true`.
4. Preserva categoria, local, endereço, `maxPosts` e `enabled` dos perfis já existentes.
5. Executa o pipeline de posts e atualiza eventos, cache e imagens. Ao final, recalcula os destaques do próximo fim de semana (sexta a domingo em `America/Maceio`) em `destaque: "sim" | "nao"`.

O workflow `.github/workflows/sync-profiles.yml` roda o sync de perfis a cada 3 horas, com backfill de 7 dias dos novos. O `.github/workflows/fetch-instagram.yml` busca os posts nas rodadas do dia, já com a configuração atualizada.

### 4.1 Regras

- **Política aditiva**: remover uma URL da aba não remove o perfil. Use `--prune` para apenas desativá-lo.
- Novos perfis recebem categoria/local/endereço inferidos por heurística. Quando a categoria não é reconhecida, o perfil recebe `needsReview: true`.
- `enabled: false` ignora o perfil.
- `maxPosts` controla quantos posts recentes são pedidos. O workflow aplica um
  teto global de **3** via `MAX_POSTS_PER_PROFILE`; `--limit` sobrepõe o teto em
  execuções manuais.
- Perfis novos recebem `maxPosts: 3` e `addedAt` (data de inclusão). Posts
  anteriores à janela da rodada não entram sozinhos: ao adicionar um perfil,
  rode um backfill único (veja a seção 4.4).
- `defaultLocation` e `defaultAddress` são usados quando a legenda/flyer não informa.
- `scrapeStories` permanece `false` na v0.
- Limites de segurança configuráveis: `MAX_PROFILES` (padrão **250**) e `MAX_NEW_PER_RUN` (padrão **10**).
- Metadados ficam em `scripts/ingest/profile-metadata.json`, sem URLs de CDN que expiram.
- A planilha vazia aborta o sync, para não alterar a configuração por engano.

Exemplo de item em `scripts/ingest/instagram-profiles.json`:

```json
{
  "username": "maikaimaceio",
  "category": "BARZINHO",
  "name": "Maikai Maceió",
  "defaultLocation": "Maikai",
  "defaultAddress": "Av. Eng. Paulo Brandão Nogueira - Jatiúca, Maceió - AL",
  "enabled": true,
  "scrapeStories": false,
  "maxPosts": 3,
  "culturalVenue": false
}
```

### 4.2 Comandos

```bash
npm run sync:instagram
npm run sync:instagram -- --dry-run
npm run sync:instagram -- --refresh-profiles
npm run sync:instagram -- --prune
npm run sync:instagram -- --skip-posts
npm run sync:instagram -- --backfill-new
npm run seed:profiles-sheet -- --dry-run
npm run seed:profiles-sheet
```

O workflow divide os perfis ativos em lotes de **25** e roda no máximo **2
jobs simultâneos** (`max-parallel: 2`). Para reproduzir um lote localmente:

```bash
npm run fetch:instagram -- --profiles maikaimaceio,fmacmaceio --chunk-out scripts/ingest/.chunk-output/chunk-test
node scripts/ingest/merge-chunks.mjs --chunks-dir scripts/ingest/.chunk-output --dry-run
```

### 4.3 Deduplicação entre posts

O mesmo evento pode aparecer em mais de um post (flyer, carrossel, vídeo de lembrete). O pipeline agrupa por data e compara:

- local compatível;
- similaridade de título (ignorando stopwords, emojis e @menções);
- @menções em comum;
- sobreposição de palavras distintivas na descrição.

Regra: mesmo dia + local compatível + pelo menos um sinal forte:

- título parecido;
- 2+ @menções em comum;
- 1 @menção + título parcialmente parecido;
- descrição com forte sobreposição de termos distintivos.

Quando dois posts são o mesmo evento, vence:

1. `Image`
2. `Sidecar`
3. `Video`
4. Em empate, o evento mais completo (horário, descrição, preço, endereço, thumbnail).

O resultado combina os campos das duas versões: mantém a identidade (id, thumbnail, URL) da versão preferida, mas aproveita horário, descrição e título mais informativos da outra.

Vídeos continuam no pipeline como **fallback**: se não houver imagem para o evento, o vídeo é usado.

### 4.4 Backfill de perfis novos e manual (janela ou post específico)

Perfis novos entram na planilha e são sincronizados a cada 3 horas. Como o post
pode ter sido publicado antes da inclusão, o workflow de sincronização roda
`--backfill-new`: para cada perfil recém-adicionado, busca os posts dos últimos
**7 dias** e processa. Assim um perfil que publicou horas antes de ser
adicionado não fica de fora da primeira rodada.

Para reproduzir ou forçar o backfill manualmente:

```bash
npm run sync:instagram -- --backfill-new --dry-run
npm run sync:instagram -- --backfill-new
```

Posts anteriores à última leitura também podem ser recuperados
manualmente:

**Janela maior** (ex.: depois de adicionar um perfil, de uma falha do workflow
ou de um fim de semana). Datas ISO são interpretadas em UTC:

```bash
# Só um perfil, sem gravar nada
npm run fetch:instagram -- --since '7 days' --profiles novoperfil --dry-run

# Janela de 2 dias para os perfis do lote
npm run fetch:instagram -- --since '2 days' --profiles maikaimaceio,fmacmaceio
```

No GitHub Actions, use **Run workflow → since** (ex.: `7 days`). O valor vale
para todos os lotes; para um perfil específico, rode localmente com
`--profiles`.

Um backfill de 7 dias em todos os 85 perfis pode retornar até
`85 x 3 = 255` resultados (~US$ 0,69). Use `--profiles` para limitar.

**Post/reel avulso**:

```bash
npm run fetch:instagram -- --post https://www.instagram.com/p/CODIGO/
```

O evento gerado passa pelo mesmo dedupe. Se for o mesmo evento de um post já existente, a versão de imagem substitui a de vídeo na exibição.

**Posts curados de perfis sazonais**:

Perfis de outras cidades que trazem eventos para Maceió de forma sazonal não
precisam ser monitorados por inteiro. Cadastre apenas as URLs na aba **Posts**
da planilha (veja `docs/GOOGLE_SHEETS_SETUP.md`). O workflow de sincronização
exporta a aba para `src/data/curated-posts.json` e o job `curated` do
**Fetch Instagram Events** processa esses posts em cada rodada.

```bash
# Atualiza o JSON a partir da planilha
npm run sync:curated-posts

# Testa a coleta sem gravar (usa o JSON já sincronizado)
npm run fetch:instagram -- --curated-posts --dry-run
```

- Todos os eventos extraídos de um post curado recebem `cityOverride: true` e
  **dispensam o filtro automático de cidade**.
- Posts já capturados com sucesso ficam no cache e não são rebuscados; posts
  sem eventos (`skipped`, `needs-review`, `error` ou `eventIds` vazio) são
  reprocessados automaticamente.
- Para forçar o reprocessamento de um post curado, use `--force` junto com
  `--curated-posts`.
- A lista controla a coleta, não a publicação: para despublicar um evento já
  capturado, use `src/data/hidden-event-ids.json`.

### 4.5 Carrosséis e programações de espaços culturais

Posts de teatros, museus, festivais, centros culturais e instituições afins não
dependem de data na legenda: quando o perfil tem `culturalVenue: true` (ou
categoria `TEATRO`, `FESTIVAL`, `EXPOSICAO`, `CINEMA` ou `DANCA`) e o post é um
carrossel ou contém sinal de programação (`programação`, `agenda`, `temporada`,
`grade`, `calendário`), o pipeline envia **todos os slides** ao Gemini em uma
única chamada.

A categoria `NATAL` é reservada a tema natalino forte (coral ou cantata, missa do
galo, auto de Natal, chegada do Papai Noel, iluminação ou encontro natalino).
Show, bar ou baile com "especial de Natal" mantém a categoria do ritmo/local, e
venda de ceia ou encomenda não conta. A página
`/categorias/natal/` e o chip do filtro ficam publicados o ano todo.

A categoria `GOSPEL` cobre música cristã evangélica e católica e grandes encontros
abertos ao público (show, festival, noite de louvor, congresso, conferência, Marcha
para Jesus, luau):

- **O local manda:** evento dentro de igreja é sempre `GOSPEL`, inclusive samba,
  dança e Natal (`scripts/lib/church-location.js`). "Praça da Igreja" não conta. Só
  a categoria preenchida à mão vence essa regra.
- Fora de igreja, tema natalino forte continua `NATAL`; nos demais casos, sinal
  gospel vence ritmo e formato.
- Perfil `GOSPEL` mantém a categoria em todos os eventos, salvo Natal fora de igreja.
- Culto, missa, novena, terço, célula e afins são descartados em perfil `GOSPEL`
  com o motivo `routine-worship`, sem gastar Gemini, a menos que o post anuncie
  show ou grande encontro.
- Encontro semanal dentro da igreja também é rotina em perfil `GOSPEL`, mesmo com
  nome próprio: vale para "toda quinta", para o nome no plural ("Quintas
  Proféticas") e para o mesmo título em três semanas seguidas do calendário. Show,
  congresso, cantata, acampamento e Natal não são afetados.

- Cada evento extraído guarda `sourceSlide` (1-based) e usa como thumbnail o
  slide de onde veio.
- Uma programação com “11 a 14 de dezembro” gera uma entrada por data. Sessões
  distintas no mesmo dia (ex.: 9h e 14h) geram entradas separadas.
- Exposições/temporadas longas usam a data de abertura e mantêm o período na
  descrição, para não criar dezenas de eventos.
- Slides institucionais sem evento são ignorados; `isCulturalEvent: false` não
  descarta eventos válidos que o modelo tenha retornado.
- Se um post cultural de programação não gerar nenhum evento, ele fica em
  `needs-review` no cache — nunca em `skipped` silencioso.

Para reprocessar posts que foram descartados antes desta correção:

```bash
# Diagnóstico
npm run fetch:instagram -- \
  --profiles teatrodeodoro,centrodeconvencoesmaceio,studiomineirinho \
  --since '365 days' --limit 20 --reprocess-skipped --dry-run

# Execução real
npm run fetch:instagram -- \
  --profiles teatrodeodoro,centrodeconvencoesmaceio,studiomineirinho \
  --since '365 days' --limit 20 --reprocess-skipped
```

`--reprocess-skipped` destrava apenas entradas de cache com `method: "skipped"`
de perfis culturais. Posts nunca vistos ficam fora desse modo (use uma coleta
normal com `--since`); para reprocessar qualquer outro post, use `--force`.

Para backfills em lote, `--posts url1,url2` ou `--posts-file caminho.txt`
(uma URL por linha) processam vários posts em uma única chamada à Apify. O
arquivo aceita URLs de post/reel e ignora linhas inválidas.

### 4.6 Categoria heurística e posts que não são eventos

O parser heurístico (`scripts/lib/caption-parser.js`) decide a categoria pela
legenda inteira, já sem acentos. Duas armadilhas valem atenção:

- **Palavras ambíguas não bastam para Teatro.** `peça` depois da normalização
  vira `peca` e também é o verbo pedir ("peça as suas tortas"); `espetáculo`
  aparece na divulgação de shows ("apresentar esse espetáculo") e `teatro` quase
  sempre é o nome do espaço ("Teatro Gustavo Leite"). Por isso Teatro exige
  formato/linguagem teatral explícita (`peça de teatro`, `espetáculo teatral`,
  `montagem teatral`, `encenação`, `teatral`) ou, no máximo, uma dessas palavras
  ambíguas **sem** sinal de música/show (`banda`, `show`, `turnê`, `tributo`,
  `cantor`, `ao vivo`, `álbum`, `single`, `cover`, `DJ`).
- **Post de venda/atendimento não é evento.** Legendas com `encomenda`,
  `delivery`, `cardápio`, `menu`, `reserva`, `pedido` ou "peça o seu …" são
  descartadas (`reason: "commerce-post"`) quando não anunciam nenhuma atração,
  mesmo citando data ("dia 24", "sexta-feira"). Um show divulgado junto do
  cardápio continua sendo coletado.

Para corrigir a categoria de um evento já publicado, use
`src/data/category-overrides.json` (chave = `event.id`); para despublicar, use
`src/data/hidden-event-ids.json`. Ambos valem para a SPA e para as páginas
estáticas.

---

## 5. Secrets no GitHub Actions

### 5.1 Abrir a página de secrets

```text
https://github.com/<OWNER>/<REPO>/settings/secrets/actions
```

Neste projeto:

```text
https://github.com/celosauro/agenda.maceio.br/settings/secrets/actions
```

### 5.2 Adicionar os secrets

Clique em **New repository secret**:

| Nome | Valor |
|---|---|
| `APIFY_TOKEN` | `apify_api_...` |
| `GEMINI_API_KEY` | `AIza...` |

Valores não secretos podem ir em **Variables**:

```text
https://github.com/<OWNER>/<REPO>/settings/variables/actions
```

| Variável | Valor |
|---|---|
| `APIFY_ACTOR_ID` | `shu8hvrXbJbY3Eb9W` |
| `APIFY_POST_ACTOR_ID` | `apify~instagram-post-scraper` |
| `APIFY_PROFILE_CHUNK_SIZE` | `25` |
| `MAX_POSTS_PER_PROFILE` | `3` |
| `APIFY_MAX_CHARGE_USD` | `0.25` |
| `APIFY_BUDGET_WARN_RATIO` | `0.8` |
| `APIFY_BUDGET_STOP_RATIO` | `0.9` |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_CAROUSEL_MODEL` | `gemini-3.5-flash` |

> O workflow calcula a janela de cada perfil e ignora `APIFY_POSTS_NEWER_THAN`.
> Para backfill, use o input **since**; localmente, `.env` e `--since` valem.

### 5.3 Via GitHub CLI

```bash
gh secret set APIFY_TOKEN
gh secret set GEMINI_API_KEY
```

Ou sem prompt:

```bash
gh secret set APIFY_TOKEN --body "apify_api_..."
gh secret set GEMINI_API_KEY --body "AIza..."
```

Docs:

- https://cli.github.com/manual/gh_secret_set
- https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions

### 5.4 Como o workflow consome

`.github/workflows/fetch-instagram.yml` define:

```yaml
env:
  APIFY_ACTOR_ID: ${{ vars.APIFY_ACTOR_ID || 'shu8hvrXbJbY3Eb9W' }}
  APIFY_PROFILE_CHUNK_SIZE: ${{ vars.APIFY_PROFILE_CHUNK_SIZE || '25' }}
  MAX_POSTS_PER_PROFILE: ${{ vars.MAX_POSTS_PER_PROFILE || '3' }}
  APIFY_MAX_CHARGE_USD: ${{ vars.APIFY_MAX_CHARGE_USD || '0.25' }}
  APIFY_BUDGET_WARN_RATIO: ${{ vars.APIFY_BUDGET_WARN_RATIO || '0.8' }}
  APIFY_BUDGET_STOP_RATIO: ${{ vars.APIFY_BUDGET_STOP_RATIO || '0.9' }}
  MAX_PROFILES: ${{ vars.MAX_PROFILES || '250' }}
  MAX_NEW_PER_RUN: ${{ vars.MAX_NEW_PER_RUN || '10' }}
  GOOGLE_PROFILES_SHEET_NAME: ${{ vars.GOOGLE_PROFILES_SHEET_NAME || 'Perfis' }}
  GEMINI_MODEL: ${{ vars.GEMINI_MODEL || 'gemini-3.5-flash-lite' }}
  GEMINI_CAROUSEL_MODEL: ${{ vars.GEMINI_CAROUSEL_MODEL || 'gemini-3.5-flash' }}
```

O workflow tem três etapas: `prepare` (guardrail de orçamento, testes, sync
opcional e cálculo dos lotes), `fetch` (matrix com um job por lote, no máximo
2 simultâneos) e `merge` (une eventos, cache e imagens e faz um único commit).
Perfis, janela e limite de cada lote vêm do planejador.

O workflow `.github/workflows/sync-profiles.yml` usa as mesmas credenciais do
Google Sheets e roda a cada 3 horas. Ele também consulta o
guardrail antes de buscar detalhes de perfis novos; acima de 90%, o sync é
pulado junto com a coleta de posts.

Os secrets do Google Sheets usados pela lista de perfis:

- `GOOGLE_SPREADSHEET_ID`
- `GOOGLE_PROFILES_SHEET_NAME` (variável; padrão `Perfis`)
- `GOOGLE_PROFILES_SPREADSHEET_ID` (opcional, planilha separada)
- `GOOGLE_CREDENTIALS`

---

## 6. Verificação local

### 6.1 Instalar dependências

```bash
npm install
```

### 6.2 Testes (sem rede)

```bash
npm test
```

Roda a suíte de testes (parser, perfis, carrosséis, classificação, extração, lotes, cliente Apify, janela e orçamento).

### 6.3 Dry-run da sincronização

```bash
npm run sync:instagram -- --dry-run --skip-posts
```

Mostra os perfis que seriam adicionados/desativados sem gravar nada. Para testar também o pipeline de posts:

```bash
npm run sync:instagram -- --dry-run
```

Para testar apenas o pipeline existente:

```bash
npm run fetch:instagram -- --limit 1 --profile maikaimaceio --dry-run
```

### 6.4 Execução real

```bash
npm run sync:instagram
```

Saídas:

```text
scripts/ingest/instagram-profiles.json
scripts/ingest/profile-metadata.json
src/data/instagram-events.json
src/data/instagram-cache.json
public/images/instagram/
```

### 6.5 Rodar o site

```bash
npm run dev
```

Abra http://localhost:5173 e confira os eventos do Instagram nos filtros e na página de detalhes.

---

## 7. Workflow e deploy

### 7.1 Agendamento

`.github/workflows/fetch-instagram.yml` roda:

- cinco vezes por dia, das 9h às 21h, pelo gatilho da planilha ([COLETA_RODADAS.md](COLETA_RODADAS.md));
- de hora em hora como reserva (`cron: '25 0,1,12-23 * * *'`), só se faltar a rodada;
- manualmente (`workflow_dispatch`).

O workflow tem três etapas:

1. `prepare` — roda o guardrail de orçamento (`scripts/ingest/apify-budget-check.mjs`), o sync de perfis (se solicitado) e o planejador (`scripts/ingest/plan-round.mjs`). Só com rodada devida instala o workspace de ingestão e roda `npm run test:fetch`.
2. `fetch` — matrix com um job por lote, no máximo 2 simultâneos. Cada job usa `--detect`, `--profiles`, `--since` e `--chunk-out` para gravar apenas seu resultado parcial.
3. `merge` — roda `npm run test:chunks` antes de unir eventos, cache e imagens dos lotes, recalcula os destaques do próximo fim de semana (`destaque: "sim" | "nao"`) e faz um único commit de `scripts/ingest/collection-state.json`, `scripts/ingest/instagram-profiles.json`, `scripts/ingest/profile-metadata.json`, `src/data/instagram-events.json`, `src/data/instagram-cache.json` e `public/images/instagram/`.

O guardrail consulta `/v2/users/me/limits` antes de gastar:

- **80%** do limite mensal: `::warning::` no job, mas a coleta continua;
- **90%**: grava `should_fetch=false` e os jobs `fetch`/`merge` são pulados até
  o próximo ciclo;
- erro de rede/token: warning e a coleta segue (`should_fetch=true`).

Com `fail-fast: false`, um lote com erro não cancela os demais; o `merge` roda mesmo assim e preserva o que foi coletado. O cliente Apify também limita cada run com `APIFY_MAX_CHARGE_USD` e reaproveita runs recentes antes de iniciar outro, para não pagar duas vezes pelo mesmo lote.

### 7.2 Disparo manual

1. Abra **Actions**:
   `https://github.com/<OWNER>/<REPO>/actions`
2. Selecione **Fetch Instagram Events**.
3. Clique em **Run workflow**.
4. Opcionalmente marque **sync_profiles** para sincronizar a lista antes da coleta, informe **since** para um backfill (ex.: `7 days`) ou marque **dry_run** para não gravar alterações.

### 7.3 Deploy

`deploy.yml` dispara em:

- push para `main`;
- conclusão de **Fetch Instagram Events**;
- execução manual.

O **Sync Instagram Profiles** não dispara deploy porque só altera a configuração de perfis, sem mudar o conteúdo do site.

Sem o gatilho de `workflow_run` do Instagram, commits do bot podem não gerar deploy.

---

## 8. Custos e limites

### Apify

- Limite mensal: https://console.apify.com/billing
- Preço por resultado: https://apify.com/apify/instagram-scraper

O limite mensal atual é de **US$ 19**. A coleta agendada usa o
`apify/instagram-post-scraper`: **US$ 0,0015** por linha da busca básica,
inclusive quando o perfil não tem novidade, e **US$ 0,0023** por post detalhado.
Com até 123 perfis ativos, o gasto estimado é de até **US$ 0,52 por dia**, ou
US$ 16,20 em um ciclo de 31 dias.

O orçamento é fixo, e o número de perfis prioritários se ajusta a ele; veja
[COLETA_RODADAS.md](COLETA_RODADAS.md). Para reduzir o gasto:

- desative perfis sem uso (`enabled: false`);
- evite coletas manuais com `since` sem necessidade.

### Gemini

- Limites do free tier: https://ai.google.dev/gemini-api/docs/rate-limits
- Alerta de orçamento: https://console.cloud.google.com/billing
- Custo esperado: ~US$ 0,10/mês com o parser híbrido; ~US$ 0,24/mês no pior caso (todos os posts na IA). Carrosséis usam o modelo maior apenas quando há programação cultural, então o impacto é pequeno.

---

## 9. Segurança

- [ ] `.env` está no `.gitignore`.
- [ ] Nunca commitar `APIFY_TOKEN` ou `GEMINI_API_KEY`.
- [ ] Usar `Authorization: Bearer` na Apify.
- [ ] Usar `x-goog-api-key` no Gemini.
- [ ] Rotacionar chaves imediatamente se expostas.
- [ ] Restringir a chave do Gemini à Generative Language API.
- [ ] Definir limites de gasto na Apify e no Google Cloud.

---

## 10. Problemas comuns

| Sintoma | Causa provável | Correção |
|---|---|---|
| Apify `401` | Token inválido/revogado | Gerar novo em https://console.apify.com/account/integrations |
| Apify `402` `usage-exhausted` | Crédito mensal esgotado | O guardrail pausa em 90%; aguarde o próximo ciclo ou reduza perfis/posts |
| Apify `402` `actor-memory-limit-exceeded` | Memória simultânea da conta | O cliente retenta 3x com backoff; se persistir, reduza `max-parallel` |
| Apify `403` | Permissão/faturamento | Verificar https://console.apify.com/billing |
| Actor estoura o tempo | Limite de 300s do endpoint síncrono | O cliente procura um run recente e reaproveita; se não achar, inicia um run assíncrono (até 10 min) |
| Coleta pulada sem erro | Guardrail em 90% do limite | Confira o resumo do job `prepare` e https://console.apify.com/billing |
| “Janela de coleta inválida” | `APIFY_POSTS_NEWER_THAN`/`since` fora do formato | Use `375 minutes`, `7 hours`, `2 days` ou uma data ISO |
| Gemini `403` | Chave inválida ou API desativada | Recriar a chave e ativar a Generative Language API |
| Gemini `429` | Rate limit | Reduzir chamadas, ativar faturamento ou rodar sem IA |
| Gemini `404` | Modelo errado | Usar `gemini-3.5-flash-lite` |
| Nenhum evento gerado | Legenda sem data/título e sem Gemini | Configurar `GEMINI_API_KEY` e conferir os logs |
| Post cultural em `needs-review` | Programação não gerou eventos extraíveis | Revisar o post/slides e rodar com `--force` ou ajustar o prompt |
| Imagens quebradas | Imagens não commitadas | Garantir `public/images/instagram/` no commit |
| Deploy não roda | Falta o gatilho `workflow_run` | Incluir **Fetch Instagram Events** em `deploy.yml` |
| Eventos com `00:00` | `date` sem horário | O `allEvents.ts` normaliza `date` + `time`; conferir o campo `time` |

---

## 11. Links úteis

### Apify

- Cadastro: https://console.apify.com/sign-up
- Console: https://console.apify.com
- Tokens: https://console.apify.com/account/integrations
- Faturamento: https://console.apify.com/billing
- Planos: https://apify.com/pricing
- Instagram Scraper: https://apify.com/apify/instagram-scraper
- API v2: https://docs.apify.com/api/v2

### Gemini / Google

- API keys: https://aistudio.google.com/api-keys
- AI Studio: https://aistudio.google.com
- Quickstart: https://ai.google.dev/gemini-api/docs/quickstart
- Modelos: https://ai.google.dev/gemini-api/docs/models
- Preços: https://ai.google.dev/gemini-api/docs/pricing
- Limites: https://ai.google.dev/gemini-api/docs/rate-limits
- Faturamento: https://ai.google.dev/gemini-api/docs/billing
- Credenciais: https://console.cloud.google.com/apis/credentials
- Billing: https://console.cloud.google.com/billing

### GitHub

- Secrets do repositório: `https://github.com/<OWNER>/<REPO>/settings/secrets/actions`
- Variables do repositório: `https://github.com/<OWNER>/<REPO>/settings/variables/actions`
- Actions: `https://github.com/<OWNER>/<REPO>/actions`
- Docs de secrets: https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions
- `gh secret set`: https://cli.github.com/manual/gh_secret_set

### Node.js

- Download: https://nodejs.org/en/download
