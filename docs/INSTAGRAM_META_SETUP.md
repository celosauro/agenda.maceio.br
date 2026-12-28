# Configuração da conta Meta para publicar no Instagram

> Versão em HTML, com menus da Meta traduzidos em pt-BR, links e checklist
> interativo: [INSTAGRAM_META_SETUP.html](INSTAGRAM_META_SETUP.html).
> Publicação automática dos carrosséis (Rola hoje e Fim de semana):
> [INSTAGRAM_PUBLISHING.md](INSTAGRAM_PUBLISHING.md).

Guia para criar o app Meta, autorizar a conta profissional e obter o token de
longa duração usado pela API oficial de publicação (Instagram Login).

- **Público:** mantenedores da Agenda Maceió.
- **Tempo estimado:** 30–40 minutos.
- **Escopo:** conta, app, token e secrets do GitHub. A geração dos slides e a
  publicação em si ficam nos scripts de carrossel e no workflow de publicação.
- **O que este guia não faz:** criar posts, agendar publicação e revisar flyers.

## 1. Visão geral

O fluxo usa a **Instagram API with Instagram Login** (`graph.instagram.com`).
Ela aceita contas profissionais (Empresa ou Creator) e **não exige Página do
Facebook**. A publicação do carrossel faz quatro chamadas:

1. `POST /<IG_ID>/media` para cada slide (`is_carousel_item=true`, `alt_text`);
2. `POST /<IG_ID>/media` com `media_type=CAROUSEL` e `children`;
3. `GET /<CONTAINER_ID>?fields=status_code` até `FINISHED`;
4. `POST /<IG_ID>/media_publish` com `creation_id`.

A Meta não expõe API para criar app, adicionar produto, cadastrar a Redirect URI
ou autorizar a conta. Esses passos são manuais. A obtenção e a renovação do
token são automatizadas por `scripts/ingest/instagram-token.mjs`.

## 2. Pré-requisitos

- Conta do Instagram **pública** e **profissional**.
- Conta do Facebook com acesso a <https://developers.facebook.com/apps>.
- Acesso de admin ao repositório `celosauro/agenda.maceio.br`.
- Node.js 22+ e `gh` autenticado (`gh auth status`).
- App do Instagram instalado no celular para concluir o login.

## 3. Conta do Instagram

1. App do Instagram → **Configurações e privacidade → Tipo de conta e
   ferramentas**.
2. Escolha **Profissional → Criador de conteúdo** (Empresa também funciona).
3. Em **Alterar categoria**, selecione **Criador de conteúdo digital**.
   A categoria é apenas um rótulo público; não afeta a API.
4. **Torne o perfil público** e ative a autenticação em dois fatores.

Por que Creator: é o tipo natural para um perfil de conteúdo e evita a
associação com Página do Facebook. O requisito da API é apenas "conta
profissional + pública + adicionada ao app como testadora". O nome do escopo
(`instagram_business_content_publish`) é só nomenclatura da Meta.

Referência: <https://help.instagram.com/502981923235522>

## 4. Criar o app Meta

1. Abra <https://developers.facebook.com/apps> → **Create App**.
2. Caso de uso **Other** → tipo **Business** → nome e e-mail de contato.
3. Em **Add products**, localize **Instagram** → **Set up**.
   O **API setup with Instagram login** é adicionado automaticamente.
4. Em **API setup with Instagram login → Generate access tokens**, clique em
   **Add account** e faça login com a conta do Instagram. Ela precisa ser
   pública.
5. Em **3. Set up Instagram business login → Set up**, cadastre a Redirect URL
   exatamente assim (sem barra no final):

   ```text
   http://127.0.0.1:8765/callback
   ```

6. Em **Business login settings**, copie:
   - **Instagram App ID**
   - **Instagram App Secret**

7. Mantenha o app em **Development mode**. Para publicar na própria conta não é
   necessário App Review (Standard Access + conta com papel no app bastam).

> `IG_APP_ID` é o **Instagram App ID** exibido em *Business login settings*, não o
> Meta App ID de *App settings → Basic*. Os dois costumam ser números diferentes;
> o `client_id` da URL de autorização precisa ser o Instagram App ID.

> Não há API pública para criar o app, adicionar o produto nem cadastrar a
> Redirect URI: esses passos são manuais ou feitos pelo script assistido da
> seção 4.1, sempre em uma sessão já autenticada.

Referências:

- <https://developers.facebook.com/docs/instagram-platform/create-an-instagram-app>
- <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login>
- <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login>

### 4.1 Automação assistida com Playwright (opcional)

