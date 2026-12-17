# src/data/ — dados editoriais

Estes arquivos são fonte de verdade ou override de curadoria. Ao mexer em normalização, ocultação, títulos ou ordenação, mantenha a paridade com `scripts/lib/events.mjs` (ver `AGENTS.md` raiz).

## Curadoria manual

- `editorial-notes.json`, `editorial-titles.json`, `editorial-descriptions.json`: revisão de texto.
- `event-overrides.json`: campos do evento.
- `taxonomy-overrides.json`: classificação.
- `hidden-event-ids.json`: oculta eventos.
- `featured-event-ids.json`: override manual de destaques (opcional).
- `curated-posts.json`: posts de perfis que não ficam em Maceió, listados na aba `Posts` da planilha. Esses eventos recebem `cityOverride` e dispensam o filtro automático de cidade.
- `sponsors.json`: patrocinadores e colocações locais (`featured`, `badge`, `presenter`). Não editar o carrossel editorial por causa de patrocínio; regras em `docs/PATROCINIO_LOCAL.md`.

## Taxonomia

Uma categoria primária por experiência (`event.category`) e rótulos multivalor (`event.labels`: `genero`, `formato`, `tipoLocal`, `tema`, `experiencia`). O registro canônico é `taxonomy.json` — não repita a lista de categorias em código. O filtro da home mostra só categorias primárias com eventos futuros; rótulos são pesquisáveis na busca, não viram filtros extras.

## Antes de publicar

Revise título, descrição, imagem e direito de uso de cada evento. As imagens do pipeline ficam em `public/images/instagram/`.
