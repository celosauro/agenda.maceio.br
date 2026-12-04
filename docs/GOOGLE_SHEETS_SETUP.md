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

Basta adicionar uma linha para monitorar um novo perfil. A cada 2 horas o
workflow **Sync Instagram Profiles** lê a aba, busca os detalhes dos perfis
novos na Apify e atualiza `scripts/instagram-profiles.json`.

- Perfis removidos da aba **não** são removidos automaticamente (política aditiva). Use `--prune` manualmente para desativá-los.
- A ativação/desativação individual continua em `scripts/instagram-profiles.json` (`enabled`).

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

### `GOOGLE_PROFILES_SPREADSHEET_ID` (opcional)
- Use apenas se a lista de perfis ficar em uma planilha diferente de `GOOGLE_SPREADSHEET_ID`

## 🌱 Passo 5: Semear a aba com os perfis já existentes

O script `npm run seed:profiles-sheet` lê `scripts/instagram-profiles.json`,
une com o que já existe na aba e grava uma URL por linha, criando a aba se
necessário.

No GitHub, rode manualmente o workflow **Seed Profiles Sheet**:

1. `dry_run = true` (padrão) para conferir a lista.
2. Rode de novo com `dry_run = false` para gravar.

Localmente:

```bash
npm run seed:profiles-sheet -- --dry-run
npm run seed:profiles-sheet
```

## 🚀 Passo 6: Testar a sincronização

1. Vá em **Actions** no seu repositório
2. Selecione **Sync Instagram Profiles**
3. Clique em **Run workflow**
4. Confira nos logs quantos perfis foram lidos e se há novos

O workflow roda automaticamente a cada 2 horas. O **Fetch Instagram Events**
continua a cada 6 horas, usando a configuração atualizada.

## 🔧 Executar localmente

1. Crie um arquivo `.env` na raiz do projeto:

```env
GOOGLE_SPREADSHEET_ID=seu_id_da_planilha
GOOGLE_PROFILES_SHEET_NAME=Perfis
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

O script `scripts/fetch-events.js` e o antigo workflow de eventos foram
descontinuados: o site usa os eventos extraídos dos posts do Instagram. Se
algum dia precisar voltar a importar eventos de uma planilha, o script ainda
pode ser executado manualmente, mas não faz parte do fluxo automático.
