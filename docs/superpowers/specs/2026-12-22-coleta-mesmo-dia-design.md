# Coleta rápida para eventos do mesmo dia

Data: 22/12/2026. Status: aprovado pelo Marcelo em 22/12/2026.

## Intenção

Eventos divulgados no próprio dia chegam tarde demais na agenda. Queremos encurtar o tempo entre o post e o site sem aumentar o gasto com a Apify.

## Objetivos

- Post de perfil prioritário, publicado durante o dia, no site em cerca de 1h10 em média e 2h20 no pior caso normal.
- Gasto dentro do limite atual de US$ 19 por ciclo, sem chegar à pausa automática em 90% (US$ 17,10).
- Nenhum período sem cobertura quando uma rodada atrasa ou falha.
- Não pagar de novo por posts fixados antigos.

**Fora do escopo:** API oficial da Meta, banco de dados, stories, mudanças na extração de eventos e na inclusão de perfis.

**Seria um fracasso:** a coleta pausar antes do fim do ciclo, ou perder slides, local ou posts em colaboração para economizar.

## O que medimos

| Fato | Medida |
| --- | --- |
| Posts com evento divulgados no próprio dia | 102 de 292 (35%) |
| Composição do gasto atual, em 602 itens | 46% fixados antigos, 44% linhas de erro, 10% posts novos |
| Custo de uma coleta atual | cerca de US$ 0,275 para 100 perfis |
| Período descoberto entre 17/12 e 22/12 | cerca de 17%, por atraso do GitHub e janela fixa de 6h15 |
| 40 perfis mais ativos até 12/12 | concentram 35 dos 38 posts de mesmo dia registrados depois |

A última medida só enxerga posts que a coleta atual conseguiu registrar.

### Teste do `apify/instagram-post-scraper` (22/12, US$ 0,089)

| Pergunta | Resultado |
| --- | --- |
| Pula fixados? | Sim, com `skipPinnedPosts: true` |
| Cobra perfil sem novidade? | Sim: US$ 0,0015 no modo básico e US$ 0,0023 no detalhado |
| Perfil sem nenhuma linha no retorno? | 4 de 25, sem cobrança; inclui os 2 restritos testados |
| O que falta no modo básico? | Slides do carrossel, local e `inputUrl` |
| Posts em colaboração? | Vêm com o usuário do outro autor, sem indicar o perfil consultado |

## Abordagens

| Abordagem | Prós e contras |
| --- | --- |
| A. Manter o actor e reduzir perfis | Menos código; continua pagando pelos fixados |
| **B. Trocar de actor e priorizar perfis (escolhida pelo Marcelo)** | Mais rodadas pelo mesmo dinheiro; exige duas etapas para ter os dados completos |
| C. API oficial do Instagram | Quase sem custo; só contas profissionais, outro login e acesso a confirmar |

## Desenho

### 1. Rodadas

Seis por dia, no fuso `America/Maceio`: 9h, 11h, 13h, 15h, 17h e 19h. A primeira recupera a noite e a madrugada. O Marcelo confirmou esse horário: estender até as 22h custaria cerca de US$ 3,60 a mais por mês, e só cerca de 10% dos posts de mesmo dia saem depois das 19h.

- **Prioritários (quantos a cota do dia permitir):** todas as rodadas.
- **Demais:** só na rodada das 9h.
- **Restritos:** uma vez por semana.

A prioridade é recalculada na primeira rodada do dia pelos últimos 21 dias do cache e vale até a manhã seguinte. É prioritário quem anunciou ao menos um evento de mesmo dia no período, foi marcado manualmente ou foi adicionado há menos de 14 dias. Entre os que anunciaram, a ordem é: mais posts de mesmo dia; no empate, mais posts com evento; depois, mais posts; por fim, ordem alfabética. Um campo opcional `priority` em `instagram-profiles.json` força um perfil para dentro ou para fora. Escolhas manuais entram primeiro, depois os perfis novos em até 20% das vagas, depois a ordem acima. Novos além dos 20% só ocupam vagas que sobrarem.

Não há teto fixo de prioritários, porque a lista de perfis vai crescer: a cota corta a fila, e aumentar o limite na Apify libera mais vagas sem mudar o código.

O resumo da primeira rodada mostra quem entrou, quem saiu e o motivo, e avisa quando um perfil qualificado fica de fora por falta de cota.

### 2. Duas etapas por rodada

1. **Detectar:** `instagram-post-scraper` no modo básico, sem fixados, para os perfis da rodada.
2. **Filtrar:** descartar ids que já estão em `instagram-cache.json`, antes de qualquer outra cobrança.
3. **Detalhar:** buscar pela URL do post, no modo detalhado, todos os posts novos. A versão aprovada detalhava só carrosséis e colaborações; o teste de 22/12 mostrou que, sem o local marcado, 57 de 124 eventos de imagem ou vídeo sairiam com outro local.
4. **Processar:** o parser, o Gemini, o dedupe e o merge atuais.

