# Publicação automática no Instagram

Este guia descreve como os carrosséis gerados por `carousel:today` (Rola hoje) e
`carousel:weekend` (Fim de semana) são validados, hospedados e
publicados, sem aprovação manual, pela API oficial (Instagram Login), além de como rodar cada passo
manualmente. A configuração da conta Meta, do token e dos secrets está em
[INSTAGRAM_META_SETUP.md](INSTAGRAM_META_SETUP.md).

## Visão geral

| | Rola hoje | Fim de semana |
|---|---|---|
| `manifest.kind` | `today` | `weekend` |
| Gerador | `npm run carousel:today` | `npm run carousel:weekend` |
| Saída local | `out/instagram/hoje/<data>` | `out/instagram/<sexta>` |
| Workflow | `publish-today.yml` | `publish-weekend.yml` |
| Janela (Maceió) | todo dia, das 07:00 às 20:00 | sexta, a partir das 09:00 |
| Crons (UTC) | `17 1-18 * * *` | `47 1-18 * * 5` |
| Hospedagem temporária | `public/social/today/<data>/` | `public/social/weekend/<sexta>/` |
| Chave de idempotência | `today:<referenceDate>` | `weekend:<referenceDate>` |

`America/Maceio` é UTC-3 o ano todo (sem horário de verão). Na sexta-feira rodam
os dois, com chaves diferentes.

### Por que vários crons

O GitHub atrasa e descarta crons: entre 16 e 27/12/2026, o de 08:00 começou
entre 12:43 e 17:11. Por isso há uma tentativa por hora. O job `gate`
(`scripts/publish/check-publish-window.mjs`) decide o que fazer com cada uma.

Na prática o GitHub inicia só 2 ou 3 por dia (em 29/12: 05:21, 14:16 e 19:44).
Por isso a que começa de madrugada **espera** a janela abrir (`reason=wait`, até
5h30) e publica logo depois. Se nenhuma começar de madrugada, publica a primeira
que começar dentro da janela. As demais são puladas:

| `reason` | Quando |
|---|---|
| `too-early` | faltam mais de 5h30 para a janela abrir (`today` antes de 01:30, `weekend` antes de 03:30) |
| `too-late` | `today` a partir das 20:00 |
| `outside-window` | `weekend` fora de sexta |
| `already-published` | a chave do dia já está em `src/data/instagram-posts.json` |
| `already-attempted` | outro run já executou o passo `Publish to Instagram` hoje, com qualquer resultado |

Uma falha antes desse passo (geração, deploy do Pages) é tentada de novo pelo
próximo cron. Uma falha **nele** não é: o post pode ter saído mesmo com erro, e
`media_publish` nunca é repetido automaticamente. Confira o Instagram e rode o
workflow na mão. O disparo manual não passa pelas regras do `gate`.

Durante a espera, o run segura a fila do próprio tipo: um disparo manual fica
pendente até ele terminar. Para publicar antes, cancele o run que está esperando.

O horário exato continua dependendo do GitHub.

Os dois carrosséis são distintos: o diário cobre a janela de hoje (com a regra
da madrugada), sem curadoria `destaque` e sem mesclar sessões; o semanal usa os
destaques de sexta a domingo e mescla eventos multi-dia.

## Pipeline

```text
Coleta (contínua, já existente)
  fetch-instagram.yml (a cada 6h) + sync-profiles.yml (a cada 1h)
  → src/data/instagram-events.json + public/images/instagram/ + curadoria em src/data/

gate — publish-instagram.yml (só filtra os crons; manual sempre segue)

prepare — publish-instagram.yml (workflow_call, sem secrets)
  1. carousel:today|weekend --date <data> --out <dir> --allow-empty
  2. publish-instagram.mjs --dir <dir> --kind <kind> --dry-run --skip-url-check
     (se a chave já está no estado → skip)
  3. apaga slides antigos de public/social/<kind>/, copia os novos slide-*.jpg
     para public/social/<kind>/<data>/, commita/pusha e
     dispara deploy.yml via gh workflow run (push com GITHUB_TOKEN não
     dispara outros workflows)
  4. espera o deploy do Pages: URLs públicas 200 + image/jpeg (até 15 min)
  5. sobe artefato carousel-<kind>-<data>-a<run_attempt> e escreve o resumo
     (slides, tamanho da legenda, legenda completa e links)

publish — publish-instagram.yml (environment: instagram, só a branch main)
  1. publish-instagram.mjs --approve
     guardas → listRecentMedia → containers filhos (image_url + alt_text)
     → CAROUSEL (children + caption) → status FINISHED → media_publish (1x)
     → permalink → src/data/instagram-posts.json
  2. record-instagram-publish.mjs reaplica o estado sobre o main atualizado
  3. remove public/social/<kind>/<data>/, push e dispara deploy.yml (o Pages
     reconstrói sem os slides)
```

