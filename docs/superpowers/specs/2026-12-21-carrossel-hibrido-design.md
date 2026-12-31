# Carrossel híbrido com até 20 slides

Status: aprovado em 21/12/2026.

## Objetivo

Mostrar o máximo de eventos nas imagens dos carrosséis `today` e `weekend`. Hoje
cada post usa até 10 slides e um evento por categoria: em 18/12/2026, 74 dos 82
eventos do fim de semana ficaram fora das imagens e 52 ficaram fora da legenda.

## Abordagens

| Opção | Capacidade | Contra |
|---|---|---|
| **Híbrido: destaques + grades (escolhida)** | 63 com grades de 4; 93 com grades de 6 | Flyers menores nas grades |
| Um evento por slide | 18 | Não resolve os dias cheios |
| Só grades | 108 | Perde o impacto dos flyers grandes no começo |

## Regras de distribuição

São 20 slides: capa, até 18 slides de evento e CTA.

1. **Até 18 eventos:** um slide para cada, em ordem cronológica, sem grade.
2. **Mais de 18:** um destaque por categoria (o mais antigo, como hoje) e os
   demais em grades de até 4.
3. **Se não couber:** reduz os destaques, um a um, até o mínimo de 3.
4. **Se ainda não couber:** usa grades de até 6, com o maior número de destaques
   que ainda acomode todos (até um por categoria).
5. **Acima de 93:** os últimos em ordem cronológica ficam fora das imagens. O
   `--dry-run` avisa quantos.

Os destaques vêm primeiro e as grades depois, cada grupo em ordem cronológica. Os
eventos são divididos por igual entre as grades, para não sobrar grade com um só.

| Eventos | Destaques | Grades | Slides no total |
|---|---|---|---|
| 15 | 15 | 0 | 17 |
| 20 (7 categorias) | 7 | 4 | 13 |
| 47 (8 categorias) | 8 | 10 | 20 |
| 82 (8 categorias) | 5 | 13 (de até 6) | 20 |

## Grade

```text
E TEM MAIS                 10/20
Rola hoje
┌───────────┐ ┌───────────┐
│  flyer    │ │  flyer    │
│ SÁB · 20H │ │ SÁB · 21H │
│ Título    │ │ Título    │
│ Local     │ │ Local     │
└───────────┘ └───────────┘
┌───────────┐ ┌───────────┐
│    ...    │ │    ...    │
└───────────┘ └───────────┘
```

- Reaproveita `renderGridSlide`, que existe mas não é chamado.
- O texto atual do cartão (15 e 21 px em 1080) é pequeno demais para o celular:
  aumenta para cerca de 26 e 34 px na grade de 4, proporcional na de 6.
- Inclui o local, que hoje não aparece no cartão, omitindo locais genéricos.
- Flyer indisponível usa o fundo da categoria, que já existe.
- O texto alternativo lista título, data e local de cada evento, em até 1.000
  caracteres.

## O que muda

- `scripts/lib/carousel-layout.mjs`: limite 20, `allocateSlides` e texto
  alternativo da grade.
- `scripts/lib/carousel-run.mjs`: geração das grades, manifest com `eventIds` e
  resumo do `--dry-run`.
- `scripts/lib/carousel-card.mjs`: tamanho do texto e local no cartão.
- `scripts/lib/instagram-publish.mjs`: `MAX_SLIDES = 20`.
- Testes de `carousel` e `publish`, `docs/TODAY_CAROUSEL.md`,
  `docs/WEEKEND_CAROUSEL.md` e `docs/INSTAGRAM_PUBLISHING.md`.

## Fora do escopo

- Legenda: mantém o formato e o limite de 2.200 caracteres.
- Títulos ruins da coleta: seguem em `src/data/editorial-titles.json`.
- Horários, aprovação e as travas de publicação.
- `--max-slides` continua disponível para gerar menos slides.

## Validação

1. Testes da distribuição para 0, 1, 18, 19, 47, 82, 93 e 94 eventos, sem
   repetir nem perder evento.
2. Geração real de 19/12 (47 eventos) e do fim de semana de 18/12 (82), com
   revisão visual das grades de 4 e de 6.
3. `npm run validate` verde.
4. `--stage` com 20 imagens 1080×1350: feito em 21/12/2026. Os 20 containers e o
   `CAROUSEL` chegaram a `FINISHED`, sem publicar.
