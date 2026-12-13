# Configuração da conta Meta para publicar no Instagram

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
token são automatizadas por `scripts/instagram-token.mjs`.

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

> Não automatize o dashboard. Não há API pública para criar app/produto nem
> para cadastrar redirect URI, e automação de navegador é frágil.

Referências:

- <https://developers.facebook.com/docs/instagram-platform/create-an-instagram-app>
- <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login>
- <https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login>

## 5. Gerar o token de 60 dias

Coloque as credenciais do app no `.env` (ignorado pelo Git):

```bash
IG_APP_ID=1234567890
IG_APP_SECRET=abcdef0123456789
```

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
| `npm run ig:token -- --no-write` | Não grava o `.env.local` |

> O App Secret fica apenas na máquina local. Nunca o coloque no GitHub, em
> issues ou em logs.

## 6. Configurar o GitHub

Crie o Environment com revisor obrigatório:

```bash
cd ~/projects/agenda.maceio.br
ME=$(gh api user -q .id)
gh api -X PUT repos/celosauro/agenda.maceio.br/environments/instagram --input - <<JSON
{
  "reviewers": [{ "type": "User", "id": $ME }],
  "prevent_self_review": false
}
JSON
```

- `prevent_self_review: true` impede a mesma pessoa que disparou o run de
  aprovar. Para runs agendados não faz diferença; use `true` se houver um
  segundo revisor.
- Environments com revisor obrigatório exigem repositório público ou plano Pro.
  Este repositório é público.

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
gh api repos/celosauro/agenda.maceio.br/environments/instagram -q '.reviewers'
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
| `URL Blocked` / `Invalid redirect_uri` | Redirect URI diferente da cadastrada | Cadastre `http://127.0.0.1:8765/callback` sem barra final |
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
- [ ] Conta adicionada como testadora
- [ ] Redirect URI `http://127.0.0.1:8765/callback` cadastrada
- [ ] `IG_APP_ID` e `IG_APP_SECRET` no `.env`
- [ ] `npm run ig:token` concluído e `.env.local` gravado
- [ ] `npm run ig:token -- --check` retorna `0/100`
- [ ] Environment `instagram` com revisor
- [ ] Secrets `IG_USER_ID` e `IG_ACCESS_TOKEN` cadastrados
- [ ] Variáveis `IG_API_VERSION` e `IG_PUBLISH_ENABLED` cadastradas
