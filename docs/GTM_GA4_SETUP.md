# Google Analytics 4 via Google Tag Manager — Guia de Configuração

Este documento descreve o que **já está implementado no código** e o que precisa
ser configurado **nos painéis e no GitHub depois do deploy** para a medição de
audiência funcionar.

## Identificadores

| Item | Valor |
|---|---|
| Container GTM | `GTM-NZLP2SG9` |
| Propriedade GA4 — Measurement ID | `G-0ZVS3H7CGE` |
| Data stream (web) | "Index" — `https://agenda.maceio.br` — código `16492084141` |

## Arquitetura

```
Build (Vite)                    Navegador                        Google
─────────────                   ─────────                        ──────
vite.config.ts injeta no <head>:
  1. consent default DENIED  →  dataLayer (stub gtag)
  2. restaura escolha salva  →  consent update (se houver)
  3. <script async gtm.js>   →  GTM container GTM-NZLP2SG9  →  GA4 G-0ZVS3H7CGE
                                     ↑
ConsentProvider (React)      →  consent update conforme o banner
usePageMeta (por rota)       →  dataLayer.push({ event: 'page_view', … })
                                     ↑
                                GTM: tag "GA4 Event" com trigger
                                Custom Event `page_view`
```

- **Consent Mode v2**: nada de cookies sem aceite. Com `analytics_storage`
  negado, o Google tag envia *pings sem cookies* (medição agregada/modelagem).
- **SPA**: o `page_view` é explícito, disparado pelo `usePageMeta` depois de
  atualizar `document.title` — cobre home, evento, coleções, categorias,
  locais e 404, inclusive rotas lazy.
- **Páginas estáticas de evento**: herdam o snippet automaticamente, pois o
  `generate-static-pages.mjs` usa o `dist/index.html` como base.
- **AdSense**: compartilha o mesmo `dataLayer`/Consent Mode
  (`src/lib/consentMode.ts`); o script do AdSense continua condicionado ao
  consentimento de publicidade.

## O que já está no código

| Arquivo | Papel |
|---|---|
| `vite.config.ts` | Plugin `gtm-consent-snippet`: injeta consent default + restore + `gtm.js` quando `VITE_GTM_ID` é válido |
| `src/lib/consentMode.ts` | Consent Mode v2 compartilhado (GTM/GA4 + AdSense) |
| `src/lib/analytics.ts` | `trackPageView()` / `trackEvent()` — no-op sem `VITE_GTM_ID` |
| `src/hooks/usePageMeta.ts` | Dispara `page_view` com título/canonical corretos por rota |
| `src/context/ConsentProvider.tsx` | `CONSENT_VERSION = 2` (re-solicita consentimento pela introdução do GA4) |
| `src/components/CookieConsent.tsx` | Banner e categoria "Análise" atualizados |
| `public/privacy-policy.html` | Seção 5 — Medição de audiência (Google Analytics) |
| `e2e/analytics.spec.ts` | Testes do snippet, consent e page_view (gtm.js mockado) |

> ⚠️ Ao mudar `CONSENT_VERSION` no provider, atualize também o
> `stored.version` no `consentBootstrap()` do `vite.config.ts`.

## 1. Variáveis a definir pós-código

### GitHub (produção)

Em **Settings → Secrets and variables → Actions → Variables** do repositório:

| Variable | Valor | Observação |
|---|---|---|
| `VITE_GTM_ID` | `GTM-NZLP2SG9` | ID público — usar *Variables*, não *Secrets* |

O `deploy.yml` já repassa a variável para o build
(`VITE_GTM_ID: ${{ vars.VITE_GTM_ID }}`). **Sem essa variable, o deploy não
injeta snippet algum** e o site fica sem medição (comportamento seguro).

### Local (`.env.local`, ignorado pelo git)

```bash
VITE_GTM_ID=GTM-NZLP2SG9
```

- Para desenvolver **sem enviar dados** à propriedade de produção, esvazie o
  valor (ou use um container/propriedade de teste).
- O `playwright.config.ts` define `VITE_GTM_ID=GTM-E2E00000` como fallback
  para os testes quando o servidor é iniciado por ele (o spec mocka o gtm.js).

## 2. Painel do GTM (container `GTM-NZLP2SG9`)

### 2.1 Variáveis de camada de dados

Em **Variables → User-Defined Variables → New → Data Layer Variable**:

| Nome da variável | Data Layer Variable Name |
|---|---|
| `DLV - page_location` | `page_location` |
| `DLV - page_path` | `page_path` |
| `DLV - page_title` | `page_title` |

### 2.2 Tag "Google tag" (configuração do GA4)

Em **Tags → New → Tag Configuration → Google tag**:

