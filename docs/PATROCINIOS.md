# Patrocínios — passo a passo

Guia operacional para vender, publicar e medir um evento patrocinado. Ao final
de cada campanha, você terá um relatório pronto para o cliente, com números do
site e do Instagram.

- **Parte 1** é a configuração inicial. Faça uma vez, antes da primeira
  campanha.
- **Parte 2** se repete a cada campanha.

Referência técnica (eventos GA4, consultas, arquivos): `docs/ANALYTICS_SETUP.md`
e `docs/INSTAGRAM_PUBLISHING.md`.

## O que é medido

| Onde | Métrica | Como |
|---|---|---|
| Site | Visualizações e usuários da página do evento | GA4 (`page_view`) |
| Site | Impressões e cliques do evento em destaque | GA4 (`view_promotion`, `select_promotion`) |
| Site | Cliques em ingresso, mapa, calendário e perfil do produtor | GA4 (`outbound_click`) |
| Site | Visitas vindas de cada peça (story, post, bio, QR…) | UTM `utm_campaign=patrocinio-<id>` |
| Instagram | Alcance, views, interações, salvos, compartilhamentos, cliques no link | Insights da API, coletados a cada 6 h |

---

## Parte 1 — Configuração inicial (uma vez)

### 1.1 Registrar as dimensões personalizadas no GA4

> Faça isto **antes** da primeira campanha. O GA4 só começa a preencher a
> dimensão a partir do registro e não recupera dados anteriores.

1. Abra <https://analytics.google.com/> → **Administrador** → **Definições
   personalizadas**.
2. Clique em **Criar dimensão personalizada** e crie as duas abaixo, ambas com
   escopo **Evento**:

   | Nome da dimensão | Escopo | Parâmetro do evento |
   |---|---|---|
   | Slug do evento | Evento | `event_slug` |
   | Tipo de link | Evento | `link_type` |

3. Salve. Sem esse passo, o relatório sai sem impressões, cliques e saídas, e
   avisa isso no topo.

### 1.2 Dar acesso de leitura do GA4 ao relatório

O relatório usa a mesma conta de serviço da planilha do Google Sheets
(`GOOGLE_CREDENTIALS` no `.env`).

1. **Ative a API.** No Google Cloud Console, no projeto da conta de serviço,
   vá em **APIs e serviços → Biblioteca**, procure **Google Analytics Data API**
   e clique em **Ativar**.
2. **Copie o e-mail da conta de serviço.** É o campo `client_email` do JSON em
   `GOOGLE_CREDENTIALS` (termina em `iam.gserviceaccount.com`). O comando abaixo
   mostra o e-mail na primeira linha, sem expor a chave. Nesta etapa é normal
   ele terminar com erro:

   ```bash
   npm run ga4:check
   ```

   Use exatamente esse e-mail. Se o acesso for dado a outra conta de serviço, o
   relatório falha com 403.
3. **Anote o ID da propriedade.** No GA4, está em **Administrador → Detalhes da
   propriedade**. É um número como `468123456`, **não** o `G-9SX4L0YFHL`.
4. **Dê acesso no GA4.** Vá em **Administrador → Gerenciamento de acesso à
   propriedade → + → Adicionar usuários**, cole o e-mail, escolha o papel
   **Leitor** e salve. Desmarque "Notificar por e-mail".

   Apareceu **"Esse e-mail não corresponde a uma Conta do Google"**? A tela do
   GA4 pode recusar contas de serviço válidas. Nesta ordem:

   1. No Google Cloud, em **IAM e administrador → Contas de serviço**, confirme
      que o e-mail existe e está ativado.
   2. Se a conta é nova, espere algumas horas e tente de novo. Não a recrie.
   3. Se a recusa continuar, dê o acesso pela API. Abra a página do método
      [`properties.accessBindings.create`](https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1alpha/properties.accessBindings/create)
      e use o painel **Try it!** com uma conta Google que seja
      **Administrador** da propriedade. Em `parent`, informe
      `properties/<ID da propriedade>`; no corpo:

      ```json
      {
        "user": "<client_email>",
        "roles": ["predefinedRoles/viewer"]
      }
      ```

      Autorize o escopo `analytics.manage.users` e execute. Com resposta `200`,
      a conta aparece em **Gerenciamento de acesso à propriedade**.
5. **Grave no `.env`** (local; não vai para o GitHub):

   ```bash
   GA4_PROPERTY_ID=468123456
   ```

