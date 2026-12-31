# Carrossel de Instagram do fim de semana

Gera o post carrossel semanal com os destaques do próximo fim de semana em Maceió.
As imagens e a legenda são produzidas localmente e a publicação no Instagram é
manual.

O fluxo comum (argumentos, `--preview`, renderização e manifest) fica em
`scripts/lib/carousel-run.mjs`; o post diário “Rola hoje” tem guia próprio em
[TODAY_CAROUSEL.md](TODAY_CAROUSEL.md).

## De onde vêm os eventos

A seleção reutiliza o commit `8e01ad3` (`scripts/lib/highlights.mjs`):

1. `markWeekendHighlights` marca como `destaque: "sim"` todos os eventos do fim
   de semana em curso (`America/Maceio`), de sexta a domingo.
2. `selectUpcomingWeekend` mantém apenas os eventos que ainda não encerraram.
3. O gerador distribui os eventos entre slides de tela cheia e grades (ver
   [Slides](#slides)).
4. Eventos com o mesmo título e local em dias diferentes (ex.: festival de sexta
   a domingo) são mesclados em um slide com o intervalo de datas.
5. Eventos claramente de outra cidade (Garanhuns, Arapiraca, Recife…) não entram
   na agenda: a coleta e a publicação descartam pelo título/local/endereço. A
   lista fica em `NON_LOCAL_CITIES`, em `scripts/lib/local-events.mjs`, e é
   espelhada em `src/data/allEvents.ts`.
6. O limite é o do Instagram: **20 slides** — capa + até 18 slides de eventos +
   CTA.

Para tirar um evento do carrossel, use `src/data/hidden-event-ids.json`. Ele
também sai do site, mantendo a curadoria coerente. Como o filtro de cidade já
remove eventos de outras cidades antes da seleção do carrossel, use o arquivo de
ocultação apenas para curadoria de eventos de Maceió.

## Como rodar

```bash
# Padrão: próxima sexta-feira (sem --date)
npm run carousel:weekend -- --dry-run
npm run carousel:weekend

# Outra data específica
npm run carousel:weekend -- --date 2026-12-18
```

Sem `--date`, usa a **próxima sexta-feira em Maceió**: de segunda a quinta, a
sexta que vem; na sexta, o próprio dia; no sábado e no domingo, a sexta da
semana seguinte. O script é executado manualmente; as saídas em `out/` estão no
`.gitignore` e não vão para o repositório.

| Opção | Padrão | Descrição |
|---|---|---|
| `--date YYYY-MM-DD` | próxima sexta | Data de referência (meio-dia em Maceió) |
| `--max-slides N` | 20 | Limite de slides (máximo 20) |
| `--out DIR` | `out/instagram/<sexta>` | Diretório de saída |
| `--preview` | — | Gera só capa, contra capa e 3 eventos |
| `--dry-run` | — | Não grava arquivos |

## Slides

- **Capa**: mesma paleta clara da contra capa (rose, coral, âmbar e `ink`),
  título “Fim de semana em Maceió” e faixa inferior com 3 flyers em cartões
  brancos.
- **Tela cheia**: flyer **full-bleed**, sem painel de legenda sobre a mídia. Com
  até 18 eventos, um slide para cada; acima disso, só os destaques (o mais
  antigo de cada categoria).
- **Grades “E tem mais”**: os demais eventos, em ordem cronológica, com flyer,
  dia/hora, título e local. São até 4 por slide; se não couber, os destaques
  caem até 3 e, depois disso, as grades passam a ter até 6.
- **Fallback sem flyer**: card tipográfico claro, no mesmo estilo da capa.
- **CTA**: QR code para `agenda.maceio.br/eventos/fim-de-semana/`.

Cabem até 93 eventos nas imagens; o `--dry-run` avisa quantos ficaram fora. A
distribuição está coberta por
`scripts/tests/carousel/test-weekend-carousel.mjs`.

## Legenda

O `caption.txt` usa **uma linha por evento**, começando pela data:

```text
• 11–13/12 13º Festival de Música Ffortissimum @teatrodeodoro
• 11/12 16h Abertura do Lamparina Cultural @museutheobrandao
• 12/12 18h Lamparina Cultural na UFAL @museutheobrandao
• 12/12 Feirinha Lamparina @museutheobrandao
```

- `DD/MM` é a data do evento; eventos de vários dias usam o intervalo
  (`11–13/12`).
- O horário aparece quando conhecido; sem horário, a linha traz só a data e o
  título.
- Cada linha segue o padrão `• data título @perfil`. O título entra **inteiro**,
  sem corte; o perfil de origem fica no fim da linha. Linhas acima de
  **70 caracteres** (`CAPTION_LINE_HINT`) são só um aviso no `--dry-run` para
  revisar o título — nada é truncado automaticamente.
- O perfil vem de `sourceUsername`, o perfil que publicou o evento. Sem esse
  dado, a linha usa o nome do local, e só quando ele não é genérico (`Maceió`,
  `Alagoas`, `Brasil`) e não repete o título.
- A ordem é: multi-dia, eventos com horário e, por fim, sem horário. Uma linha
  em branco separa os dias.
- Se a legenda passar de 2.200 caracteres, os últimos eventos são omitidos e um
  aviso aponta quantos estão no link.

> O `sourceUsername` é o perfil de origem do post, que pode ser o do local, o do
> organizador ou o do artista. O `--dry-run` lista todos os perfis usados para
> revisão antes de publicar.

### Curadoria de títulos

Títulos de post costumam ser chamadas longas ou genéricas. O `--dry-run` lista
em **Títulos para revisar** os que deixam a linha com mais de 70 caracteres e os
que parecem genéricos, curtos ou em caixa alta, além dos eventos sem horário.
Para corrigir, cadastre o ID em `src/data/editorial-titles.json`; a curadoria
vale para a legenda e para o site.

```json
{
  "ig-perfil-123-0": "Título curto e específico"
}
```

Mire em até ~40 caracteres quando houver horário e perfil, para a linha ficar
confortável no celular — ela nunca é cortada automaticamente.

## Texto alternativo

Cada imagem do carrossel tem um alt text de até **100 caracteres** (1.000 nas grades; limite do
Instagram), gravado em `alt-text.txt` no mesmo diretório do `caption.txt`:

```text
slide-01-capa.jpg
Capa do carrossel Fim de semana em Maceió, 11 a 13 de dezembro, com 21 eventos e flyers de destaque.

slide-02-evento-....jpg
Flyer do evento 13º Festival de Música Ffortissimum, 11–13/12.
```

O texto usa título, data/hora e local do evento. Local genérico (`Maceió`,
`Alagoas`, `Brasil`) ou repetido no título fica de fora; se a descrição passar do
limite, o local e depois o título são encurtados. Slides sem flyer usam “Card do
evento” no lugar de “Flyer do evento”.

Ao publicar, cole a linha de descrição do bloco correspondente em
**Configurações avançadas → Escrever texto alternativo** de cada imagem no
Instagram.

## Preview

Para revisar capa, contra capa e três eventos da seleção (o mais antigo por
categoria) sem gerar o carrossel completo:

```bash
npm run carousel:weekend -- --preview
```

A saída fica em `out/preview/<sexta>/` com `01-capa.jpg`, `02-contracapa.jpg` e
`03-evento-1.jpg` a `05-evento-3.jpg`. Para outra data, acrescente `--date`.

## Saída

```
out/instagram/2026-12-11/
  slide-01-capa.jpg
  slide-02-evento-....jpg
  ...
  slide-09-cta.jpg
  caption.txt
  alt-text.txt
  manifest.json
```

`manifest.json` traz a janela, a contagem total, os eventos que entraram nos slides
(`selected`) e os que ficaram fora (`notSelected`). A legenda é limitada a 2.200 caracteres, com
no máximo 60 por linha; o manifest registra `caption.maxLine`,
`caption.longLines` e `caption.handles` (quantos eventos saíram com `@`),
além de `locationInstagram` por evento. Se não couber, o gerador omite os
últimos eventos e informa quantos ficaram no link. O `alt-text.txt` traz um
bloco por imagem, com o nome do arquivo e o texto alternativo correspondente.

## Publicação

### Automática (fluxo padrão)

O `publish-weekend.yml` publica uma vez por sexta, a partir das 09:00 em Maceió
(um cron que comece de madrugada espera a janela abrir): gera o
carrossel com `npm run carousel:weekend`, valida com
`publish-instagram.mjs --dry-run`, hospeda os slides em
`public/social/weekend/<sexta>/` e publica pela
API oficial, sem aprovação manual. Depois grava o estado em
`src/data/instagram-posts.json` e remove os slides hospedados. Na sexta também
sai o `Rola hoje` (`publish-today.yml`), com chave de idempotência
própria.

Fluxo completo, guardrails, estado e como reprocessar:
[INSTAGRAM_PUBLISHING.md](INSTAGRAM_PUBLISHING.md).

### Manual (quando precisar publicar na mão)

1. Rode o script localmente.
2. Suba as imagens de `out/instagram/<sexta>/` na ordem dos arquivos no Instagram.
3. Copie o texto de `caption.txt`.
4. Em cada imagem, abra **Configurações avançadas → Escrever texto alternativo**
   e cole a descrição do bloco correspondente de `alt-text.txt` (a linha abaixo
   do nome do arquivo).
5. Revise os créditos (`via @perfil`) e os direitos de uso dos flyers antes de
   publicar.

As credenciais da API oficial de publicação (app Meta, token e secrets) estão em
[INSTAGRAM_META_SETUP.md](INSTAGRAM_META_SETUP.md). O token é obtido e renovado
com `npm run ig:token`.

## Testes

```bash
npm run test:carousel
```

Cobrem a alocação de slides, a mesclagem de eventos multi-dia, os intervalos de
datas, a legenda e os limites do Instagram.
