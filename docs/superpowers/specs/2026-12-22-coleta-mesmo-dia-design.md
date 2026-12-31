# Coleta rápida para eventos do mesmo dia

Data: 22/12/2026. Status: revisão de custo aprovada pelo Marcelo em 22/12/2026. A versão anterior, aprovada em 22/12, foi implementada na branch e ajustada pelo plano `2026-12-22-coleta-custo-fixo.md`.

**Atualização de 23/12/2026:** a lista passou a 107 perfis ativos, e o Marcelo aprovou subir o gasto diário de US$ 0,50 para US$ 0,52 (US$ 16,20 em um ciclo de 31 dias). Cabem 15 prioritários. Os valores abaixo são os da decisão original; os vigentes estão em `docs/COLETA_RODADAS.md`.

## Intenção

Eventos divulgados no próprio dia chegam tarde demais na agenda. Queremos encurtar o tempo entre o post e o site sem aumentar o gasto com a Apify.

## Objetivos

- Pelo menos 80% dos posts de mesmo dia coletados em até 3h (meta do Marcelo em 22/12), a partir do ciclo que começa em 12/01.
- Demais perfis lidos duas vezes por dia, e prioritários lidos ao longo do dia, entre 9h e 22h (pedido do Marcelo).
- Custo fixo: US$ 0,50 por dia, ou US$ 15 em 30 dias e US$ 15,50 em um ciclo de 31, abaixo do ritmo atual. Economia não vira leitura extra, e só o Marcelo aumenta esse valor.
- Nenhum período sem cobertura quando uma rodada atrasa ou falha.
- Não pagar de novo por posts fixados antigos.

**Fora do escopo:** API oficial da Meta, banco de dados, stories, mudanças na extração de eventos e na inclusão de perfis.

**Seria um fracasso:** a coleta pausar antes do fim do ciclo, ou perder slides, local ou posts em colaboração para economizar.

## Por que o desenho foi revisto

A versão anterior tinha três erros:

1. **Custo:** detalhar todo post novo somou cerca de US$ 1 por mês sem consulta ao Marcelo.
2. **Cota:** ela dividia tudo o que restava até US$ 17,10. Qualquer sobra virava mais leitura, então o gasto tendia ao teto.
3. **Horário:** 60 perfis eram lidos só às 9h. O que eles publicavam depois aparecia no dia seguinte.

## O que medimos

| Fato | Medida |
| --- | --- |
| Plano da Apify | Starter: US$ 19 por mês, com US$ 19 de uso incluídos |
| Uso de 12/12 a 22/12, sem os testes | US$ 7,95, ou US$ 0,76 por dia |
| Dia com as quatro coletas atuais | cerca de US$ 1,10, ou US$ 33 por mês se não houvesse pausa |
| Composição do gasto atual, em 602 itens | 46% fixados antigos, 44% linhas de erro, 10% posts novos |
| Posts novos | cerca de 37 por dia |
| Posts com evento divulgados no próprio dia | 102 de 292 (35%) |
| Período descoberto entre 17/12 e 22/12 | cerca de 17%, por atraso do GitHub e janela fixa de 6h15 |

### Simulação com posts reais

68 posts de mesmo dia, em 11 dias entre 5 e 20/12. A prioridade de cada dia usou só o histórico anterior. Custos calculados com o volume de 17 a 20/12 mais 20% pelos posts que a coleta atual perde.

| Cenário | US$ por mês | Coletados no próprio dia | Em até 3h | Atraso mediano |
| --- | --- | --- | --- | --- |
| Coleta atual (medido) | ritmo de 23 a 33, com pausa em 17,10 | 79% | 44% | 3,9h |
| Versão anterior: 40 prioritários em 6 rodadas, demais às 9h | 15,5 | 66% | 63% | 1,6h |
| 20 prioritários em 6 rodadas, demais só às 15h | 12,7 | 81% | 74% | 1,5h |
| Demais às 9h e 15h, sem prioritários | 12,7 | 68% | 43% | 4,1h |
| Demais às 9h e 15h, 8 prioritários de 2 em 2h, das 9h às 21h | 14,5 | 79% | 63% | 1,8h |
| Demais às 9h e 15h, 20 prioritários de 2 em 2h | 17,1 | 84% | 76% | 1,5h |
| **Demais às 12h e 15h, 17 prioritários de 3 em 3h, das 9h às 21h** | **14,9** | **84%** | **81%** | **2,2h** |
| Demais às 11h e 15h, 16 prioritários de 2 em 2h | 16,2 | 84% | 81% | 1,4h |
| Demais às 12h, 15h e 18h, 20 prioritários de 3 em 3h | 18,9 | 88% | 85% | 2,1h |

Por que os horários mudam: 53 dos 99 posts de mesmo dia com hora conhecida saíram entre 10h e 15h. Ler os demais às 12h e às 15h deixa todo post entre 9h e 15h a até 3h de uma leitura; às 9h e às 15h, não. Para a meta de 3h, rodadas de 3 em 3 horas bastam, e a economia paga mais prioritários.

Mesmo lendo todos os perfis em todas as rodadas, o máximo seria 94%, porque alguns posts saem de madrugada. Com duas leituras dos demais, nenhum intervalo passou de 5 posts por perfil, o limite da busca. Com uma, houve um intervalo com 7.

Limites: a amostra é pequena e só contém posts que a coleta atual conseguiu registrar, o que favorece a linha "atual". Os horários foram escolhidos nos mesmos dados em que foram avaliados. Nos quatro dias de coleta mais completa (28 posts), o cenário escolhido fez 75% em até 3h, abaixo da meta. A margem de erro é grande: entre 74% e 88% com 90% de confiança. A meta precisa ser conferida em uso. A simulação supõe rodadas pontuais e não conta o processamento.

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

