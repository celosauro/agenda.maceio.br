# Estilos de dança

A categoria `DANCA` continua sendo a única categoria de dança da agenda. Os
estilos (forró, bachata, ballet…) são um **recorte secundário**: não são
categorias novas e não alteram a taxonomia de `EventCategory`.

## Regra editorial

- O estilo vem sempre do evento (flyer ou legenda), nunca do perfil.
- Perfis de dança são classificados apenas como `DANCA`. Nunca gravamos
  `FORRO`, `BACHATA` etc. em `instagram-profiles.json`.
- Um nome de ritmo isolado não classifica o evento como dança: “Forró do
  Mercado” e “Samba do Mercado” viram `FORRO`/`SAMBA` (categorias de ritmo), não
  `DANCA`. É preciso contexto de dança (aula, baile, dançar, mostra, espetáculo)
  para virar `DANCA`.
- Quando o evento é de dança, o nome do ritmo serve de evidência para detectar o
  estilo e, com contexto, para decidir a categoria.
- “Dança de salão” é uma família (`SALAO`), não um estilo.

## Precedência na classificação

1. Curadoria manual (`src/data/category-overrides.json` e
   `src/data/dance-style-overrides.json`).
2. Resposta do Gemini (`event-extractor.js`).
3. Parser heurístico (`caption-parser.js`).
4. Categoria padrão do perfil.

Dentro de cada método, um sinal explícito de dança vence “espetáculo”, “mostra”
ou “festival”. Na sequência, um ritmo musical explícito (samba, pagode ou forró)
vence os formatos genéricos: “festival de forró” é `FORRO`, não `FESTIVAL`.

## Ritmo como categoria × dança

- `SAMBA`, `PAGODE` e `FORRO` são categorias de topo para shows, rodas e noites
  desses ritmos.
- Eventos com contexto explícito de dança continuam em `DANCA` e guardam o
  estilo em `danceStyles`.
- `musicCategory` em `src/data/dance-styles.json` liga os estilos `SAMBA` e
  `FORRO` às categorias de mesmo nome. Pagode não tem estilo de dança
  correspondente.
- A partir desse mapa, SPA e gerador estático criam cross-links:
  `/categorias/forro/` ↔ `/categorias/danca/forro/`,
  `/categorias/samba/` ↔ `/categorias/danca/samba/` e o hub
  `/categorias/danca/` aponta para as três categorias de ritmo.
- O link de ritmo para dança cai para a família (`SALAO`, `POPULAR`) ou para
  `/categorias/danca/` quando a página de estilo não atinge 2 eventos futuros.

## Onde ficam os dados

- `src/data/dance-styles.json`: registro canônico de famílias e estilos, com
  rótulo, slug, aliases e textos de SEO. Compartilhado pela SPA e pelos scripts.
- `scripts/lib/dance-styles.js`: detecção/normalização no pipeline de ingestão.
- `src/utils/danceStyles.ts`: consulta, caminhos e correspondência de filtro na
  SPA.
- `danceStyles` e `danceFormat` no evento: gravados por `normalize.js`,
  preservados por `allEvents.ts` e `scripts/lib/events.mjs` e aplicados por
  cima das overrides de curadoria.

Formatos: `BAILE`, `AULA`, `MOSTRA`, `ESPETACULO` e `FESTIVAL`. `danceFormat`
fica `null` quando não há sinal suficiente.

## Interface

- Home: chips de estilo aparecem ao selecionar `DANCA` (ou ao abrir um link com
  `?dance=`). O filtro aceita chave de estilo ou de família.
- Card e detalhe do evento: exibem até dois estilos; o detalhe mostra também o
  formato.
- Busca: inclui rótulo do estilo e da família.

## Páginas estáticas

- `/categorias/danca/<estilo>/` e `/categorias/danca/<familia>/` são geradas
  com pelo menos 2 eventos futuros, para evitar conteúdo raso.
- A página da categoria `DANCA` lista apenas os estilos/famílias que possuem
  página gerada.
- A SPA usa a mesma regra antes de criar links para essas páginas.
- Os cross-links entre ritmo e dança usam o mesmo mapa e a mesma regra de
  publicação nos dois lados.

## Ao adicionar um estilo

1. Inclua a entrada em `src/data/dance-styles.json` com `key`, `label`, `slug`,
   `family`, `aliases`, `title`, `description` e `intro`. Se o ritmo também for
   uma categoria de topo, preencha `musicCategory`.
2. Rode `npm test` (o teste do registro verifica família válida, slug único e
   textos obrigatórios).
3. Se necessário, ajuste aliases para evitar falsos positivos em nomes de show.
4. Rode `npm run build` para regenerar páginas, sitemap e cards.

## Validação

```bash
npm run lint
npm test
npm run build
```

`npm run test:parity` (parte de `npm test`) compara categoria, `danceStyles` e
`danceFormat` entre a SPA e o gerador estático. Qualquer divergência quebra o
teste.