`npm run meta:setup` abre o Chromium em uma **sessão persistente** e tenta
executar os passos acima: detecta se você está logado, cria o app (Outro →
Empresa), adiciona o produto Instagram, cadastra a Redirect URI do Business
Login e lê o Instagram App ID/Secret (gravando no `.env` com `--write-env`).
O painel da Meta muda com frequência; quando um seletor falha, o script salva
um print em `.cache/meta-setup/artifacts/`, pausa e pede para você concluir a
etapa na janela aberta. Ao pressionar Enter, ele retoma.

Requisitos:

- Chromium do Playwright instalado (`npx playwright install chromium`);
- terminal interativo (no WSL a janela abre via WSLg);
- `.cache/` já é ignorado pelo Git — o perfil e os prints ficam fora do
  repositório.

Uso:

```bash
# 1ª execução: faça login manualmente na janela aberta (o script só espera)
npm run meta:setup -- --email voce@exemplo.com

# Só verifica a sessão e lista os apps visíveis, sem clicar em nada
npm run meta:setup -- --dry-run

# Também grava IG_APP_ID/IG_APP_SECRET no .env quando conseguir lê-los na tela
npm run meta:setup -- --email voce@exemplo.com --write-env
```

Se preferir não passar `--email` a cada execução, defina
`IG_CONTACT_EMAIL=voce@exemplo.com` no `.env`; o script usa esse valor como
padrão.

| Opção | Descrição |
|---|---|
| `--profile DIR` | Perfil persistente (padrão: `.cache/meta-setup/profile`). Guarda a sessão logada |
| `--cdp URL` | Conecta a um Chrome já aberto com `--remote-debugging-port=9222` e usa uma aba nova |
| `--channel NOME` | Canal do Chromium (ex.: `chrome`, `msedge`); ignorado com `--cdp` |
| `--app-name NOME` | Nome do app a reutilizar ou criar (padrão: `Agenda Maceió Publisher`) |
| `--app-id ID` | Meta App ID (o número em `/apps/<id>/`). Usa este app e pula busca/criação |
| `--setup-url URL` | URL da página API Setup do app; abre direto após o login |
| `--email EMAIL` | E-mail de contato usado na criação do app |
| `--redirect-uri URL` | Redirect URI (padrão: `http://127.0.0.1:8765/callback`) |
| `--write-env` | Grava App ID/Secret no `.env` se conseguir lê-los na tela |
| `--dry-run` | Não clica em nada; só mostra se está logado e lista os apps |
| `--no-interactive` | Nunca pausa para etapas manuais; falha com print |
| `--login-timeout MIN` | Espera pelo login manual (padrão: 10 min; `0` não espera) |

Se o app já existe, aponte direto para a página de API Setup. O número em
`/apps/<id>/` é o **Meta App ID**; o `IG_APP_ID` do `.env` é o **Instagram App
ID** (outro número):

```bash
npm run meta:setup -- \
  --setup-url "https://developers.facebook.com/apps/<meta-app-id>/instagram-business/API-Setup/" \
  --write-env
```

A página real do produto Instagram é
`https://developers.facebook.com/apps/<meta-app-id>/instagram-business/API-Setup/`.
É nela que ficam *Generate access tokens*, *Set up Instagram business login* e
*Business login settings*.

Para usar uma sessão já logada em outro navegador, inicie o Chrome com
depuração remota em um perfil dedicado e conecte o script:

```bash
# No Windows (PowerShell), em um perfil separado do Chrome
& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --remote-debugging-port=9222 `
  --user-data-dir="$env:LOCALAPPDATA\meta-setup-chrome"

# No WSL/Windows, conecte o script à sessão
npm run meta:setup -- --cdp http://127.0.0.1:9222 --email voce@exemplo.com
```

> Em WSL2, o Chrome do Windows precisa escutar em uma interface alcançável pelo
> WSL (ou use o perfil persistente padrão, que já funciona via WSLg). O
> `--cdp` também funciona com o Chrome/Edge abertos no próprio Windows.

O que continua manual, por segurança:

- login, senha, 2FA e eventuais captchas: o script nunca digita credenciais;
- adicionar a conta do Instagram (*Add account*): o login é feito no popup;
- confirmar etapas em que o layout da Meta mudou (o script avisa e pausa).

O script nunca imprime o App Secret (usa `maskSecret`), não é usado em CI e não
substitui a revisão do app no dashboard.

## 5. Gerar o token de 60 dias

Coloque as credenciais do app no `.env` (ignorado pelo Git):

```bash
IG_APP_ID=1234567890
IG_APP_SECRET=abcdef0123456789
```

> Se você rodou `npm run meta:setup -- --write-env`, o script pode ter lido o
> Instagram App ID e o App Secret da tela e preenchido essas duas linhas. Confira
> o `.env` antes de continuar.

Rode:

```bash
npm run ig:token
```

O script:

1. sobe um servidor local em `http://127.0.0.1:8765/callback`;
2. imprime a URL de autorização com `state` aleatório;
3. troca o `code` por token curto e depois por token longo (60 dias);
4. grava `IG_USER_ID`, `IG_ACCESS_TOKEN` e `IG_TOKEN_EXPIRES_AT` no `.env.local`;
5. valida `/me` e o limite de publicação.

