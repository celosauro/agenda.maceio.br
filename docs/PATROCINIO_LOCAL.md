# Patrocínio local

O patrocínio local é um produto próprio da Agenda Maceió, separado do editorial
e do Google AdSense. Os dados ficam em `src/data/sponsors.json` e são resolvidos
depois da curadoria, da ocultação, do dedupe e dos overrides — sem tocar no
carrossel editorial de destaques (`FeaturedCarousel` e regra `destaque`).

## Formatos

| Formato | Onde aparece | Limite ativo | Rótulo textual |
| --- | --- | --- | --- |
| Vitrine (`featured`) | Primeiro card da listagem, com chip ao lado da categoria | 1 | `Patrocinado` no card; `Conteúdo patrocinado por [marca]` na página do evento |
| Selo (`badge`) | Card do evento, sem mudar a ordem | 2 | `Patrocinado` no card; `Conteúdo patrocinado por [marca]` na página do evento |
| Apresentador (`presenter`) | Linha fina depois da listagem (home, coleções e locais) | 1 | `Oferecimento: [marca]` |

Regras de nomenclatura (gate AdSense):

- O rótulo do patrocínio local é sempre textual e inequívoco.
- `Publicidade` continua exclusivo dos blocos do AdSense (`AdSlot`).
- Não usar “Destaque”, “Recomendado”, “Apoio” ou “Parceria” isolados para
  conteúdo pago.
- O carrossel de destaques é 100% editorial: nenhum evento patrocinado entra
  nele por causa do patrocínio.

## Dados

`src/data/sponsors.json` tem duas coleções:

```json
{
  "sponsors": [
    {
      "id": "marca-local",
      "name": "Marca Local",
      "url": "https://marcalocal.com.br/promo",
      "activeFrom": "2026-12-01",
      "activeUntil": "2026-12-31"
    }
  ],
  "placements": [
    {
      "id": "vitrine-2026-12-17",
      "sponsorId": "marca-local",
      "type": "featured",
      "eventId": "ig-exemplo-123-0"
    },
    {
      "id": "selo-2026-12-17",
      "sponsorId": "marca-local",
      "type": "badge",
      "eventId": "ig-outro-evento-456-0"
    },
    {
      "id": "apresentador-dezembro",
      "sponsorId": "marca-local",
      "type": "presenter"
    }
  ]
}
```

- `activeFrom`/`activeUntil` são `YYYY-MM-DD`, inclusivos, avaliados em
  `America/Maceio`. A vigência da colocação (quando informada) é cruzada com a
  do patrocinador.
- `featured` e `badge` exigem `eventId` de um evento que exista na lista
  normalizada. `presenter` não tem `eventId`.
- O patrocínio de evento expira automaticamente quando o evento passa,
  respeitando a regra de madrugada da agenda.

## Resolução e avisos

A regra é única e espelhada em `src/utils/sponsors.ts` (SPA) e
`scripts/lib/sponsors.mjs` (Node/build); `npm run test:parity` compara os dois
lados.

`resolveSponsorState` gera avisos (e ignora a entrada) para:

- patrocinador ou colocação sem `id`, patrocinador duplicado, sem nome ou com
  URL fora de `http(s)`;
- patrocínio órfão (patrocinador ou evento inexistente);
- tipo de colocação inválido;
- data de vigência malformada;
- excesso de teto (1 vitrine, 2 selos, 1 apresentador);
- mais de um patrocínio ativo no mesmo evento.

`scripts/tests/build/test-sponsors.mjs` falha se `sponsors.json` tiver estrutura
inválida, patrocínio órfão ou aviso de resolução. `scripts/tests/app/test-sponsors.mjs`
cobre vigência, madrugada, tetos, órfãos e paridade.

## Renderização

- **Selo/vitrine:** `EventCard` mostra `SponsorBadge` (“Patrocinado”) ao lado da
  categoria. `EventList` e `CollectionPage` usam `orderEventsForDisplay` para
  fixar a vitrine no primeiro card sem alterar a ordem dos demais.
- **Página do evento:** `SponsorCredit` exibe “Conteúdo patrocinado por X” com
  link `rel="sponsored noopener noreferrer"` e UTM (`utm_source=agenda.maceio.br`,
  `utm_medium=patrocinio`, `utm_campaign=evento`, `utm_content=<eventId>`).
- **Home/coleções:** `PresenterCredit` exibe “Oferecimento: X” depois da
  listagem, somente quando há eventos. Estados vazios e 404 não exibem
  patrocínio.
- **Estático:** `scripts/build/generate-static-pages.mjs` replica selo, vitrine,
  crédito de evento e crédito de apresentador na home, nas páginas de evento, de
  coleção, de local e de guia.
- **Gate AdSense:** o patrocínio local é first-party (sem novos cookies ou
  scripts de terceiros), não altera `ads.txt`, Consent Mode nem o carregamento
  do AdSense, e não adiciona seção/camada extra entre o carrossel e a lista.
- **Acessibilidade:** rótulos são texto real; links de patrocínio têm alvo de
  toque ≥ 44 px, contraste AA e `prefers-reduced-motion` não é afetado.

## Operação

1. Editar `src/data/sponsors.json` com patrocinador e colocação.
2. Rodar `npm run validate` (lint + testes + build + `verify:share` +
   `verify:seo`). O build imprime os avisos de patrocínio no terminal.
3. Para mudança de interface, rodar `npm run test:e2e`; para performance,
   `npm run lighthouse`.
4. Revisar a página `/patrocine.html`, linkada no rodapé, que descreve os
   formatos e os limites publicamente.
