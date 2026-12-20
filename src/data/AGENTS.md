# src/data/ — dados editoriais

Estes arquivos são fonte de verdade ou override de curadoria. Ao mexer em normalização, ocultação, títulos ou ordenação, mantenha a paridade com `scripts/lib/events.mjs` (ver `AGENTS.md` raiz).

## Curadoria manual

- `editorial-notes.json`, `editorial-titles.json`, `editorial-descriptions.json`: revisão de texto.
- `event-overrides.json`: campos do evento.
- `taxonomy-overrides.json`: classificação.
- `hidden-event-ids.json`: oculta eventos.
- `featured-event-ids.json`: override manual de destaques (opcional).
- `sponsored-campaigns.json`: campanhas patrocinadas. Cada item tem `id` (slug, vira `utm_campaign=patrocinio-<id>`), `sponsor`, `eventIds`, `start`/`end` (YYYY-MM-DD, período do relatório), `placements` (`destaque`, `post`, `story`, `bio`, `whatsapp`, `qr`), `instagramMediaIds` e, opcional, `slugs` de eventos que já saíram da agenda. Evento listado ganha `sponsorship`, o selo **Patrocinado** e entra nos destaques. Fluxo de links e relatório em `docs/ANALYTICS_SETUP.md`; `test:app` valida o arquivo.
- `sponsor-insights.json`: gerado pelo workflow `sponsor-insights.yml` (snapshots de insights do Instagram das peças patrocinadas). Não editar à mão.
- `curated-posts.json`: posts de perfis que não ficam em Maceió, listados na aba `Posts` da planilha. Esses eventos recebem `cityOverride` e dispensam o filtro automático de cidade.

As chaves são `event.id`. Quando o dedupe da coleta funde dois posts, o id absorvido fica em `mergedIds` e a curadoria feita com ele continua valendo (exceto `hidden-event-ids.json`, que só olha o id atual). Se `test:build` acusar "evento inexistente", troque a chave por um dos ids sugeridos na mensagem ou remova a entrada.

## Taxonomia

Uma categoria primária por experiência (`event.category`) e rótulos multivalor (`event.labels`: `genero`, `formato`, `tipoLocal`, `tema`, `experiencia`). O registro canônico é `taxonomy.json` — não repita a lista de categorias em código. O filtro da home mostra só categorias primárias com eventos futuros; rótulos são pesquisáveis na busca, não viram filtros extras.

## Antes de publicar

Revise título, descrição, imagem e direito de uso de cada evento. As imagens do pipeline ficam em `public/images/instagram/`.
