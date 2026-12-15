# Playbook de SEO — Agenda Maceió

Guia operacional para transformar a cobertura de eventos em tráfego orgânico
recorrente. O checklist técnico está em [`SEO_VALIDATION.md`](./SEO_VALIDATION.md).

---

## 1. Mapa de páginas e intenção de busca

| Página | Intenção principal | Exemplos de busca |
|---|---|---|
| `/` | agenda geral da cidade | eventos em Maceió, agenda cultural Maceió |
| `/eventos-hoje/` | urgência | eventos hoje em Maceió, o que fazer hoje Maceió |
| `/eventos/fim-de-semana/` | planejamento curto | fim de semana em Maceió, o que fazer no fim de semana |
| `/eventos/proximos-7-dias/` | planejamento | próximos eventos Maceió |
| `/categorias/shows/` | categoria | shows em Maceió, shows hoje Maceió |
| `/categorias/samba/` | categoria de ritmo | samba em Maceió, roda de samba Maceió |
| `/categorias/pagode/` | categoria de ritmo | pagode em Maceió, pagode hoje Maceió |
| `/categorias/forro/` | categoria de ritmo | forró em Maceió, forró hoje Maceió |
| `/categorias/teatro/` | categoria | teatro em Maceió, peças em Maceió |
| `/categorias/stand-up/` | categoria | stand-up Maceió |
| `/categorias/barzinhos/` | categoria | barzinhos Maceió, música ao vivo Maceió |
| `/locais/<venue>/` | marca + local | programação do REX BAR, eventos Arte Pajuçara |
| `/guias/` | hub de conteúdo editorial | dicas de Maceió, o que fazer em Maceió |
| `/guias/<slug>/` | long tail informacional | o que fazer em dezembro em Maceió, réveillon Maceió, forró em Maceió |
| `/evento/<slug>/` | long tail | show X em Maceió, evento Y dia Z |

Regra: cada intenção deve ter **uma URL estável**, com canonical próprio e
conteúdo único. Filtros por query string (`?categories=`, `?date=`) continuam
sendo atalhos de interface, não páginas de SEO.

Links internos entre categorias de ritmo e dança: as páginas de `SAMBA` e
`FORRO` apontam para o recorte equivalente em Dança (estilo, família ou hub) e
as páginas de estilo de dança fazem o caminho inverso. O hub `/categorias/danca/`
lista as três categorias de ritmo. A regra de publicação (2+ eventos futuros) é
a mesma na SPA e no HTML estático.

Nota: o H1 da home (`Eventos em Maceió`) é `sr-only` — o topo visual começa no
carrossel, como na Sympla — e o texto de apoio vive no rodapé. Não remova o H1
do DOM: ele é a âncora da intenção principal da home, e o `verify-seo` exige
exatamente 1 H1 por página, inclusive no HTML pré-renderizado.

### Como as páginas de coleção são montadas

`src/data/landing-pages.json` é a fonte única dos textos das landings (SPA e
HTML estático). Cada categoria declara:

- `shortLabel`: rótulo curto usado em links internos, listas e breadcrumbs
  (“Shows”, “Teatro”…). O `h1`/`title` da página é que carregam “em Maceió”;
  repetir a cidade em cada item de lista deixa o rodapé e o menu repetitivos;
- `listHeading`: H2 da lista (“Próximos shows em Maceió”);
- `h1`, `title`, `description` e `intro` da página.

Não existe campo manual de “atualizado”: a data do build em `America/Maceio`
(`__BUILD_DATE__` na SPA, `TODAY` no gerador) alimenta o texto
“Agenda atualizada em …” e o `dateModified` do JSON-LD `CollectionPage`.

O breadcrumb das páginas de evento e de coleção é
`Eventos em Maceió > Categoria > Evento`, tanto no HTML visível quanto no
`BreadcrumbList`.

---

## 2. Rotina semanal

1. Rodar o sync do Instagram e revisar os novos eventos.
2. Para cada evento novo:
   - revisar o título no `src/data/editorial-titles.json`;
   - adicionar uma nota própria no `src/data/editorial-notes.json`;
   - escrever um resumo próprio no `src/data/editorial-descriptions.json`
     (a legenda do Instagram nunca deve ser a description da página);
   - corrigir data, horário, local, endereço ou ingresso em
     `src/data/event-overrides.json` quando a extração errar;
   - confirmar categoria em `src/data/category-overrides.json` quando o
     classificador errar;
   - ocultar duplicatas/fora de escopo em `src/data/hidden-event-ids.json`
     (fotos, editais, inscrições, cursos e teasers não são eventos).