- O job `prepare` não recebe token nem secrets do Instagram.
- O job `publish` só existe quando `dry_run=false` e o `prepare` não pulou.
- O `GITHUB_TOKEN` não dispara workflows a partir de push; por isso o
  `publish-instagram.yml` aciona o `deploy.yml` explicitamente
  (`gh workflow run deploy.yml --ref main`, permissão `actions: write`) depois
  de hospedar os slides e depois de removê-los. Sem isso, os commits de
  `public/social/` não chegariam ao Pages.
- `media_publish` nunca é repetido automaticamente. Se a resposta falhar, o
  publisher relista as mídias recentes: se a legenda já estiver publicada,
  grava o estado com `"recovered": true` e não publica de novo; senão falha para
  permitir nova tentativa.
- Se o publish falhar antes de `media_publish`, as imagens ficam hospedadas e o
  estado não muda; dispare um novo run manualmente (containers antigos expiram em
  24 h).
- Os containers criados em `--stage`/`--approve` expiram em 24 h se não forem
  publicados.

## Frescor e interrupção

O Environment `instagram` não tem revisor: o post sai assim que as validações
passam. Ele só aceita a branch `main`. O resumo do run mostra a legenda
publicada. Para parar tudo, use `IG_PUBLISH_ENABLED=false`.

Se o run chegar tarde demais, o publisher ignora o post (exit 3), remove as
imagens hospedadas e não publica:

- `today`: só publica se `referenceDate` for o dia corrente em Maceió;
- `weekend`: só publica se `window.end` (domingo) ainda não passou.

## Comandos

### Local (CLI)

Usa `.env.local`/`.env` (`IG_ACCESS_TOKEN`, `IG_USER_ID`, `IG_API_VERSION`).
`IG_PUBLISH_ENABLED` diferente de `true` bloqueia `--stage` e `--approve`.

```bash
# 1. Validação local, sem rede: arquivos, limites, estado e frescor
npm run ig:publish -- --dir out/instagram/hoje/2026-12-15 --dry-run --skip-url-check

# 2. Validação + URLs públicas (quando os slides já estão hospedados)
npm run ig:publish -- --dir out/instagram/hoje/2026-12-15 --dry-run

# 3. Cria os containers e para em FINISHED; NÃO publica (expiram em 24 h)
npm run ig:publish -- --dir out/instagram/hoje/2026-12-15 --stage

# 4. Publica de verdade, grava o estado e obtém o permalink
npm run ig:publish -- --dir out/instagram/hoje/2026-12-15 --approve
```

Opções: `--dir DIR` (obrigatório), `--kind today|weekend` (confere o
`manifest.kind`), `--base-url URL` (padrão `${SITE_URL}/social/<kind>/<data>/`),
`--state-file ARQ` (padrão `src/data/instagram-posts.json`), `--report ARQ`,
`--skip-url-check`, `--help`.

Códigos de saída: `0` ok; `3` ignorado (já publicado, janela vencida, mídia
duplicada ou publicação desativada); `1` erro.

> O CLI local não commita o estado nem remove as imagens hospedadas. Depois de
> um `--approve` manual, commite `src/data/instagram-posts.json` e remova
> `public/social/<kind>/<data>/` (é o que o job `publish` faz no workflow).

Preparar o estado do zero (não deve haver chaves de posts que não existem):

```bash
cat src/data/instagram-posts.json   # {} quando nada foi publicado
```

### Workflows no GitHub

```bash
# Teste sem publicar (só prepare): gera, valida e hospeda
gh workflow run publish-today.yml -f dry_run=true
gh workflow run publish-weekend.yml -f dry_run=true

# Publicação real e imediata, sem confirmação
gh workflow run publish-today.yml
gh workflow run publish-weekend.yml

# Reprocessar uma data específica
gh workflow run publish-today.yml -f date=2026-12-15
gh workflow run publish-weekend.yml -f date=2026-12-18

# Acompanhar
gh run list --workflow=publish-today.yml --limit=5
gh run watch <run-id>
gh run view <run-id> --log-failed
```

O resumo do run (`prepare`) traz a contagem de slides, o tamanho da
legenda, a legenda completa e as URLs públicas dos slides.

### Geração manual dos carrosséis (sem publicar)

```bash
npm run carousel:today -- --dry-run
npm run carousel:weekend -- --dry-run
npm run carousel:today -- --date 2026-12-15 --out out/instagram/hoje/2026-12-15
npm run carousel:weekend -- --date 2026-12-18 --out out/instagram/2026-12-18
```