6. **Confira a configuração.** O comando só lê dados, não precisa de campanha
   e mostra qual passo corrigir. Ele também confere as dimensões do passo 1.1.

   ```bash
   npm run ga4:check
   ```

### 1.3 Conferir a permissão de insights do Instagram

A coleta de insights precisa do escopo `instagram_business_manage_insights` no
token do Instagram.

1. Confira o token local:

   ```bash
   npm run ig:token -- --check
   ```

   A lista de permissões precisa incluir `instagram_business_manage_insights`.

2. Se não incluir, gere um token novo e envie para o GitHub:

   ```bash
   npm run ig:token -- --github --env instagram
   ```

3. Confira o token do GitHub na primeira campanha com post (passo 2.5). Rode o
   workflow manualmente e veja se termina verde.

4. **Opcional: coletar sem aprovação manual.** O Environment `instagram` pede
   aprovação porque também é usado para publicar. Para a coleta rodar sozinha:

   1. GitHub → **Settings → Environments → New environment**, com o nome
      `instagram-insights` e **sem** revisor obrigatório. Em **Deployment
      branches**, permita só a `main`.
   2. Nesse Environment, crie o secret `IG_ACCESS_TOKEN` com o mesmo token.
   3. Em **Settings → Secrets and variables → Actions → Variables**, crie
      `SPONSOR_INSIGHTS_ENVIRONMENT` com o valor `instagram-insights`.

   O token também permite publicar, então qualquer workflow da `main` que use
   esse Environment terá acesso a ele sem aprovação. Ao renovar o token,
   atualize os dois Environments.

---

## Parte 2 — A cada campanha

### 2.1 Escolher um id para a campanha

Use um slug curto, em minúsculas e com hífens, por exemplo
`festival-verao-2027-01`. Ele vira `utm_campaign=patrocinio-festival-verao-2027-01`
e o nome da pasta do relatório. **Não mude o id depois de divulgar os links.**

### 2.2 Descobrir o id do evento

> **Atalho:** `npm run admin` → abra o evento → aba **Patrocínio** → **Patrocinar
> este evento** faz os passos 2.1 a 2.3 com a mesma validação do `test:app`, e avisa
> se o evento não aparece no site. Veja `docs/ADMIN_LOCAL.md`. O roteiro manual abaixo continua valendo.

O cadastro usa o `id` interno do evento, não o endereço da página. Busque por
um trecho do título ou do endereço (`/evento/<slug>/`):

```bash
node --input-type=module -e "import {buildEvents,generateEventSlug} from './scripts/lib/events.mjs'; const q=process.argv[1].toLowerCase(); for (const e of buildEvents()) { const s=generateEventSlug(e.date,e.title); if (s.includes(q)||e.title.toLowerCase().includes(q)) console.log(e.id+'  '+s); }" "verão"
```

A saída mostra `id  slug`, por exemplo
`ig-lopanamcz-4055701051405955105-0  25-12-2025-alto-verao-lopana`. Copie o id.

### 2.3 Cadastrar a campanha

Edite `src/data/sponsored-campaigns.json`. Ele é uma lista; acrescente um item:

```json
[
  {
    "id": "festival-verao-2027-01",
    "sponsor": "Produtora Exemplo",
    "eventIds": ["ig-lopanamcz-4055701051405955105-0"],
    "start": "2027-01-05",
    "end": "2027-01-20",
    "placements": ["destaque", "story", "post", "bio", "qr"],
    "instagramMediaIds": []
  }
]
```

| Campo | Obrigatório | O que é |
|---|---|---|
| `id` | sim | Id da campanha (passo 2.1) |
| `sponsor` | sim | Nome do patrocinador, como aparece no relatório |
| `eventIds` | sim | Ids dos eventos (passo 2.2); pode ter mais de um |
| `start` / `end` | sim | Período contratado (`AAAA-MM-DD`). Define quando o evento fica no topo da listagem da home, o período padrão do relatório e quando os insights são coletados |
| `placements` | não | Peças contratadas: `destaque`, `post`, `story`, `bio`, `whatsapp`, `qr`. Define quais links são gerados |
| `instagramMediaIds` | não | Ids de posts e stories publicados à mão (passo 2.5) |
| `slugs` | não | Slugs de eventos que já saíram da agenda, para relatórios tardios |

Valide o cadastro:

```bash
npm run test:app
```

### 2.4 Publicar o destaque no site

