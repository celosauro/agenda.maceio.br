# PoC: coletor builtin do Instagram (sem Apify)

> **Status: prova de conceito em paralelo.** O fluxo de produção (Apify +
> `fetch-instagram.yml` + `sync-profiles.yml`) continua **intocado**. Este
> coletor roda manualmente, na sua máquina (IP residencial), e grava apenas no
> sandbox `scripts/.poc-output/` (gitignored). Nada aqui altera
> `src/data/instagram-events.json`, `instagram-cache.json` nem
> `public/images/instagram/`.

## Objetivo

Validar a substituição da Apify por um script builtin que coleta posts do
Instagram via API web autenticada, eliminando o custo do serviço externo.
A decisão de migrar o fluxo de produção só acontece **depois** que esta PoC
atender aos critérios de aceite abaixo.

## Como funciona

```text
web_profile_info (cookie sessionid de conta dedicada)
  → mapper para o formato de item do actor da Apify
  → filtro de janela local (client-side)
  → parser heurístico → classificação → Gemini (opcional)
  → filtro de cidade (local-events) → normalização → dedupe
  → scripts/.poc-output/
```

O mapper reproduz exatamente o contrato que o pipeline atual consome
(`id`, `shortCode`, `caption`, `timestamp`, `displayUrl`, `images`,
`childPosts`, `url`, `type`, `ownerUsername`, `ownerFullName`, `inputUrl`,
`locationName`), incluindo os slides de carrossel via
`collectMediaSlides()`. Por isso parser, classificação, Gemini, filtro de
cidade (`local-events`), normalização e dedupe são reutilizados **sem
alteração**.

### Arquivos da PoC (todos novos)

| Arquivo | Papel |
|---|---|
| `scripts/lib/instagram-web-client.js` | Cliente HTTP: sessão, jitter, backoff, detecção de checkpoint |
| `scripts/lib/instagram-web-mapper.js` | Mapper node → item de post / details de perfil |
| `scripts/lib/collection-cutoff.js` | Corte de janela local (mesma sintaxe de `collection-window.js`) |
| `scripts/fetch-instagram-builtin.js` | Orquestrador da PoC (grava só no sandbox) |
| `scripts/compare-providers.mjs` | Relatório de paridade builtin vs. Apify/produção |
| `scripts/test-instagram-web.mjs` | Testes com fixtures e mock de `fetch` |

## Pré-requisitos

1. **Conta dedicada do Instagram** (descartável, **nunca** a pessoal). O
   Instagram pode aplicar checkpoint/bloqueio a contas que acessam a API web
   de forma automatizada; usar uma conta secundária isola esse risco.
2. **Cookie de sessão** (`sessionid`) dessa conta.
3. Node.js 22+ e dependências instaladas (`npm ci`).
4. (Opcional) `GEMINI_API_KEY` para validar a extração multimodal.

### Extrair o `sessionid`

1. Entre na conta dedicada pelo navegador (Chrome/Firefox) em
   `https://www.instagram.com/`.
2. Abra DevTools → **Application** (Chrome) ou **Storage** (Firefox) →
   **Cookies** → `https://www.instagram.com`.
3. Copie o valor do cookie **`sessionid`**.
4. Adicione ao `.env` local (já gitignored):

   ```dotenv
   INSTAGRAM_SESSION_ID=valor_do_sessionid_aqui
   # Opcional, para validar a extração com IA:
   GEMINI_API_KEY=...
   ```

> O cookie expira depois de semanas/meses ou quando a conta é deslogada.
> Quando isso acontecer, o script falha cedo com uma mensagem de sessão
> inválida — basta repetir os passos acima. **Não** versione o cookie.

## Comandos

Todos rodam localmente e **não** tocam na produção:

```bash
# Testes da PoC (isolados do npm test atual)
node --test scripts/test-instagram-web.mjs

# Coleta de 2–3 perfis, só heurístico (custo zero)
node scripts/fetch-instagram-builtin.js --profiles maikaimaceio,teatrodeodoro --limit 3

# Rodada completa de todos os perfis ativos, só heurístico
node scripts/fetch-instagram-builtin.js

# Com Gemini (carrosséis/programações e fallback) — consome tokens
node scripts/fetch-instagram-builtin.js --with-gemini

# Janela maior para backfill de validação
node scripts/fetch-instagram-builtin.js --since "2 days"

# Sem gravar nada (só imprime)
node scripts/fetch-instagram-builtin.js --dry-run

# Validar o mapper de detalhes de perfil (contrato do sync)
node scripts/fetch-instagram-builtin.js --details maikaimaceio,teatrodeodoro

# Paridade gratuita: sandbox vs. base de produção (somente leitura)
node scripts/compare-providers.mjs

# Paridade ao vivo: Apify + builtin nos mesmos perfis (centavos, pontual)
node scripts/compare-providers.mjs --against-apify --profiles maikaimaceio,teatrodeodoro
```

### Saída do sandbox (`scripts/.poc-output/`)

- `items.json` — itens brutos coletados (formato Apify) dentro da janela;
- `events.json` — eventos extraídos (normalizados, deduplicados);
- `cache.json` — cache local da PoC (reutilizável com `--use-cache`);
- `report.json` — resumo da rodada (janela, contagens, erros por perfil);
- `details.json` — detalhes de perfis (modo `--details`);
- `parity-report.json` — relatório de paridade;
- `images/` — slides baixados (somente os usados por eventos).

## Critérios de aceite

A PoC é considerada aprovada quando:

1. **Cobertura ≥ 95%** dos posts da janela coletados pela Apify também são
   coletados pelo builtin (mesmos `id`), medido por `compare-providers.mjs`;
2. Captions e timestamps equivalentes; carrosséis com os **mesmos slides na
   mesma ordem** (o diff de campos só está disponível no modo `--against-apify`,
   pois o cache de produção não guarda caption/timestamp);
3. A extração (heurística e, com `--with-gemini`, Gemini) produz os mesmos
   eventos — título/data/local — na amostra comparada;
4. **Sessão estável por 7–14 dias** com 1–2 rodadas/dia, sem checkpoint;
5. Rodada completa de ~85 perfis em **~10–15 min** sem 429 persistente.

## Riscos e limitações (assumidos nesta fase)

- **Endpoint interno**: `web_profile_info` não é API pública documentada; pode
  mudar sem aviso. Os testes com fixtures e o relatório de paridade contínuo
  são a rede de segurança.
- **Conta dedicada**: risco de checkpoint/bloqueio. Erro de sessão é **fatal**
  (o script para em vez de insistir e arriscar a conta). Nunca use a conta
  pessoal.
- **Cookie manual**: precisa de refresh quando expira; não há renovação
  automática nesta PoC.
- **~12 posts por perfil**: o endpoint devolve apenas os posts mais recentes.
  Suficiente para a janela de 6h15 e `maxPosts: 3`, mas backfills longos
  (`--since "7 days"`) de perfis muito ativos podem não caber. Paginação
  GraphQL fica como evolução futura.
- **IP residencial**: rodar na sua máquina evita os bloqueios de datacenter
  do GitHub Actions. A execução agendada (cron/self-hosted) e a migração do
  fluxo de produção são fases posteriores, **fora** desta PoC.

## O que NÃO faz parte desta PoC

- Alterar `instagram-pipeline.js`, `sync-instagram.js`, `apify-client.js`,
  workflows, testes atuais ou `package.json`;
- Agendamento automático (cron/self-hosted runner);
- Abstração `SCRAPER_PROVIDER` dentro do pipeline de produção;
- Desativar o schedule do `fetch-instagram.yml`;
- Atualizar `.env.example`, `AGENTS.md`, `README` e demais docs de produção.

Tudo isso fica para a fase de integração, depois da PoC aprovada. A Apify
permanece como coletor de produção e fallback durante toda a validação.