O único passo manual é abrir a URL impressa e clicar em **Permitir**.

Para já gravar os secrets no GitHub (requer o Environment criado na etapa 6):

```bash
npm run ig:token -- --github --env instagram
```

Opções úteis:

| Comando | O que faz |
|---|---|
| `npm run ig:token` | Autoriza a conta e grava o token no `.env.local` |
| `npm run ig:token -- --check` | Valida o token, mostra a validade e o limite |
| `npm run ig:token -- --refresh` | Renova o token por mais 60 dias |
| `npm run ig:token -- --github --env instagram` | Também grava os secrets no GitHub |
| `npm run ig:token -- --check --github --env instagram` | Valida e grava os secrets no GitHub sem renovar o token |
| `npm run ig:token -- --no-write` | Não grava o `.env.local` |

> O App Secret fica apenas na máquina local. Nunca o coloque no GitHub, em
> issues ou em logs.

### Alternativa: token gerado no painel (sem Redirect URI)

Se o OAuth local falhar com `Invalid redirect_uri` ou você não quiser configurar
a Redirect URI, o próprio painel gera um token de 60 dias:

1. No app, abra **Instagram → API setup with Instagram login**.
2. Em **Generate access tokens**, clique em **Generate token** ao lado da conta
   do Instagram adicionada e faça login.
3. Copie o token e cole no `.env.local` (ignorado pelo Git):

   ```bash
   IG_ACCESS_TOKEN=...
   ```

4. Valide e descubra o `IG_USER_ID`:

   ```bash
   npm run ig:token -- --check
   ```

   O comando imprime `user_id` e o limite de publicação. Copie o `user_id` para
   o `.env.local`:

   ```bash
   IG_USER_ID=...
   ```

5. Para gravar os secrets no GitHub (sem renovar o token):

   ```bash
   npm run ig:token -- --check --github --env instagram
   ```

O `--refresh` continua funcionando com esse token (o endpoint de renovação não
usa Redirect URI), desde que o token tenha ao menos 24 h. O fluxo `mint` com
Redirect URI só é necessário para gerar um token novo pelo OAuth local.

### Escopo de insights (relatórios de patrocínio)

O `npm run ig:token` pede também `instagram_business_manage_insights`, usado
por `scripts/marketing/sponsor-insights.mjs` (alcance, views e interações das
peças patrocinadas). O token gerado pelo painel (**Generate token**) já
costuma trazer o escopo. Se a coleta falhar com erro de permissão, gere um
token novo (`npm run ig:token`) e atualize os secrets com
`--github --env instagram`.

Confira com `npm run ig:token -- --check`: a lista de permissões precisa
incluir `instagram_business_manage_insights`. Sem ela, a coleta falha com erro
de permissão e o workflow `sponsor-insights.yml` fica vermelho.

## 6. Configurar o GitHub

Crie o Environment sem revisor e restrito à branch `main`:

```bash
REPO=repos/celosauro/agenda.maceio.br/environments/instagram
gh api -X PUT "$REPO" --input - <<JSON
{
  "reviewers": null,
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
}
JSON
gh api -X POST "$REPO/deployment-branch-policies" -f name=main -f type=branch
```

- Sem revisor, os carrosséis são publicados sozinhos. Com um revisor, cada post
  fica parado até a aprovação e trava os seguintes.
- A restrição de branch impede que um workflow de outra branch leia o token.

Cadastre os secrets no nível do Environment:

```bash
gh secret set IG_USER_ID --env instagram
gh secret set IG_ACCESS_TOKEN --env instagram
gh variable set IG_API_VERSION --env instagram --body "v27.0"
gh variable set IG_PUBLISH_ENABLED --env instagram --body "true"
```

`gh secret set` sem `--body` solicita o valor de forma oculta. Evite `--body`
para não deixar o token no histórico do shell.

Confira:

```bash
gh secret list --env instagram
gh variable list --env instagram
gh api repos/celosauro/agenda.maceio.br/environments/instagram -q '.protection_rules'
```

## 7. Verificar a configuração

```bash
npm run ig:token -- --check
```

Saída esperada:

```text
✓ Token válido para @agendamaceio (user_id 1784...).
  Token: IGAA…abcd (120 caracteres)
  Validade: 2027-02-09T12:00:00.000Z (60 dias).
  Publicações nas últimas 24 h: 0/100.
```