1. Abra uma PR com a mudança do JSON. A PR roda `npm run validate`.
2. Faça o merge. O deploy publica o evento com o selo **Patrocinado**, dentro
   dos destaques.
3. Confira no site: o selo aparece no card e na página do evento. No carrossel, só
   quando o evento cai de sexta a domingo do fim de semana em curso e está entre os 8
   primeiros. Evento de segunda a quinta não entra no carrossel.
4. Na listagem da home, o evento aparece em primeiro lugar entre `start` e `end`,
   em qualquer dia da semana, desde que atenda aos filtros ativos (o padrão é
   "próximos 7 dias"). Fora do período, volta à ordem por data.

> O selo é obrigatório por transparência publicitária. Não remova.

### 2.5 Gerar os links e QR codes das peças

```bash
npm run sponsor:links -- --campaign festival-verao-2027-01
```

O comando grava em `out/sponsor/festival-verao-2027-01/`:

- `links.md` e `links.csv`: um link por evento × peça;
- `qr/<peça>-<evento>.svg`: QR code de cada link, pronto para impresso ou arte.

**Use somente esses links.** Um link sem UTM ainda conta views, mas o
relatório não consegue atribuí-las à peça.

| Peça | Onde usar | Origem / mídia no GA4 |
|---|---|---|
| `story` | Figurinha de link no story | instagram / story |
| `post` | Legenda ou primeiro comentário | instagram / post |
| `bio` | Link da bio durante a campanha | instagram / bio |
| `whatsapp` | Mensagem ou status | whatsapp / social |
| `qr` | Flyer, cartaz, cartão | qr / impresso |

### 2.6 Publicar no Instagram e vincular à campanha

**Post publicado pelo pipeline** (`ig:publish`): acrescente `--campaign` e o
`mediaId` é vinculado sozinho.

```bash
npm run ig:publish -- --dir <diretório> --approve --campaign festival-verao-2027-01
```

**Story ou post publicado à mão:**

1. Publique no app do Instagram.
2. Descubra o id da mídia. Use o primeiro comando para stories ativos e o
   segundo para os 10 posts mais recentes:

   ```bash
   node --input-type=module -e "import {loadLocalEnv} from './scripts/lib/env.js'; loadLocalEnv('.env.local'); loadLocalEnv(); const r=await fetch('https://graph.instagram.com/v27.0/'+process.env.IG_USER_ID+'/stories?fields=id,timestamp,permalink',{headers:{Authorization:'Bearer '+process.env.IG_ACCESS_TOKEN}}); console.log((await r.json()).data)"
   ```

   ```bash
   node --input-type=module -e "import {loadLocalEnv} from './scripts/lib/env.js'; loadLocalEnv('.env.local'); loadLocalEnv(); const r=await fetch('https://graph.instagram.com/v27.0/'+process.env.IG_USER_ID+'/media?fields=id,media_product_type,timestamp,permalink&limit=10',{headers:{Authorization:'Bearer '+process.env.IG_ACCESS_TOKEN}}); console.log((await r.json()).data)"
   ```

   > Story expirado não aparece em nenhuma das listas. Cadastre o story no
   > mesmo dia da publicação.

3. Coloque o `id` em `instagramMediaIds` da campanha, abra a PR e faça o
   merge **no mesmo dia**. Os insights do story somem em 24 h.

**Coleta dos insights:**

- O workflow **Sponsor Insights** roda a cada 6 h e coleta as mídias das
  campanhas ativas (entre `start` e `end`). Ele faz commit dos dados em
  `src/data/sponsor-insights.json`.
- **Aprovação:** com o Environment `instagram`, cada coleta espera a sua
  aprovação em **Actions → Sponsor Insights → Review deployments**. Aprove em
  menos de 24 h para não perder stories, ou dispense a aprovação (passo 1.3).
- Para coletar na hora: GitHub → **Actions → Sponsor Insights → Run workflow**
  (campo `campaign` opcional). Localmente, o comando equivalente é:

  ```bash
  npm run sponsor:insights -- --campaign festival-verao-2027-01
  ```

  Rode localmente só para testar e não faça commit do arquivo gerado. O
  workflow é a fonte oficial, e dois commits do mesmo arquivo geram conflito.

### 2.7 Acompanhar durante a campanha

- **GA4 → Relatórios → Tempo real:** abra um link do passo 2.5 no celular. A
  visita aparece em cerca de 30 s com a campanha `patrocinio-<id>`.
