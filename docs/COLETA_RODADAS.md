# Rodadas da coleta do Instagram

Como a coleta decide quando rodar, quais perfis ler e quanto gastar. O desenho e os motivos estão em `docs/superpowers/specs/2026-12-22-coleta-mesmo-dia-design.md`; credenciais e preços, em `docs/APIFY_SETUP.md`.

## Rodadas

Seis por dia, em `America/Maceio`: 9h, 11h, 13h, 15h, 17h e 19h.

- **Prioritários** são lidos em todas as rodadas.
- **Demais perfis** são lidos uma vez por dia. Se a rodada das 9h falhar, entram na seguinte.
- **Restritos** (`"restricted": true`) são lidos uma vez por semana.

Quem dispara no horário é o gatilho da planilha. O cron do GitHub roda de hora em hora, das 9h25 às 20h25, e só coleta se a rodada devida não foi concluída. Uma rodada já feita termina sem chamar a Apify.

## Quem é prioritário

A lista é refeita na primeira rodada do dia. As vagas são preenchidas nesta ordem:

1. perfis com `"priority": true` em `scripts/ingest/instagram-profiles.json`;
2. perfis adicionados há menos de 14 dias, em até 20% das vagas;
3. perfis que anunciaram evento no próprio dia nos últimos 21 dias, dos mais frequentes aos menos;
4. os demais perfis novos, se sobrar vaga.

`"priority": false` deixa o perfil sempre fora. Sem o campo, a escolha é automática.

## Cota

```text
cota do dia = (90% do limite mensal − uso no ciclo) / dias restantes
vagas       = (cota − US$ 0,0025 × perfis ativos) / (US$ 0,0015 × (rodadas − 1))
```

Os US$ 0,0025 cobrem uma leitura diária e a reserva para detalhar posts novos. Se couberem menos de 15 prioritários, o dia passa a ter três rodadas: 9h, 13h e 17h. Aumentar o limite mensal na Apify libera mais vagas sem mudar o código. Se o uso não puder ser consultado, 40% dos perfis ativos são prioritários.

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

**"Qualificados fora por falta de cota"** significa que há mais perfis anunciando no mesmo dia do que o orçamento comporta. Se for frequente, aumente o limite mensal ou reveja a lista.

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
