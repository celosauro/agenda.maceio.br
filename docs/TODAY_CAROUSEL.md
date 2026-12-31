# Carrossel de Instagram "Rola hoje"

Gera o post carrossel diário com os eventos que acontecem **hoje** em Maceió.
As imagens e a legenda são produzidas localmente e a publicação no Instagram é
manual, como no [carrossel do fim de semana](WEEKEND_CAROUSEL.md).

## De onde vêm os eventos

A seleção fica em `scripts/lib/today-events.mjs` e espelha a página
`/eventos-hoje/`:

1. A janela é o dia corrente em `America/Maceio`, sem depender do fuso da
   máquina que roda o script.
2. Na madrugada (00:00–05:59), a noite anterior ainda conta como "hoje": shows,
   barzinhos e festivais iniciados ontem à noite continuam válidos, como em
   `isToday`/`isPastEvent` de `src/utils/date.ts`.
3. Eventos já encerrados ficam de fora pela regra de `isUpcomingDate`
   (`src/utils/date.ts`).
4. **Não há curadoria `destaque`**: todos os eventos locais do dia entram na
   legenda. O post do fim de semana continua usando `scripts/lib/highlights.mjs`.
5. Diferente do post semanal, **não há mesclagem de sessões**: duas sessões do
   mesmo evento no mesmo dia aparecem em linhas separadas.
6. Eventos claramente de outra cidade não entram: `buildEvents` já descarta pelo
   título/local/endereço e o gerador confere novamente com `isOutsideMaceio`.
7. O limite é o do Instagram: **20 slides** — capa + até 18 slides de eventos +
   CTA. Cabem até 93 eventos, entre tela cheia e grades.

## Como rodar

```bash
# Padrão: hoje em Maceió
npm run carousel:today -- --dry-run
npm run carousel:today

# Outra data específica
npm run carousel:today -- --date 2026-12-12
```

| Opção | Padrão | Descrição |
|---|---|---|
| `--date YYYY-MM-DD` | hoje em Maceió | Data de referência (meio-dia em Maceió) |
| `--max-slides N` | 20 | Limite de slides (máximo 20) |
| `--out DIR` | `out/instagram/hoje/<data>` | Diretório de saída |
| `--preview` | — | Gera só capa, contra capa e 3 eventos |
| `--dry-run` | — | Não grava arquivos |

A pasta `out/instagram/hoje/` evita colisão com a saída do carrossel semanal,
que usa `out/instagram/<sexta>/`. O `--dry-run` lista títulos para revisão,
eventos sem horário e os perfis de origem antes de gerar as imagens.

## Slides

- **Capa**: “Rola hoje / em Maceió”, selo “Eventos de hoje”, data por extenso
  (ex.: “Sexta, 11 de dezembro”) e faixa com 3 flyers.
- **Tela cheia**: flyer **full-bleed**, sem painel de legenda sobre a mídia. Com
  até 18 eventos, um slide para cada; acima disso, só os destaques (o mais
  antigo de cada categoria).
- **Grades “E tem mais”**: os demais eventos, em ordem cronológica, com flyer,
  dia/hora, título e local. São até 4 por slide; se não couber, os destaques
  caem até 3 e, depois disso, as grades passam a ter até 6.
- **Fallback sem flyer**: card tipográfico claro, no mesmo estilo da capa.
- **CTA**: “O que rola / hoje” com QR code para
  `agenda.maceio.br/eventos-hoje/`.

## Legenda

O `caption.txt` segue o mesmo formato do post semanal, com uma linha por evento:

```text
🎭 ROLA HOJE EM MACEIÓ
Sexta, 11 de dezembro · 8 eventos

• 11/12 16h Abertura do Lamparina Cultural @museutheobrandao
• 11/12 19h Forró do Mercado @mercadodasartes31

📍 Programação completa:
agenda.maceio.br/eventos-hoje/
📲 Salve este post e compartilhe.

#Maceio #AgendaMaceio #Hoje #Cultura #Eventos
```

- A data aparece em todas as linhas (`DD/MM`), mesmo sendo o mesmo dia.
- O título entra inteiro; o perfil de origem fica no fim da linha.
- Linhas acima de 70 caracteres (`CAPTION_LINE_HINT`) são só um aviso no
  `--dry-run`.
- Se a legenda passar de 2.200 caracteres, os últimos eventos são omitidos e um
  aviso aponta quantos estão no link.

## Texto alternativo

Cada imagem tem alt text de até **100 caracteres** (1.000 nas grades, que listam
os eventos) em `alt-text.txt`, no mesmo
diretório de `caption.txt`. A capa usa “Rola hoje em Maceió” e a contra capa
aponta para `agenda.maceio.br/eventos-hoje/`. Ao publicar, cole cada bloco em
**Configurações avançadas → Escrever texto alternativo**.

## Preview

```bash
npm run carousel:today -- --preview
```

A saída fica em `out/preview/hoje/<data>/` com `01-capa.jpg`,
`02-contracapa.jpg` e `03-evento-1.jpg` a `05-evento-3.jpg`.

## Saída

```
out/instagram/hoje/2026-12-11/
  slide-01-capa.jpg
  slide-02-evento-....jpg
  ...
  slide-09-cta.jpg
  caption.txt
  alt-text.txt
  manifest.json
```

O `manifest.json` registra `kind: "today"`, a janela (início e fim iguais ao dia
corrente), os eventos selecionados, os não selecionados, os excluídos por cidade
e as métricas da legenda.

## Publicação

### Automática (fluxo padrão)

O `publish-today.yml` publica uma vez por dia, a partir das 07:00 em Maceió
(um cron que comece de madrugada espera a janela abrir): gera o
carrossel com `npm run carousel:today`, valida com
`publish-instagram.mjs --dry-run`, hospeda os slides em
`public/social/today/<data>/` e publica pela
API oficial, sem aprovação manual. Depois grava o estado em
`src/data/instagram-posts.json` e remove os slides hospedados. Sem eventos no
dia, o run é pulado sem falhar. Um run que passe do dia não
publica (o post não sai atrasado).

Fluxo completo, guardrails, estado e como reprocessar:
[INSTAGRAM_PUBLISHING.md](INSTAGRAM_PUBLISHING.md).

### Manual (quando precisar publicar na mão)

1. Rode o script localmente.
2. Suba as imagens de `out/instagram/hoje/<data>/` na ordem dos arquivos.
3. Copie o texto de `caption.txt`.
4. Cole o alt text correspondente em cada imagem.
5. Revise os créditos e os direitos de uso dos flyers antes de publicar.

## Testes

```bash
npm run test:carousel
```

Cobrem a janela de hoje (fuso de Maceió, madrugada, amanhã e passado), o rótulo
do dia, a legenda/alt/CTA da copy diária e a não-mesclagem de sessões do mesmo
dia.
