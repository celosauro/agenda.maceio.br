# Rodadas da coleta do Instagram

Como a coleta decide quando rodar, quais perfis ler e quanto gastar. O desenho e os motivos estão em `docs/superpowers/specs/2026-12-22-coleta-mesmo-dia-design.md`; credenciais e preços, em `docs/APIFY_SETUP.md`.

## Rodadas

Cinco por dia, em `America/Maceio`: 9h, 12h, 15h, 18h e 21h.

- **Prioritários** são lidos em todas as rodadas.
- **Ativos** são lidos às 12h e às 15h. Ativo é quem postou nos últimos 14 dias, foi adicionado há menos de 14 dias ou tem `"priority": true`. Se uma dessas leituras falhar, entram na rodada seguinte.
- **Parados** são lidos uma vez a cada 2 dias, a partir das 12h, metade em cada dia. Quando voltam a postar, passam a ativos no dia seguinte à leitura.
- **Restritos** (`"restricted": true`) são lidos uma vez por semana, a partir das 12h.

Se a cota não comporta duas leituras de todos os ativos, ficam com elas os que mais anunciam no mesmo dia; os outros são lidos como parados.

A meta é coletar pelo menos 80% dos posts de mesmo dia em até 3 horas. Ela depende de haver vagas de prioritário, o que não acontece com a lista de 212 perfis.

Quem dispara no horário é o gatilho da planilha. O cron do GitHub roda de hora em hora, das 9h25 às 22h25, e só coleta se a rodada devida não foi concluída. Uma rodada já feita termina sem chamar a Apify.

## Quem é prioritário

A lista é refeita na primeira rodada do dia. As vagas são preenchidas nesta ordem:

1. perfis com `"priority": true` em `scripts/ingest/instagram-profiles.json`;
2. perfis adicionados há menos de 14 dias, em até 20% das vagas;
3. perfis que anunciaram evento no próprio dia nos últimos 21 dias, dos mais frequentes aos menos;
4. os demais perfis novos, se sobrar vaga.

`"priority": false` deixa o perfil sempre fora. Sem o campo, a escolha é automática.

## Orçamento e cota

O gasto é fixo: o que sobra em um dia não vira leitura extra.

```text
cota do dia = o menor entre US$ 0,52 e (orçamento do ciclo − uso no ciclo) / dias restantes

sobra = cota
        − US$ 0,003   × posts por dia (média dos últimos 7 dias)
        − US$ 0,0012  × perfis novos ainda sem posts coletados
        − US$ 0,00075 × perfis ativos na configuração (uma leitura a cada 2 dias)

com 2 leituras por dia = sobra / US$ 0,00225
prioritários           = o que restar / US$ 0,0045
```

- O **orçamento do ciclo** é US$ 16,20 e nunca passa de 90% do limite da Apify. Para mudar, crie a variável `APIFY_CYCLE_BUDGET_USD` em **Settings → Secrets and variables → Actions → Variables**.
- A leitura a cada 2 dias não é cortada pela cota. Só a pausa em 90% do limite interrompe a coleta.
- Sem conseguir consultar o uso, vale a cota de US$ 0,52.
- Aumentar o limite na Apify ou o orçamento do ciclo não passa dos US$ 0,52 por dia. Esse valor é `DAILY_BUDGET_USD`, em `scripts/lib/collection-plan.mjs`.

Resultado simulado em 23/12/2026 com o planejador real, em um ciclo de 31 dias:

| Lista | Com 2 leituras por dia | Prioritários | Gasto no ciclo |
| --- | --- | --- | --- |
| 110 perfis | 60 a 80 | 33 a 43 | US$ 15,44 |
| 212 perfis, os 102 novos com 0,2 post por dia cada | 60 a 95 | nenhum | US$ 15,79 |
| 212 perfis, os 102 novos com 0,4 post por dia cada | 40 a 80 | nenhum | US$ 16,27 |

O volume dos perfis novos é uma suposição. Se postarem mais, a cota do dia seguinte diminui as leituras, e não o contrário.

**Até 11/01/2027:** o ciclo atual já começou com gasto alto. A variável `APIFY_CYCLE_BUDGET_USD` deve ficar em `17.1` até essa data e ser apagada em 12/01.

## O que acontece em uma rodada

1. `scripts/ingest/plan-round.mjs` escolhe perfis, janela e limite, sem chamar a Apify.
2. A busca básica devolve os posts desde a última leitura de cada perfil, menos 15 minutos, sem os fixados.
3. Posts que já estão em `src/data/instagram-cache.json` são descartados.
4. Os novos são detalhados pela URL, para trazer slides e local.
5. O merge grava eventos, cache e, por último, `scripts/ingest/collection-state.json`.

Se um lote falha, a janela dos seus perfis não avança. Se um post falha, o link dele entra em `retries` e é tentado em cada rodada por até 48 horas.

O `collection-state.json` é gerado: não edite. Apagar o conteúdo não quebra a coleta; os perfis voltam a ser lidos com janela de 24 horas.

## Resumo da rodada

Fica na página da execução, em **Actions → Fetch Instagram Events**. Mostra perfis lidos, posts novos, custo estimado, atraso entre o post e a coleta, lotes com falha e quem entrou ou saiu da prioridade.

**"Qualificados fora por falta de cota"** significa que há mais perfis anunciando no mesmo dia do que o orçamento comporta. Se for frequente, reveja a lista ou o orçamento.

**"As leituras básicas passam da cota do dia"** significa que o gasto pode passar do previsto. Reveja o orçamento ou a lista de perfis.

## Coleta manual

Em **Actions → Fetch Instagram Events → Run workflow**:

- sem opções, faz a rodada atual, mesmo que já concluída;
- **since** relê todos os perfis desde a data ou o período informado, até 5 posts por perfil. Se o período começar depois da última leitura, o perfil não conta como lido, para não deixar um intervalo sem coleta;
- **dry_run** não grava nada, mas consome a Apify.

Prévia local do plano, sem custo:

```bash
node scripts/ingest/plan-round.mjs --origin manual
```

## Instalar o gatilho da planilha

1. No GitHub, abra **Settings → Developer settings → Fine-grained tokens → Generate new token**.
2. Em **Repository access**, escolha só `celosauro/agenda.maceio.br`.
3. Em **Permissions → Repository → Actions**, escolha **Read and write**. Não marque outras.
4. Defina a validade e anote a data para renovar.
5. Na planilha, abra **Extensões → Apps Script** e cole o conteúdo de `scripts/apps-script/disparo-coleta.gs`.
6. Em **Configurações do projeto → Propriedades do script**, crie `GITHUB_TOKEN` com o token. Não cole o token no código nem em uma célula.
7. Escolha a função `instalarGatilho`, clique em **Executar** e autorize.

Quem edita a planilha pode abrir o Apps Script e ver a propriedade. Se outras pessoas a editam, crie o script em um projeto avulso em https://script.google.com; ele não depende da planilha.

Para conferir, espere a próxima rodada e veja em **Actions** uma execução `workflow_dispatch` até 10 minutos depois do horário.

- **Renovar o token:** troque o valor de `GITHUB_TOKEN`.
- **Desligar:** apague o gatilho em **Acionadores** e revogue o token no GitHub. A reserva continua coletando, com atraso.
- **Token vencido:** o Google envia um e-mail de falha do script, e a reserva assume.

## Voltar à coleta anterior

Reverta a PR. O formato de eventos e cache é compatível com a versão anterior.