`--allow-empty` faz o gerador sair 0 sem arquivos quando a janela não tem
eventos (usado pelo workflow para pular o dia sem falhar). Sem a flag, o
comportamento continua sendo sair 1 com a mensagem de janela vazia.

### Estado e reprocessamento

- `src/data/instagram-posts.json` guarda uma entrada por post publicado, com
  chave `${kind}:${referenceDate}`.
- Rodar de novo a mesma chave é ignorado (exit 3).
- Para republicar de propósito: remova a chave do arquivo e rode o workflow
  manualmente (o post antigo continua no Instagram).
- Se `media_publish` funcionou mas o commit do estado falhou, a checagem de
  mídias recentes com a mesma legenda (exata ou primeiros 80 caracteres em até
  48 h) detecta o post no próximo `--approve`, grava a entrada com
  `"recovered": true` e não publica de novo.

### Posts patrocinados

- `--campaign <id>` em `ig:publish` grava `campaignId` na entrada do estado.
  O id precisa existir em `src/data/sponsored-campaigns.json`.
- Stories e publis feitos à mão entram pelo campo `instagramMediaIds` da
  campanha.
- `sponsor-insights.yml` roda a cada 6 h. O workflow coleta alcance, views e
  interações dessas mídias e grava em `src/data/sponsor-insights.json`. Os
  insights de stories expiram em 24 h. O token precisa do escopo
  `instagram_business_manage_insights` (ver `docs/INSTAGRAM_META_SETUP.md`).
- Links de legenda, story e bio: gere com `npm run sponsor:links -- --campaign <id>`.
- O relatório (`npm run sponsor:report`) junta os insights às sessões no site.
  Ver `docs/ANALYTICS_SETUP.md`.

## Primeira ativação

1. Garanta que os workflows e scripts estão no `main` (workflows `schedule` e
   `workflow_call` só rodam a partir do branch padrão).
2. Teste sem publicar:
   `gh workflow run publish-today.yml -f dry_run=true` e o equivalente do weekend.
   O run deve terminar verde, com o carrossel hospedado e sem job `publish`.
3. Publique um de cada com `gh workflow run ...` e confira o `permalink` e a entrada em
   `src/data/instagram-posts.json`.
4. Ative o kill switch quando precisar parar: `IG_PUBLISH_ENABLED=false` nas
   variables do Environment `instagram`. Para retomar, `true`.
5. Os crons passam a rodar sozinhos: `today` todo dia entre 07:00 e 20:00 e
   `weekend` às sextas a partir das 09:00 (Maceió).

## Exemplo real executado (15/12/2026)

Teste de ponta a ponta com `out/instagram/hoje/2026-12-15`:

| Passo | Resultado |
|---|---|
| `--dry-run --skip-url-check` | 3 slides 1080×1350, legenda 446 car., exit 0 |
| Slides hospedados em `public/social/today/2026-12-15/` | URLs `200 image/jpeg` após ~2 min |
| `--stage` | 3 containers filhos + `CAROUSEL` em `FINISHED`; nada publicado |
| `--approve` | `mediaId 17910829719673947`, permalink <https://www.instagram.com/p/Dg-s6MgIBQt/> |
| Estado | `today:2026-12-15` commitado em `src/data/instagram-posts.json` |
| Limpeza | `public/social/today/2026-12-15/` removido; URLs passaram a `404` após o deploy |
| Idempotência | novo `--dry-run`/`--approve` → exit 3 “Já publicado” |
| Cota | 0/50 → 1/50 nas últimas 24 h |

Validação dos workflows no GitHub (15/12/2026):

- `gh workflow run publish-today.yml -f dry_run=true` → `prepare` ok e `publish`
  pulado (`today:2026-12-15` já estava no estado);
- `gh workflow run publish-weekend.yml -f dry_run=true` → `prepare` gerou,
  hospedou os 7 slides em `public/social/weekend/2026-12-18/`, disparou o
  `deploy.yml` e confirmou as URLs públicas; `publish` pulado pelo `dry_run`.
  A primeira tentativa falhou porque o push feito com `GITHUB_TOKEN` não
  dispara o `deploy.yml`; o workflow agora aciona o deploy explicitamente
  (`gh workflow run deploy.yml --ref main`, permissão `actions: write`).

## Guardrails

