# Google Analytics 4 — configuração

A medição de audiência é feita **direto pelo site, com `gtag.js`**. Não há Google
Tag Manager no caminho e nenhuma tag precisa ser criada em painel: o build
injeta o snippet com o Measurement ID, o Consent Mode v2 e o `page_view` de
cada rota.

## Identificadores

| Item | Valor |
|---|---|
| Measurement ID (GA4) | `G-9SX4L0YFHL` |
| Stream | **Site** — `https://agenda.maceio.br` (código `16496196311`) |
| Stream antigo | **Index** — `G-0ZVS3H7CGE`, **não usar**: vinculado ao container GTM `GTM-NZLP2SG9` |
| Container GTM | `GTM-NZLP2SG9` — não é mais usado pelo site |

### Por que o stream "Index" foi substituído

O Measurement ID `G-0ZVS3H7CGE` nasceu no fluxo do GTM e ficou **vinculado ao
container** `GTM-NZLP2SG9`. O `gtag.js` servido para esse ID é o próprio
container, que pede o "destino" `gtag/destination?id=G-…` — que devolve o
container de novo. O resultado é um laço: nenhum destino inicializa e
**nenhum hit é enviado**, mesmo sem GTM na página.

O stream **Site** foi criado direto no Google Analytics, sem esse vínculo: o
`gtag.js` é o bundle normal e a coleta funciona. Os dois streams ficam na mesma
propriedade — os dados aparecem nos mesmos relatórios.

## Como funciona

```
Build (Vite)                         Navegador                     Google
────────────                         ─────────                     ──────
vite.config.ts injeta no <head>:
  1. consent default DENIED  ───────► dataLayer (stub gtag)
  2. restaura escolha salva  ───────► consent update
  3. gtag('set', 'send_page_view', false)   ◄── antes do js
  4. gtag('js') + config             gtag('config', 'G-…',
       send_page_view: false            { send_page_view: false })
  5. <script async gtag.js>  ───────► gtag.js  ───────────────────► GA4
                                              ▲
ConsentProvider (React)  ─────────────────────┘ consent update (banner)
usePageMeta (por rota)   ─────────────────────┘ gtag('event', 'page_view')
```

- **`send_page_view: false` em duas camadas**: `gtag('set', 'send_page_view',
  false)` **antes** do `js` e também no `config`. O Google tag dispara o
  `page_view` na inicialização e ignora o parâmetro passado apenas no `config`;
  o `set` é o que realmente impede a duplicidade. O site envia um `page_view`
  por rota, depois de atualizar `document.title` — cobre home, evento,
  coleções, categorias, locais e 404, inclusive rotas lazy.
- **Consent Mode v2**: com `analytics_storage` negado, o Google recebe pings
  sem cookies (medição agregada). Nenhum cookie `_ga` é gravado sem aceite.
- **Páginas estáticas de evento**: herdam o snippet, pois o
  `generate-static-pages.mjs` usa o `dist/index.html` como base.
- **AdSense**: compartilha o mesmo `dataLayer`/Consent Mode.

## Painel do GA4 — o único ajuste

Em <https://analytics.google.com/> → **Administrador** → **Fluxos de dados** →
stream **Site**:

1. Em **Medição otimizada**, clique no ícone de engrenagem (⚙).
2. Desligue **"Mudanças de página com base em eventos de histórico do navegador"**.
3. **Salvar**.

> Por que: o GA4 dispara `page_view` sozinho a cada mudança de histórico. Com
> essa opção ligada, cada navegação da SPA contaria **duas vezes** (a do GA4 +
> a do site).

Opcional: **Administrador → Coleta e retenção de dados** → desligar
**Sinais do Google** e definir **retenção em 14 meses**.

## Deploy

O `deploy.yml` já traz o ID como padrão — **nada a configurar no GitHub**:

```yaml
VITE_GA4_ID: ${{ vars.VITE_GA4_ID || 'G-9SX4L0YFHL' }}
```

- Para usar outro stream, crie a variable `VITE_GA4_ID` em
  **Settings → Secrets and variables → Actions → Variables** (ela tem
  precedência sobre o padrão).
- Local (`.env.local`, ignorado pelo git): `VITE_GA4_ID=G-9SX4L0YFHL`.
  Sem a variável, o dev server não injeta snippet — bom para não poluir os
  dados de produção.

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
   **Aceitar**: `_ga` e `_ga_9SX4L0YFHL` aparecem.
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