| Campo | Valor |
|---|---|
| Tag ID | `G-0ZVS3H7CGE` |
| Configuration Settings → Add Parameter | `send_page_view` = `false` |
| Triggering | **Initialization – All Pages** |
| Advanced Settings → Consent Settings | "Require additional consent for tag to fire" → `analytics_storage` (o built-in check do Google tag já respeita o Consent Mode) |

> `send_page_view: false` é obrigatório: o page_view da SPA é enviado pela tag
> de evento abaixo. Sem isso, a carga inicial contaria duas vezes.

### 2.3 Tag "GA4 Event" (page_view da SPA)

Em **Tags → New → Tag Configuration → Google Analytics: GA4 Event**:

| Campo | Valor |
|---|---|
| Measurement ID | `G-0ZVS3H7CGE` |
| Event Name | `page_view` |
| Event Parameters → Add Parameter | `page_location` = `{{DLV - page_location}}` |
| | `page_path` = `{{DLV - page_path}}` |
| | `page_title` = `{{DLV - page_title}}` |
| Triggering | **Custom Event** (criar em Triggers → New → Custom Event) com Event name = `page_view` |

### 2.4 Publicar

**Submit → Publish** com um nome de versão (ex.: "GA4 + Consent Mode v2").
Sem publicar, nada vai ao ar — o container de produção continua vazio.

## 3. Painel do GA4 (propriedade `G-0ZVS3H7CGE`)

| Onde | Ação | Motivo |
|---|---|---|
| Admin → Data Streams → Index → Enhanced measurement | **Desativar "Page changes based on browser history events"** | O page_view já é explícito no código; deixar ligado duplica cada navegação SPA |
| Admin → Data Settings → Data Retention | **14 meses** | Análise de sazonalidade da agenda (a política de privacidade declara 14 meses) |
| Admin → Data Settings → Data Collection | **Desativar Google Signals** (se não for usar remarketing) | Minimização de dados (LGPD) |
| Admin → Data Streams → Index → Configure tag settings → Define internal traffic | Adicionar o IP de desenvolvimento | Filtrar tráfego interno dos relatórios |

## 4. Validação

### 4.1 Automática (local)

```bash
npm run lint
npm test
npx playwright test e2e/analytics.spec.ts
npm run build   # conferir snippet em dist/index.html e dist/evento/*/index.html
```

### 4.2 Manual (produção ou preview)

1. **Tag Assistant** (tagassistant.google.com) → conectar `https://agenda.maceio.br`:
   - Container `GTM-NZLP2SG9` carregado;
   - Tag "Google tag" disparada com consent state `analytics_storage: denied`
     antes do aceite;
   - Após "Aceitar todos": consent `granted` e tag GA4 Event `page_view`
     disparada a cada navegação.
2. **GA4 → Admin → DebugView**: com o modo preview do GTM ativo, navegar
   home → evento → coleção e conferir `page_view` com `page_title` correto.
3. **Cookies**: com análise aceita, devem existir `_ga` e `_ga_0ZVS3H7CGE`;
   com análise recusada, **nenhum cookie `_ga`** (pings sem cookies).
4. **Relatórios em tempo real** (GA4 → Reports → Realtime): após publicar o
   container e deployar, os acessos reais aparecem em ~30 s (sem debug).

## 5. Solução de problemas

| Sintoma | Causa provável |
|---|---|
| Nenhum dado no GA4 | Container não publicado; `VITE_GTM_ID` ausente no deploy (conferir o HTML servido); bloqueador de anúncios no navegador |
| `page_view` duplicado por navegação | Enhanced measurement de history events ainda ativo no stream, ou `send_page_view` não está `false` na Google tag |
| `page_title` errado (título da home no detalhe) | Tag GA4 Event lendo o título do navegador em vez dos DLVs; conferir o mapeamento de parâmetros |
| Cookies `_ga` aparecem sem aceite | Consent default não está antes do `gtm.js` no HTML (conferir a ordem injetada pelo plugin) |
| Banner reapareceu para todos | Esperado: `CONSENT_VERSION` 1→2 re-solicita a decisão pela introdução do GA4 |
| Dados de dev poluindo produção | `.env.local` com o ID de produção; esvazie ou use filtro de tráfego interno |

## 6. Fase 2 (eventos customizados — futuro)

O helper `trackEvent(event, params)` em `src/lib/analytics.ts` já empurra
eventos para o dataLayer. Para ativá-los, criar no GTM uma tag GA4 Event +
trigger Custom Event para cada nome. Sugestões:

- `view_event` — slug, categoria e local no detalhe do evento;
- `select_content` — clique em link de ingresso/mais informações;
- `share` — compartilhamento (WhatsApp etc.);
- `generate_lead` — envio do formulário de feedback.

Lembre-se de atualizar a política de privacidade se novos dados pessoais
forem coletados nesses eventos.