| Guarda | Regra |
|---|---|
| Estrutura | `manifest.kind` em `today`/`weekend`, `referenceDate` e `window` em `YYYY-MM-DD`, sem preview |
| Slides | 3 a 10, JPEG, largura ≥ 320 px, proporção 4:5–1.91:1, ≤ 8 MB, tamanho igual ao manifest |
| Legenda | `caption.txt` não vazio, ≤ 2.200 caracteres, usado sem reescrita |
| Alt | todo slide presente em `alt-text.txt`, ≤ 1.000 caracteres, igual ao `manifest.alt` |
| URLs | cada imagem pública responde `200` + `image/jpeg` antes das chamadas de escrita |
| Janela vazia | `--allow-empty` faz o gerador sair 0 e o workflow pular sem publicar |
| Frescor | `today` só no próprio dia; `weekend` até o domingo da janela |
| Duplicidade | chave no estado + mídia recente com a mesma legenda |
| Kill switch | `IG_PUBLISH_ENABLED` diferente de `true` no Environment impede `--stage`/`--approve` |
| Token | nunca vai em URL, log ou step summary; erros mostram `error_user_msg`/código |

## Limitações conhecidas

- **Histórico do Git**: as imagens são apagadas de `public/social/` depois de
  publicar, mas os blobs continuam no histórico (~1–2 MB/dia no diário e alguns
  MB por semana no semanal).
- **Sem revisão humana**: títulos e descrições saem como estão na base. Corrija
  pelo painel local (`docs/ADMIN_LOCAL.md`) antes da janela.
- **Horário variável**: perto das 07:00 quando o GitHub inicia um cron de
  madrugada; senão, só quando ele iniciar o próximo.
- **Token de 60 dias**: renovar com `npm run ig:token -- --refresh` e
  `npm run ig:token -- --refresh --github --env instagram` (o token precisa ter
  ao menos 24 h). Veja [INSTAGRAM_META_SETUP.md](INSTAGRAM_META_SETUP.md).
- **Cota**: a conta atual tem 50 publicações por 24 h (dois posts por dia estão
  bem abaixo).
- **Dependência do Pages**: as imagens precisam estar públicas em
  `https://agenda.maceio.br/social/...`; o workflow espera o deploy antes de
  publicar.
- **Run que falha depois de hospedar**: os slides ficam em
  `public/social/<kind>/<data>/` (URLs não divulgadas) até o próximo `prepare`
  do mesmo kind, que apaga as pastas antigas.

## Solução de problemas

| Sintoma | Causa provável | Correção |
|---|---|---|
| `prepare` com `skip=true` / `reason=empty` | Nenhum evento na janela | Nada a fazer; o próximo dia/sexta tenta de novo |
| `skip=true` / `reason=already-published` | Chave já está em `src/data/instagram-posts.json` | Para republicar, remova a chave conscientemente |
| `gate` com `already-attempted` | O passo de publicação já rodou hoje | Se falhou, confira o Instagram e rode o workflow manualmente |
| `publish` com exit 3 / `stale` | Run executado tarde demais | As imagens são removidas; o post não sai |
| `URL pública indisponível` | Deploy do Pages ainda não publicou ou a imagem não foi commitada | Confira o run do `Deploy to GitHub Pages` e `public/social/<kind>/<data>/` |
| `Defina IG_ACCESS_TOKEN` | Secret ausente no Environment `instagram`, ou não repassado ao workflow reutilizável | Cadastre `IG_ACCESS_TOKEN` e `IG_USER_ID` no Environment `instagram` (veja o guia da conta Meta). Se já estiverem lá e o log mostrar o valor vazio, confira se o chamador do `publish-instagram.yml` usa `secrets: inherit` |
| `Publicação desativada` | `IG_PUBLISH_ENABLED` ≠ `true` | Ajuste a variable no Environment `instagram` |
| `Estado inválido em src/data/instagram-posts.json` | JSON corrompido | Restaure o arquivo do `main` |
| `Container ... ERROR/EXPIRED` | Imagem rejeitada ou container expirado | Veja o erro da API no log; rode de novo |

## Arquivos relacionados

- `scripts/publish/publish-instagram.mjs` — CLI e orquestração da publicação;
- `scripts/lib/instagram-api.mjs` — chamadas à API (containers, status, publish);
- `scripts/lib/instagram-publish.mjs` — validação, frescor, duplicatas e estado;
- `scripts/publish/check-publish-window.mjs` e `scripts/lib/publish-schedule.mjs` —
  porteiro dos crons;
- `scripts/publish/record-instagram-publish.mjs` — aplica o relatório no estado;
- `scripts/tests/publish/test-instagram-publish.mjs` — testes com `fetch` mockado;
- `.github/workflows/publish-instagram.yml`, `publish-today.yml`,
  `publish-weekend.yml`;
- `src/data/instagram-posts.json` — estado publicado;
- `docs/WEEKEND_CAROUSEL.md`, `docs/TODAY_CAROUSEL.md` — geração dos carrosséis.