- **Relatório parcial:** pode ser gerado a qualquer momento. O período padrão
  vai do início da campanha até ontem.

  ```bash
  npm run sponsor:report -- --campaign festival-verao-2027-01
  ```

### 2.8 Gerar o relatório final

1. Espere **2 dias** depois do `end`. O GA4 leva de 24 a 48 h para consolidar
   os dados.
2. Puxe a `main` atualizada, para trazer o último snapshot de insights:

   ```bash
   git pull
   ```

3. Confira as consultas sem chamar a API:

   ```bash
   npm run sponsor:report -- --campaign festival-verao-2027-01 --dry-run
   ```

4. Gere o relatório:

   ```bash
   npm run sponsor:report -- --campaign festival-verao-2027-01
   ```

5. Envie ao cliente o `out/sponsor/festival-verao-2027-01/relatorio.html`
   (abre em qualquer navegador e pode ser impresso em PDF). O `relatorio.md`
   serve para colar em e-mail ou documento.

Opções úteis:

| Opção | Uso |
|---|---|
| `--start AAAA-MM-DD --end AAAA-MM-DD` | Outro período (ex.: comparar com a semana anterior à campanha) |
| `--out <pasta>` | Gravar o relatório em outra pasta |

### 2.9 Encerrar a campanha

1. **Mantenha** a campanha no JSON: o histórico do relatório depende dela. O
   selo some sozinho quando o evento sai da agenda.
2. Para tirar o selo antes disso (campanha cancelada), remova o id do evento
   de `eventIds` e acrescente o slug em `slugs`, para continuar reportando.
3. Tire o link patrocinado da bio, se ele estava lá.

---

## Como ler o relatório

| Indicador | O que significa |
|---|---|
| Visualizações da página do evento | Todas as visitas à página, de qualquer origem |
| Sessões vindas dos links da campanha | Visitas que chegaram pelos links com UTM: o efeito direto das peças |
| Impressões / cliques do destaque | Quantas vezes o card patrocinado ficou visível no site e quantas vezes foi clicado |
| CTR do destaque | Cliques ÷ impressões |
| Cliques em "Ver ingressos" | Visitantes enviados para a venda (a Agenda não vê a compra) |
| Alcance somado (Instagram) | Soma do alcance das peças. A mesma pessoa conta uma vez por peça |
| Sessões por conta alcançada | Quanto do alcance no Instagram virou visita ao site |

**Limites que vale explicar ao cliente:**

- **Bloqueio de rastreamento.** Visitantes que recusam cookies ou usam
  bloqueador são contados de forma agregada ou não são contados. Os números
  do site são um piso.
- **Stories.** Os números são os da última coleta antes de expirar, com até
  6 h de defasagem.
- **Stories com menos de 5 visualizações.** A Meta não informa insights nesse
  caso.

## Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| `GA4 Data API não configurada` | Falta `GA4_PROPERTY_ID` ou `GOOGLE_CREDENTIALS` no `.env` (passo 1.2) |
| "Esse e-mail não corresponde a uma Conta do Google" ao dar acesso no GA4 | A tela do GA4 recusou a conta de serviço. Confira a conta, espere se for nova ou dê o acesso pela API (passo 1.2, item 4) |
| `runReport falhou (403)` | Conta de serviço sem papel **Leitor** no GA4, acesso dado a uma conta diferente da de `GOOGLE_CREDENTIALS` ou API não ativada. Rode `npm run ga4:check` para saber qual (passo 1.2) |
| Aviso "impressões, cliques e saídas indisponíveis" | Dimensões `event_slug` e `link_type` não registradas (passo 1.1) |
| `Nenhum evento da campanha encontrado` | Id errado em `eventIds`, evento oculto ou já fora da agenda. Use `slugs` para eventos antigos |
| Sessões da campanha zeradas | Peças publicadas sem os links do passo 2.5, ou o período não cobre a divulgação |
| Instagram "sem dados (insufficient_viewers)" | Story com menos de 5 visualizações |
| Instagram "sem dados (error: … permissão …)" | Token sem `instagram_business_manage_insights` (passo 1.3) |
| Story não aparece no relatório | Id cadastrado depois de 24 h da publicação: os insights já tinham expirado |
| Workflow Sponsor Insights vermelho | Todas as coletas falharam; quase sempre é o token (passo 1.3) |
| `Cadastro inválido` | Erro no JSON. A mensagem diz qual campo; `npm run test:app` também mostra |