Equivalentes manuais:

```bash
curl -s "https://graph.instagram.com/v27.0/me?fields=user_id,username&access_token=$IG_ACCESS_TOKEN"
curl -s "https://graph.instagram.com/v27.0/$IG_USER_ID/content_publishing_limit?fields=quota_usage,config&access_token=$IG_ACCESS_TOKEN"
```

## 8. Renovação do token

O token longo dura 60 dias. Rode mensalmente:

```bash
npm run ig:token -- --check
npm run ig:token -- --refresh
```

O `--refresh` exige token com pelo menos 24 horas de vida e atualiza o
`.env.local`. Para atualizar o secret:

```bash
npm run ig:token -- --refresh --github --env instagram
```

Limitação: o `GITHUB_TOKEN` do Actions não altera Secrets. Automatizar isso
exige um PAT com permissão de secrets; por enquanto a renovação é local.

## 9. Segurança

- Nunca versione `.env`, `.env.local`, App Secret ou tokens.
- O token fica apenas no `.env.local` (ignorado) e no Environment `instagram`.
- Não imprima o token em logs ou step summaries. O script usa `maskSecret`.
- Se houver vazamento: troque o App Secret no dashboard e gere um token novo.
- O job de geração não deve receber token; apenas o job de publicação.

## 10. Solução de problemas

| Erro | Causa provável | Correção |
|---|---|---|
| `Invalid redirect_uri` / `Solicitação inválida` | Redirect URI não cadastrada exatamente no app do `client_id` | Cadastre `http://127.0.0.1:8765/callback` em *Business login settings → OAuth Redirect URIs* e no popup *Set up Instagram business login*; confirme que `IG_APP_ID` é o **Instagram App ID**. Alternativa: token gerado no painel (seção 5) |
| `Matching code was not found or was already used` | Code expirou (1 h) ou foi reutilizado | Rode `npm run ig:token` de novo |
| `Insufficient developer role` | Conta não é testadora do app | **Add account** em *API setup with Instagram login* |
| `The access token could not be decrypted` | Token inválido/expirado | Gere um token novo |
| `The media could not be fetched` | URL não pública, não HTTPS ou não JPEG | Confira o deploy do Pages e o `Content-Type` |
| `The aspect ratio is not supported` | Slide fora de 4:5–1.91:1 | Use 1080×1350 |
| `Application request limit reached` | Limite de 100 posts/24 h | Confira `content_publishing_limit` |
| `Page Publishing Authorization` | Página vinculada exige PPA | Só aparece no fluxo com Página |

Referência de erros:
<https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/error-codes>

## 11. Apêndice — Página do Facebook (opcional)

Só é necessária para cross-posting no Business Suite ou para o fluxo com
Facebook Login. Para publicar via API, não é preciso.

1. Crie a Página em <https://www.facebook.com/pages/create> (manual).
2. No app do Instagram, vincule em **Configurações → Ferramentas e controles de
   empresa → Página do Facebook**.
3. Não migre para “API setup with Facebook login” sem necessidade: isso adiciona
   `pages_read_engagement` e o risco de Page Publishing Authorization.

## 12. Links

- Apps Meta: <https://developers.facebook.com/apps>
- Visão geral da plataforma: <https://developers.facebook.com/docs/instagram-platform/overview>
- Criar app: <https://developers.facebook.com/docs/instagram-platform/create-an-instagram-app>
- Instagram Login: <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login>
- Business Login: <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login>
- Publicação de conteúdo: <https://developers.facebook.com/docs/instagram-platform/content-publishing>
- Contêiner de mídia: <https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media>
- Publicar contêiner: <https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media_publish>
- Status do contêiner: <https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-container>
- Limite de publicação: <https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit>
- Contas profissionais: <https://help.instagram.com/502981923235522>

## 13. Checklist

- [ ] Conta profissional, pública, categoria definida
- [ ] App Business criado com o produto Instagram
- [ ] (Opcional) `npm run meta:setup` executado em sessão logada
- [ ] Conta adicionada como testadora
- [ ] Redirect URI `http://127.0.0.1:8765/callback` cadastrada
- [ ] `IG_APP_ID` e `IG_APP_SECRET` no `.env`
- [ ] `npm run ig:token` concluído e `.env.local` gravado
- [ ] `npm run ig:token -- --check` retorna `0/100`
- [ ] Environment `instagram` sem revisor e restrito à `main`
- [ ] Secrets `IG_USER_ID` e `IG_ACCESS_TOKEN` cadastrados
- [ ] Variáveis `IG_API_VERSION` e `IG_PUBLISH_ENABLED` cadastradas
