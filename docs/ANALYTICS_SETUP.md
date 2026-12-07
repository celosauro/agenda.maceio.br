# Google Analytics 4 — configuração

A medição de audiência é feita **direto pelo site, com `gtag.js`**. Não há Google
Tag Manager no caminho e nenhuma tag precisa ser criada em painel: o build
injeta o snippet com o Measurement ID, o Consent Mode v2 e o `page_view` de
cada rota.

## Identificadores

| Item | Valor |
|---|---|
| Measurement ID (GA4) | o **novo** stream web criado no passo 1 (formato `G-…`) |
| Stream antigo "Index" | `G-0ZVS3H7CGE` — **não usar**: está vinculado ao container GTM `GTM-NZLP2SG9` |
| Container GTM | `GTM-NZLP2SG9` — não é mais usado pelo site |

### Por que um stream novo

O Measurement ID `G-0ZVS3H7CGE` foi criado pelo fluxo do GTM e ficou
**vinculado ao container** `GTM-NZLP2SG9`. O `gtag.js` servido para esse ID é o
próprio container, que por sua vez pede o "destino" `gtag/destination?id=G-…` —
que devolve o container de novo. O resultado é um laço: nenhum destino
inicializa e **nenhum hit é enviado**, mesmo sem GTM na página.

Um stream criado diretamente no Google Analytics não tem esse vínculo: o
`gtag.js` é o bundle normal e a coleta funciona. Os dados continuam na mesma
propriedade — só o fluxo de coleta muda.

## Como funciona

```
Build (Vite)                         Navegador                     Google
────────────                         ─────────                     ──────
vite.config.ts injeta no <head>:
  1. consent default DENIED  ───────► dataLayer (stub gtag)
  2. restaura escolha salva  ───────► consent update
  3. gtag('js') + config             gtag('config', 'G-…',
       send_page_view: false            { send_page_view: false })
  4. <script async gtag.js>  ───────► gtag.js  ───────────────────► GA4
                                              ▲
ConsentProvider (React)  ─────────────────────┘ consent update (banner)
usePageMeta (por rota)   ─────────────────────┘ gtag('event', 'page_view')
```

- **`send_page_view: false`**: a carga inicial não envia `page_view` automático.
  O site envia um por rota, depois de atualizar `document.title` — cobre home,
  evento, coleções, categorias, locais e 404, inclusive rotas lazy.
- **Consent Mode v2**: com `analytics_storage` negado, o Google recebe pings
  sem cookies (medição agregada). Nenhum cookie `_ga` é gravado sem aceite.
- **Páginas estáticas de evento**: herdam o snippet, pois o
  `generate-static-pages.mjs` usa o `dist/index.html` como base.
- **AdSense**: compartilha o mesmo `dataLayer`/Consent Mode.

## Passo 1 — criar o stream web (uma vez)

Abra <https://analytics.google.com/> → propriedade do site:

1. **Administrador** → **Fluxos de dados** → **Adicionar fluxo** → **Web**.
2. URL do site: `https://agenda.maceio.br`; nome do fluxo: `Site`.
3. **Criar fluxo** e copie o **ID do fluxo** (canto superior direito).
4. Guarde o valor: é o `VITE_GA4_ID` do deploy.

## Passo 2 — desligar o page_view automático do histórico

Ainda em **Fluxos de dados** → stream **Site**:

1. Em **Medição otimizada**, clique no ícone de engrenagem (⚙).
2. Desligue **"Mudanças de página com base em eventos de histórico do navegador"**.
3. **Salvar**.

> Por que: o GA4 já dispara `page_view` a cada mudança de histórico. Com essa
> opção ligada, cada navegação da SPA contaria **duas vezes** (a do GA4 + a do
> site).

Opcional: **Administrador → Coleta e retenção de dados** → desligar
**Sinais do Google** e definir **retenção em 14 meses**.

## Passo 3 — informar o ID no deploy

Crie a variable no repositório (**Settings → Secrets and variables → Actions →
Variables**):

| Variable | Valor |
|---|---|
| `VITE_GA4_ID` | `G-…` (ID do passo 1) |

O `deploy.yml` já repassa a variable ao build. Sem ela, o build avisa no log e
**não injeta snippet** (o site fica sem medição, mas nada quebra).

Local (`.env.local`, ignorado pelo git): `VITE_GA4_ID=G-…`. Sem a variável, o
dev server não injeta snippet — bom para não poluir os dados de produção.

## Validação

### Automática

```bash
npm run lint
npm test
npx playwright test e2e/analytics.spec.ts
npm run build   # confira dist/index.html e dist/evento/*/index.html
```

### Manual (site ao vivo)

1. Abra o site com o DevTools → **Rede**, filtro `collect`.
   Cada rota deve gerar **um** `…/g/collect` com `en=page_view`, e `dl`/`dt`
   correspondentes à página atual.
2. **Recusar** o banner: nenhum cookie `_ga` em **Aplicativo → Cookies**.
   **Aceitar**: `_ga` e `_ga_<ID do fluxo>` aparecem.
3. **GA4 → Relatórios → Tempo real**: a visita aparece em ~30 s.
4. Navegue home → evento: a URL e o título do hit mudam, sem duplicidade.

## Solução de problemas

| Sintoma | Causa provável |
|---|---|
| Nenhum hit em `/g/collect` | ID vinculado ao GTM (ver "Por que um stream novo"); usar o ID do stream criado no passo 1 |
| Nenhum dado no GA4 | `VITE_GA4_ID` ausente no build (confira o HTML: deve ter `gtag/js?id=G-…`), bloqueador de anúncios ou banner não aceito |
| `page_view` duplicado por navegação | **Medição otimizada → histórico do navegador** ainda ligada no stream |
| `page_title` errado no detalhe | Snippet não é o do build, ou a rota não usa `usePageMeta` |
| Cookies `_ga` aparecem sem aceite | Consent default não está antes do `gtag.js` no HTML (conferir a ordem injetada) |
| Banner reapareceu | Esperado ao subir `CONSENT_VERSION` (hoje 2) |
| Snippet antigo do GTM no HTML | HTML em cache do CDN; aguardar a invalidação ou forçar recarga |

## Fase 2 — eventos customizados

O helper `trackEvent(nome, params)` em `src/lib/analytics.ts` já envia
`gtag('event', nome, params)` — não precisa de configuração no GA4 para
aparecer em **Tempo real**; para virar relatório, marque o evento como
conversão em **Administrador → Eventos**. Sugestões:

- `view_event` — slug, categoria e local no detalhe do evento;
- `select_content` — clique em ingresso/mais informações;
- `share` — compartilhamento (WhatsApp etc.);
- `generate_lead` — envio do formulário de feedback.

Atualize a política de privacidade se novos dados pessoais forem coletados.
