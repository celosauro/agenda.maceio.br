# Carrossel de Instagram do fim de semana

Gera o post carrossel semanal com os destaques do próximo fim de semana em Maceió.
As imagens e a legenda são produzidas localmente e a publicação no Instagram é
manual.

## De onde vêm os eventos

A seleção reutiliza o commit `8e01ad3` (`scripts/lib/highlights.mjs`):

1. `markWeekendHighlights` marca como `destaque: "sim"` todos os eventos do fim
   de semana em curso (`America/Maceio`), de sexta a domingo.
2. `selectUpcomingWeekend` mantém apenas os eventos que ainda não encerraram.
3. O gerador seleciona **o evento mais antigo de cada categoria** para os slides.
   Os demais continuam na legenda e na agenda do site.
4. Eventos com o mesmo título e local em dias diferentes (ex.: festival de sexta
   a domingo) são mesclados em um slide com o intervalo de datas.
5. Eventos claramente de outra cidade (Garanhuns, Arapiraca, Recife…) não entram
   na agenda: a coleta e a publicação descartam pelo título/local/endereço. A
   lista fica em `NON_LOCAL_CITIES`, em `scripts/lib/local-events.mjs`, e é
   espelhada em `src/data/allEvents.ts`.
6. O limite é o do Instagram: **10 slides** — capa + até 8 categorias + CTA.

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
| `--max-slides N` | 10 | Limite de slides (máximo 10) |
| `--out DIR` | `out/instagram/<sexta>` | Diretório de saída |
| `--preview` | — | Gera só capa, contra capa e 3 eventos |
| `--dry-run` | — | Não grava arquivos |

## Slides

- **Capa**: mesma paleta clara da contra capa (rose, coral, âmbar e `ink`),
  título “Fim de semana em Maceió” e faixa inferior com 3 flyers em cartões
  brancos.
- **Um slide por categoria**: o evento mais antigo daquela categoria, em flyer
  **full-bleed**, sem painel de legenda sobre a mídia. Ficam apenas o selo da
  marca e o contador.
- **Fallback sem flyer**: card tipográfico claro, no mesmo estilo da capa.
- **CTA**: QR code para `agenda.maceio.br/eventos/fim-de-semana/`.

Com 6 categorias, o post fica com 8 slides; com as 8 categorias, 10 slides. O
restante dos eventos continua na legenda e na agenda do site. A seleção está
coberta por `scripts/test-weekend-carousel.mjs`.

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
  manifest.json
```

`manifest.json` traz a janela, a contagem total, os eventos selecionados (um por
categoria) e os não selecionados. A legenda é limitada a 2.200 caracteres; se
não couber, o gerador encurta as linhas e informa quantos eventos ficaram no
link.

## Publicação

1. Rode o script localmente.
2. Suba as imagens de `out/instagram/<sexta>/` na ordem dos arquivos no Instagram.
3. Copie o texto de `caption.txt`.
4. Revise os créditos (`via @perfil`) e os direitos de uso dos flyers antes de
   publicar.

Não há workflow automático: o carrossel é gerado sob demanda e o diretório
`out/` fica fora do Git.

## Testes

```bash
npm run test:carousel
```

Cobrem a alocação de slides, a mesclagem de eventos multi-dia, os intervalos de
datas, a legenda e os limites do Instagram.