Post em colaboração é associado ao perfil monitorado pelo local marcado ou, se não houver local, pelas menções. Sem correspondência única, segue com os dados do próprio autor, sem herdar local de ninguém. Falha ao detalhar deixa o post fora do cache, para nova tentativa.

Posts curados e backfill de perfis novos continuam no actor atual.

### 3. Janela sem buracos

`scripts/ingest/collection-state.json` guarda o início da última coleta bem-sucedida de cada perfil e as rodadas concluídas. A busca usa uma data ISO: o ponto mais antigo do grupo menos 15 minutos. Perfis muito atrasados vão em um grupo separado, para não alargar a janela dos outros.

O estado só avança depois do merge. Lote com falha mantém o ponto anterior. Posts que falham ficam em uma lista própria e são tentados pelo link por até 48 horas. O limite por perfil sobe de 3 para 5 quando a janela passa de 6 horas.

### 4. Disparo pontual

- Um gatilho do Apps Script, na planilha que já existe, chama o `workflow_dispatch` da coleta.
- O cron do GitHub roda de hora em hora como reserva e só coleta se a rodada devida não foi concluída 20 minutos após o horário.
- Repetir uma rodada concluída termina antes de chamar a Apify. Rodadas perdidas não se acumulam.
- `fetch-instagram.yml` e `sync-profiles.yml` dividem uma fila, e o GitHub pode cancelar quem espera. A sincronização de perfis passa a rodar a cada 3 horas, e a reserva cobre um eventual cancelamento.

O gatilho usa um token do GitHub restrito a este repositório, com permissão apenas de Actions. Ele fica nas propriedades do script, nunca na planilha nem no código. O Marcelo cria o token e instala o gatilho, com passo a passo na documentação.

### 5. Cota diária

Na primeira rodada: `cota = (US$ 17,10 − uso no ciclo) / dias restantes`. Dela saem uma leitura diária de cada perfil ativo (US$ 0,0015) e uma reserva para detalhes proporcional ao total de perfis (US$ 0,001 por perfil). O restante define quantos prioritários cabem. Se forem menos de 15, as rodadas caem para 9h, 13h e 17h. Os avisos de 80% e 90% continuam valendo.

## Custo estimado

| Item | Por dia |
| --- | --- |
| 40 perfis × 6 + 60 perfis × 1 = 300 consultas a US$ 0,0015 | US$ 0,45 |
| Detalhar cerca de 37 posts novos a US$ 0,0023 | US$ 0,09 |
| **Total** | **US$ 0,54, ou US$ 16 por mês** |

O que pode aumentar o gasto:

- cada perfil novo custa cerca de US$ 0,08 por mês nos demais e US$ 0,30 nos prioritários, com detalhes;
- cada rodada extra com 40 perfis custa cerca de US$ 1,80 por mês;
- o mesmo post em dois perfis monitorados é cobrado duas vezes;
- backfills manuais e mudança de preço do actor.

Com o crescimento da lista, usando a reserva para detalhes acima:

| Perfis | Prioritários que cabem em US$ 19 | Limite mensal para 40% prioritários |
| --- | --- | --- |
| 100 | 42 | US$ 19 |
| 150 | 25 | US$ 28 |
| 200 | 9, ou 23 com três rodadas | US$ 37 |
| 300 | não cabe | US$ 55 |

Perto de 150 perfis, vale avaliar a API oficial do Instagram em um projeto separado.

Neste ciclo, com US$ 8,03 já usados, sobram cerca de US$ 0,45 por dia até 11/01. A cota deve começar com cerca de 26 prioritários. Enquanto a mudança não entra, a coleta atual gasta perto de US$ 0,97 por dia.

## Como saber que funcionou

- Testes na suíte `fetch` para prioridade, cota, janela, repetição de rodada, colaboração e falha parcial. `npm run validate` verde.
- Uma rodada em `--dry-run`, que ainda consome Apify, antes de ativar os horários.
- Cada rodada resume consultas, posts novos, já vistos, detalhados, custo e atraso entre post e coleta.
- Após 7 dias: atraso mediano de até 1h30 nos prioritários durante o dia, gasto médio dentro da cota e nenhum intervalo descoberto.

Para voltar atrás, basta reverter a PR; o formato de eventos e cache não muda.

## Decisões minhas, abertas a correção

Limite de 20% para perfis novos, mínimo de 15 prioritários antes de cortar rodadas, folga de 15 minutos, reserva após 20 minutos, sincronização a cada 3 horas e ordem de corte das rodadas.

## Fica para quem implementar

Nomes de módulos, divisão em lotes, formato interno do estado e atualização de `docs/APIFY_SETUP.md`, `.env.example` e `scripts/AGENTS.md`.
