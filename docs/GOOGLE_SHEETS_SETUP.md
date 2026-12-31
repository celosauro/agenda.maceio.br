# 📊 Configuração do Google Sheets — Lista de Perfis

Este guia explica como configurar a planilha privada que alimenta a lista de
perfis do Instagram monitorados. Os eventos do site vêm dos posts desses
perfis; não é necessária uma planilha de eventos.

## 🔐 Passo 1: Criar uma Conta de Serviço no Google Cloud

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/)
2. Crie um novo projeto ou selecione um existente
3. Vá em **APIs & Services** > **Enable APIs and Services**
4. Busque e ative a **Google Sheets API**
5. Vá em **APIs & Services** > **Credentials**
6. Clique em **Create Credentials** > **Service Account**
7. Preencha os dados e clique em **Create**
8. Pule as permissões opcionais e clique em **Done**
9. Clique na conta de serviço criada
10. Vá na aba **Keys** > **Add Key** > **Create new key**
11. Selecione **JSON** e clique em **Create**
12. Um arquivo JSON será baixado — **guarde-o com segurança!**

## 👤 Passo 2: Criar a planilha e a aba Perfis

1. Crie uma planilha no [Google Sheets](https://sheets.google.com/)
2. Crie (ou renomeie a primeira aba para) **Perfis**
3. A aba tem **apenas uma coluna**, com uma URL, `@handle` ou username por linha
4. A linha 1 pode ser um cabeçalho (`profile`, `perfil`, `url`...); ele é ignorado

| A |
|---|
| profile |
| https://www.instagram.com/fmacmaceio/ |
| @escritoriobotequimmcz |

```text
profile
https://www.instagram.com/fmacmaceio/
@escritoriobotequimmcz
```

Basta adicionar uma linha para monitorar um novo perfil. A cada 3 horas o
workflow **Sync Instagram Profiles** lê a aba, busca os detalhes dos perfis
novos na Apify e atualiza `scripts/ingest/instagram-profiles.json`.

- Perfis removidos da aba **não** são removidos automaticamente (política aditiva). Use `--prune` manualmente para desativá-los.
- A ativação/desativação individual continua em `scripts/ingest/instagram-profiles.json` (`enabled`).

## ⭐ Aba Posts (posts curados de perfis sazonais)

Perfis de outras cidades às vezes anunciam eventos em Maceió apenas de forma
sazonal. Em vez de monitorar todos os posts desses perfis, crie a aba **Posts**
e liste somente as URLs que devem ser capturadas.

A aba aceita cabeçalho opcional. Sem cabeçalho, a ordem é:
`url, perfil, categoria, local, endereco, observacao, expira_em, ativo`.

| url | perfil | categoria | local | endereco | observacao | expira_em | ativo |
|---|---|---|---|---|---|---|---|
| `https://www.instagram.com/p/CODIGO/` | `artistarecife` | `SHOW` | `Teatro Deodoro` | `Praça Multieventos, Maceió - AL` | `Turnê Maceió` | `31/01/2027` | `sim` |

Regras:

- `url` é obrigatória; aceita `p`, `reel` e `reels`, com ou sem username e query string.
- `perfil`, `categoria`, `local` e `endereco` são opcionais. Quando informados,
  viram o contexto padrão da extração e podem sobrescrever o que veio do post.
- `ativo` aceita `sim/nao`, `true/false`, `1/0`; vazio significa ativo.
- `expira_em` aceita `DD/MM/AAAA` ou `AAAA-MM-DD` e é inclusivo, no fuso
  `America/Maceio`. Depois da data, o post deixa de ser processado.
- A última linha vence em caso de URL repetida.
- Todos os eventos desses posts são marcados como `cityOverride` e **dispensam
  o filtro automático de cidade**. Cuide para listar apenas posts dedicados ao
  evento em Maceió; um post que liste várias cidades publicará todas.

O workflow **Sync Instagram Profiles** lê a aba a cada 3 horas e grava
`src/data/curated-posts.json`. O workflow **Fetch Instagram Events** processa
esses posts em cada rodada pelo job `curated`. Para atualizar manualmente:

```bash
npm run sync:curated-posts
npm run fetch:instagram -- --curated-posts --dry-run
```

## 🔗 Passo 3: Compartilhar a Planilha com a Conta de Serviço

1. Abra o JSON baixado no Passo 1 e copie o valor de `client_email`
2. Na planilha, clique em **Compartilhar**
3. Cole o e-mail da conta de serviço
4. Dê permissão de **Leitor** (Viewer)
5. Desmarque "Notificar pessoas" e clique em **Compartilhar**

⚠️ **Importante**: a planilha permanece privada! Só a conta de serviço terá acesso.

> Para semear a aba com `seed:profiles-sheet`, a conta de serviço precisa de
> permissão de **Editor**. Depois do seed, volte para **Leitor** — a
> sincronização periódica só lê a planilha.

## ⚙️ Passo 4: Configurar os Secrets no GitHub

1. Vá no seu repositório no GitHub
2. Acesse **Settings** > **Secrets and variables** > **Actions**
3. Adicione os seguintes secrets:

### `GOOGLE_SPREADSHEET_ID`
- O ID da planilha está na URL:
- `https://docs.google.com/spreadsheets/d/`**`SEU_ID_AQUI`**`/edit`

### `GOOGLE_CREDENTIALS`
- Abra o arquivo JSON baixado no Passo 1
- Copie **todo o conteúdo** do arquivo (uma linha só)
- Cole como valor do secret

### `GOOGLE_PROFILES_SHEET_NAME` (opcional)
- Nome da aba com a lista de perfis (padrão: `Perfis`)
- Pode ser definido como **variable** do repositório (`vars.GOOGLE_PROFILES_SHEET_NAME`)

### `GOOGLE_CURATED_POSTS_SHEET_NAME` (opcional)
- Nome da aba com os posts curados (padrão: `Posts`)
- Pode ser definido como **variable** do repositório (`vars.GOOGLE_CURATED_POSTS_SHEET_NAME`)

### `GOOGLE_PROFILES_SPREADSHEET_ID` (opcional)
- Use apenas se a lista de perfis ficar em uma planilha diferente de `GOOGLE_SPREADSHEET_ID`

## 🌱 Passo 5: Semear a aba com os perfis já existentes

O script `npm run seed:profiles-sheet` lê `scripts/ingest/instagram-profiles.json`,
une com o que já existe na aba e grava uma URL por linha, criando a aba se
necessário.

Rode **localmente** (o seed precisa da permissão de Editor da conta de serviço):

```bash
npm run seed:profiles-sheet -- --dry-run
npm run seed:profiles-sheet
```

## 🚀 Passo 6: Testar a sincronização

1. Vá em **Actions** no seu repositório
2. Selecione **Sync Instagram Profiles**
3. Clique em **Run workflow**
4. Confira nos logs quantos perfis foram lidos e se há novos

O workflow roda automaticamente a cada 3 horas. O **Fetch Instagram Events**
usa a configuração atualizada na rodada seguinte ([COLETA_RODADAS.md](COLETA_RODADAS.md)).

## 🔧 Executar localmente

1. Crie um arquivo `.env` na raiz do projeto:

```env
GOOGLE_SPREADSHEET_ID=seu_id_da_planilha
GOOGLE_PROFILES_SHEET_NAME=Perfis
GOOGLE_CURATED_POSTS_SHEET_NAME=Posts
GOOGLE_CREDENTIALS={"type":"service_account",...}
```

2. Instale as dependências:

```bash
npm install
```

3. Valide:

```bash
npm run seed:profiles-sheet -- --dry-run
npm run sync:instagram -- --dry-run --skip-posts
```

## ❓ Solução de Problemas

### Erro: "The caller does not have permission"
- Verifique se compartilhou a planilha com o `client_email` da conta de serviço
- Para o seed, a permissão precisa ser **Editor**

### Erro: "Aba X não encontrada. Abas disponíveis: ..."
- O `GOOGLE_SPREADSHEET_ID` aponta para outra planilha ou o nome da aba está diferente
- Ajuste `GOOGLE_PROFILES_SHEET_NAME` ou o ID da planilha

### Erro: "Unable to parse range"
- O nome da aba não existe na planilha; confira maiúsculas/minúsculas e espaços

### Erro: "API has not been used in project"
- Ative a Google Sheets API no Google Cloud Console

## 📝 Planilha de eventos (legado)

O fluxo de eventos via planilha foi descontinuado: o site usa apenas os eventos
extraídos dos posts do Instagram. Não há mais script nem workflow de importação
de eventos por planilha; use `scripts/ingest/instagram-pipeline.js` (via
`npm run fetch:instagram`) para o fluxo atual.