3. Conferir no Search Console:
   - páginas novas descobertas/indexadas;
   - **esperados, não investigar:** “Excluída pela tag noindex” (eventos
     encerrados), “Página alternativa com tag canônica adequada” (filtros
     `?categories`/`?date` da home) e “Página com redirecionamento” (`www`,
     barra final). Só investigue se a URL estiver no `sitemap.xml`;
   - soft 404 ou canonical diferente;
   - consultas não-marca com impressões e CTR baixos.
4. Verificar se eventos passados saíram do sitemap e receberam `noindex`
   (o build faz automaticamente; confirmar em uma amostra).

---

## 3. Rotina mensal

1. Publicar ou atualizar 1–2 guias editoriais em `src/data/guides.json`:
   - “O que fazer em Maceió em <mês>”;
   - “Réveillon/Carnaval/São João em Maceió”;
   - “Shows gratuitos do mês”;
   - “Onde ouvir jazz/pagode/forró em Maceió”.
2. Cada guia declara `categories`; o bloco “Próximos eventos para programar”
   é gerado em tempo de build com os eventos futuros dessas categorias, então
   o guia não envelhece nem cria links para eventos passados. Ajuste
   `relatedGuides` para manter a malha interna.
3. Ao revisar um guia, atualize `updated` — a data aparece na página, no
   `dateModified` do JSON-LD `Article` e no `lastmod` do sitemap. O hub
   `/guias/` é uma `CollectionPage`; cada guia é um `Article` com
   `BreadcrumbList`, e seu `lastmod` é a maior `updated` da coleção. Ao editar
   as páginas institucionais em `public/`, atualize a data correspondente em
   `src/data/static-pages.json`.
4. Revisar CWV no PageSpeed Insights e no relatório do Search Console.
5. Revisar títulos/descrições das 10 páginas com mais impressões e CTR baixo.
6. Atualizar a lista de locais com 2+ eventos e conferir se as páginas de venue
   estão no sitemap.
7. Medir:
   - sessões orgânicas;
   - cliques em “Ver ingressos”/“Como chegar”;
   - páginas indexadas;
   - posição média para as palavras-chave do mapa acima.

---

## 4. Conteúdo único por evento

Checklist mínimo:

- título orientado à busca:
  `[Artista/Evento] em Maceió — [dia] de [mês] | Agenda Maceió`, gerado por
  `buildEventMetaTitle` (`src/utils/eventMeta.ts` e `scripts/lib/events.mjs`).
  A data fica sempre no título (dois eventos homônimos em dias diferentes
  precisam de titles distintos); o nome é truncado em ~45 caracteres quando
  necessário, e “Maceió” não é repetido se o título já cita a cidade;
- description de até 160 caracteres com data, local e resumo, gerada por
  `buildEventMetaDescription` — o teste de paridade compara SPA e HTML estático;
- resumo próprio de 2–3 frases;
- “por que ir” ou contexto de curadoria;
- data, horário, local, endereço, bairro, preço e classificação etária;
- link oficial de ingresso quando existir;
- imagem com crédito e autorização;
- link para a categoria, o local e eventos relacionados.

Evitar:

- copiar a legenda do Instagram como description;
- títulos genéricos (“Amanhã estaremos de volta”);
- preço desconhecido marcado como “Gratuito”;
- criar página de categoria/local sem eventos ou sem conteúdo próprio.

---

## 5. Backlinks e autoridade local

Prioridade:

1. **Casas e produtores:** pedir link para a página do evento/local em troca da
   divulgação e do kit de compartilhamento (`public/divulgue/`).
2. **Imprensa local:** enviar a agenda mensal e convites de pauta.
3. **Espaços culturais e universidades:** parcerias de agenda e conteúdo.
4. **Perfis de Instagram:** usar o link da página do evento na bio/stories.
5. **Diretórios e citações locais:** manter nome, domínio e contato consistentes.

Criar uma página `/divulgue/` com formulário e kits é o próximo passo de
conversão/backlink.

---

## 6. Medição

- **Search Console:** cobertura, consultas, CTR, CWV, melhorias.
- **Bing Webmaster Tools:** cobertura + IndexNow.
- **Analytics com consentimento:** GA4 ou Plausible; medir orgânico e cliques
  externos.
- **Rank tracking:** acompanhar 15–30 termos do mapa acima.
- **Relatório mensal:** impressões, cliques, posição, páginas novas, links
  conquistados e ações para o mês seguinte.

---

## 7. Expectativa

- Correções técnicas: dias a semanas.
- Landing pages e pré-renderização: 4–8 semanas para indexação/ranking inicial.
- Conteúdo e backlinks: 3–6 meses, com ganho composto.
- Sem garantia de posição: o objetivo é aumentar cobertura, relevância e CTR de
  forma sustentável.