Cinco por dia, no fuso `America/Maceio`: 9h, 12h, 15h, 18h e 21h. A primeira recupera a noite e a madrugada.

- **Prioritários (cerca de 17 com 100 perfis):** todas as rodadas.
- **Demais perfis ativos:** às 12h e às 15h. Se uma dessas leituras falhar, o perfil entra na rodada seguinte.
- **Restritos:** uma vez por semana, a partir das 12h.

A prioridade é recalculada na primeira rodada do dia pelos últimos 21 dias do cache e vale até a manhã seguinte. É prioritário quem anunciou ao menos um evento de mesmo dia no período, foi marcado manualmente ou foi adicionado há menos de 14 dias. Entre os que anunciaram, a ordem é: mais posts de mesmo dia; no empate, mais posts com evento; depois, mais posts; por fim, ordem alfabética. Um campo opcional `priority` em `instagram-profiles.json` força um perfil para dentro ou para fora. Escolhas manuais entram primeiro, depois os perfis novos em até 20% das vagas, depois a ordem acima. Novos além dos 20% só ocupam vagas que sobrarem.

Não há teto fixo de prioritários, porque a lista de perfis vai crescer: a cota corta a fila, e só uma mudança explícita do orçamento libera mais vagas.

O resumo da primeira rodada mostra quem entrou, quem saiu e o motivo, e avisa quando um perfil qualificado fica de fora por falta de cota.

### 2. Duas etapas por rodada

1. **Detectar:** `instagram-post-scraper` no modo básico, sem fixados, para os perfis da rodada.
2. **Filtrar:** descartar ids que já estão em `instagram-cache.json`, antes de qualquer outra cobrança.
3. **Detalhar:** buscar pela URL do post, no modo detalhado, todos os posts novos. A versão aprovada detalhava só carrosséis e colaborações; o teste de 22/12 mostrou que, sem o local marcado, 57 de 124 eventos de imagem ou vídeo sairiam com outro local. O custo disso, cerca de US$ 1 por mês, está dentro do orçamento fixo e é pago com menos prioritários.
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

### 5. Orçamento fixo

`cota = o menor entre US$ 0,50 e (orçamento do ciclo − uso no ciclo) / dias restantes`

O orçamento do ciclo é US$ 15,50, na variável `APIFY_CYCLE_BUDGET_USD`, e nunca passa do ponto de pausa (90% do limite). As leituras das 12h e das 15h, que incluem todos os perfis (US$ 0,003 por perfil), são a base e não são cortadas pela cota. Depois vem a reserva para posts novos (US$ 0,0012 por perfil). O restante define os prioritários, a US$ 0,0045 cada, pelas outras três rodadas.

- Dias caros reduzem os prioritários dos dias seguintes. Dias baratos não aumentam o gasto diário.
- Sem conseguir consultar o uso, vale a cota de US$ 0,50.
- A pausa em 90% continua como última proteção.

**Ciclo atual (até 11/01):** US$ 8,07 já foram usados na última consulta. Até lá, o orçamento fica em US$ 17,10, o ponto de pausa que já existe. Isso cobre as duas leituras diárias, com poucos ou nenhum prioritário, se a mudança entrar até 23/12. **A meta de 80% não será atingida neste ciclo.** Cada dia a mais no ritmo atual aumenta o risco de pausa antes de 11/01.

## Custo estimado

| Item | Por dia |
| --- | --- |
| 17 prioritários × 5 + 83 demais × 2 = 251 leituras a US$ 0,0015 | US$ 0,38 |
| Cerca de 44 posts novos: detalhes a US$ 0,0023 e linhas extras | US$ 0,12 |
| **Total** | **US$ 0,50, ou US$ 15 em 30 dias** |

O que pressiona o custo:

| Pressão | Efeito |
| --- | --- |
| Mais posts novos | reduz os prioritários dos dias seguintes |
| 105 perfis | 13 prioritários, abaixo do necessário para a meta |
| 110 perfis | 8 prioritários |
| 120 perfis ou mais | nenhum prioritário, e as duas leituras já não cabem na cota |

Cada perfil novo custa cerca de US$ 0,13 por mês sem reduzir prioritários. Se a lista crescer, manter os 80% exige aumentar o orçamento nesse valor por perfil, decisão que é do Marcelo. O resumo da rodada avisa quando a base passa da cota.

A cota corrige o dia seguinte, não o dia em curso, então um pico no fim do ciclo pode passar um pouco do orçamento. Coletas manuais, `dry_run` e backfills também consomem uso.

## Como saber que funcionou

- Testes na suíte `fetch` para prioridade, cota, janela, repetição de rodada, colaboração e falha parcial. `npm run validate` verde.
- Uma rodada em `--dry-run`, que ainda consome Apify, antes de ativar os horários.
- Cada rodada resume consultas, posts novos, já vistos, detalhados, custo e atraso entre post e coleta.
- Após 7 dias, já no ciclo de 12/01: pelo menos 80% dos posts de mesmo dia coletados em até 3h, gasto médio de até US$ 0,50 por dia e nenhum intervalo descoberto.

Para voltar atrás, basta reverter a PR; o formato de eventos e cache não muda.

## Decisões minhas, abertas a correção

Rodadas de 3 em 3 horas, demais perfis às 12h e às 15h, orçamento de US$ 15,50, limite de 20% para perfis novos, folga de 15 minutos, reserva após 20 minutos e sincronização a cada 3 horas.

## Fica para quem implementar

Nomes de módulos, divisão em lotes, formato interno do estado e atualização de `docs/APIFY_SETUP.md`, `.env.example` e `scripts/AGENTS.md`.
