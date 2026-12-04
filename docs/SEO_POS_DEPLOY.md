# Validação de SEO pós-deploy — Agenda Maceió

**Domínio:** https://agenda.maceio.br  
**Ambiente:** produção — GitHub Pages  
**Deploy de referência:** commit `e95ef18` / run `47444385922` (04/12/2026)  
**Responsável:** ______________________  
**Data da validação:** ______________________

> Este documento é o checklist operacional após cada deploy que altere SEO,
> conteúdo, URLs, layout ou performance. O checklist técnico de build está em
> [`SEO_VALIDATION.md`](./SEO_VALIDATION.md); a rotina de conteúdo/backlinks está
> em [`SEO_PLAYBOOK.md`](./SEO_PLAYBOOK.md).

---

## 1. Critérios de aceite

Marcar todos antes de considerar o deploy validado:

- [ ] Workflow **Deploy to GitHub Pages** concluído com sucesso.
- [ ] `https://agenda.maceio.br/` responde 200.
- [ ] `http://agenda.maceio.br/` responde 301 para HTTPS.
- [ ] Páginas de evento usam `/evento/<slug>/` e canonical próprio.
- [ ] `sitemap.xml` responde 200, é XML válido e não tem eventos passados.
- [ ] `robots.txt` aponta para o sitemap.
- [ ] Home, eventos, categorias e locais têm H1, title e description próprios.
- [ ] Evento futuro tem JSON-LD `Event`; evento passado tem `noindex` e não tem `Event`.
- [ ] Views filtradas (`?categories`, `?date`, `?search`) têm canonical para `/` e `noindex`.
- [ ] Nenhum erro de console, imagem quebrada ou overflow horizontal nas páginas principais.
- [ ] Sitemap enviado ao Google Search Console e ao Bing Webmaster Tools.
- [ ] Core Web Vitals dentro da meta no mobile.

---

## 2. Antes de começar

1. Confirmar que o commit desejado está na `main`:
   ```bash
   git fetch origin
   git log --oneline -3 origin/main
   ```
2. Confirmar que o workflow de deploy terminou:
   ```bash
   gh run list --limit 5
   ```
3. Aguardar alguns minutos após o deploy. O GitHub Pages/CDN usa cache de
   aproximadamente 10 minutos (`Cache-Control: max-age=600`).
4. Validar em janela anônima, sem cache local.
5. Lembrar: o sitemap de produção é o `dist/sitemap.xml` gerado no build.
   `public/sitemap.xml` é apenas fallback e não deve ser usado como referência.

---

## 3. Validação imediata — D0 (0 a 30 minutos)

### 3.1 HTTP, HTTPS e redirects

| Verificação | Comando | Esperado |
|---|---|---|
| Home HTTPS | `curl -I https://agenda.maceio.br/` | `200` |
| HTTP → HTTPS | `curl -I http://agenda.maceio.br/` | `301` para `https://` |
| Evento com barra | `curl -I https://agenda.maceio.br/evento/<slug-futuro>/` | `200` |
| Evento sem barra | `curl -I https://agenda.maceio.br/evento/<slug-futuro>` | `301` para barra final |
| Landing de data | `curl -I https://agenda.maceio.br/eventos-hoje/` | `200` |
| Landing de categoria | `curl -I https://agenda.maceio.br/categorias/shows/` | `200` |
| Landing de local | `curl -I https://agenda.maceio.br/locais/centro-cultural-arte-pajucara/` | `200` |
| Rota inexistente | `curl -I https://agenda.maceio.br/rota-inexistente` | `404` |
| `www` | `curl -I https://www.agenda.maceio.br/` | `301` para apex * |

> `*` O `www` ainda depende de certificado/redirect no DNS. Se falhar, registrar
> como pendência de infraestrutura (Cloudflare/redirect 301), não como regressão
> do código.

### 3.2 Canonical, robots e meta tags

Inspecionar o código-fonte (`Ctrl+U`) ou usar:

```bash
curl -s https://agenda.maceio.br/ | grep -E '<title>|canonical|robots|og:title|og:url'
```

Conferir:

- [ ] Home: canonical `https://agenda.maceio.br/` e `index, follow`.
- [ ] Evento futuro: canonical igual à URL com barra final e `index, follow`.
- [ ] Evento passado: `noindex, follow` e aviso “Evento encerrado”.
- [ ] Evento passado **não** tem JSON-LD de `Event`.
- [ ] Home filtrada (`?categories=...`): canonical para `/` e `noindex`.
- [ ] `og:title`, `og:description`, `og:image` e `twitter:image` presentes.
- [ ] Title e description únicos nas páginas principais.

### 3.3 Sitemap e robots

```bash
curl -s https://agenda.maceio.br/robots.txt
curl -s https://agenda.maceio.br/sitemap.xml | head -20
```

Conferir:

- [ ] `robots.txt` contém `Sitemap: https://agenda.maceio.br/sitemap.xml`.
- [ ] `sitemap.xml` responde 200 e é XML válido.
- [ ] Nenhuma URL com `?`, `#`, `http://` ou `www`.
- [ ] Eventos usam `/evento/<slug>/`.
- [ ] Nenhum evento passado no sitemap.
- [ ] Nenhum `lastmod` futuro.
- [ ] Landing pages estão no sitemap.

Contagem de referência do deploy `e95ef18`:

```bash
curl -s https://agenda.maceio.br/sitemap.xml | grep -c '<loc>'
# 60

curl -s https://agenda.maceio.br/sitemap.xml | grep -c '/evento/'
# 34
```

Os números mudam com novos eventos; o importante é que o total de eventos no
sitemap seja igual ao total de eventos futuros.

### 3.4 Home, eventos e landing pages

- [ ] A home mostra H1 “Eventos em Maceió” e eventos no HTML inicial
  (`curl -s https://agenda.maceio.br/ | grep 'Eventos em Maceió'`).
- [ ] A home tem links para `/eventos/`, `/eventos-hoje/` e categorias.
- [ ] Cada landing page tem H1, introdução e lista de eventos.
- [ ] O detalhe tem breadcrumb e “Eventos relacionados”.
- [ ] Não há imagens quebradas.
- [ ] Não há overflow horizontal no mobile.

### 3.5 404 e ciclo de vida de eventos

- [ ] URL inexistente retorna HTTP 404 (não 200).
- [ ] Evento passado continua acessível com `noindex`.
- [ ] Evento removido/oculto retorna 404 após o deploy.
- [ ] Se o evento removido tinha backlinks importantes, avaliar redirect 301 via
  Cloudflare/Netlify.

---

## 4. Google Search Console

Acessar [search.google.com/search-console](https://search.google.com/search-console).

### 4.1 Verificação da propriedade

- [ ] Propriedade de **Domínio** (`agenda.maceio.br`) verificada por DNS TXT.
- [ ] Alternativa: propriedade “Prefixo da URL” com meta tag no `index.html`.

### 4.2 Sitemap

- [ ] Enviar `https://agenda.maceio.br/sitemap.xml` em **Sitemaps**.
- [ ] Status **Success**.
- [ ] Conferir a data da última leitura.
- [ ] Se houver erro de leitura: testar a URL no navegador, verificar HTTPS,
  `robots.txt` e cache; reenviar após alguns minutos.

### 4.3 Inspeção de URL

Inspecionar e, se necessário, solicitar indexação:

- [ ] `https://agenda.maceio.br/`
- [ ] `https://agenda.maceio.br/eventos-hoje/`
- [ ] `https://agenda.maceio.br/categorias/shows/`
- [ ] `https://agenda.maceio.br/locais/centro-cultural-arte-pajucara/`
- [ ] 2 ou 3 eventos futuros importantes.
- [ ] 1 evento passado — confirmar `noindex`.

Não solicitar indexação em massa; priorizar home, landing pages e eventos com
maior demanda.

### 4.4 Relatórios para acompanhar

Em **Páginas**:

- [ ] Indexadas.
- [ ] “Crawled — currently not indexed”.
- [ ] “Discovered — currently not indexed”.
- [ ] “Soft 404”.
- [ ] “Duplicate, Google chose different canonical”.
- [ ] “Alternate page with proper canonical tag”.

Em **Melhorias**:

- [ ] `Event` sem erros.
- [ ] `BreadcrumbList` sem erros.

Em **Experiência**:

- [ ] Core Web Vitals mobile.
- [ ] Páginas com problemas de usabilidade.

Em **Segurança e ações manuais**:

- [ ] Sem problemas de segurança.
- [ ] Sem ações manuais.

---

## 5. Bing Webmaster Tools e IndexNow

Acessar [bing.com/webmasters](https://www.bing.com/webmasters).

- [ ] Verificar o site (importar do Search Console é o caminho mais rápido).
- [ ] Enviar `https://agenda.maceio.br/sitemap.xml`.
- [ ] Confirmar leitura do sitemap.
- [ ] Configurar IndexNow:
  - [ ] criar `public/<chave>.txt` com a chave;
  - [ ] publicar o arquivo;
  - [ ] enviar as URLs novas para `https://api.indexnow.org/indexnow` após cada deploy.

> IndexNow atende Bing/Yandex/Naver. O Google não usa IndexNow.

---

## 6. Dados estruturados

Validar com:

- [Rich Results Test](https://search.google.com/test/rich-results)
- [Schema Markup Validator](https://validator.schema.org)

Checklist:

- [ ] Evento futuro: `Event` com `name`, `startDate`, `location` contendo
  `PostalAddress`, `eventStatus`, `eventAttendanceMode`, `url` e `image`.
- [ ] `offers` presente apenas quando o preço é conhecido.
- [ ] `BreadcrumbList` presente no evento e nas landing pages.
- [ ] Landing page: `CollectionPage` + `ItemList` + `BreadcrumbList`.
- [ ] Evento passado: sem `Event` e com `noindex`.
- [ ] Sem erros no relatório de melhorias do Search Console.

---

## 7. Performance e Core Web Vitals

Ferramentas:

- PageSpeed Insights: `https://pagespeed.web.dev/analysis?url=https://agenda.maceio.br/`
- Lighthouse mobile no Chrome DevTools.
- Relatório de Core Web Vitals no Search Console.

Metas:

| Métrica | Meta |
|---|---|
| LCP | ≤ 2,5 s |
| CLS | ≤ 0,1 |
| INP | ≤ 200 ms |
| Peso das imagens do detalhe | ≤ 500 KB por imagem |

Conferir:

- [ ] Imagem principal do evento com `preload` e `fetchpriority="high"`.
- [ ] Imagens de cards com `loading="lazy"` fora da dobra.
- [ ] Sem layout shift visível ao abrir a home/detalhe.
- [ ] O build registrou a otimização de imagens
  (`16,1 MB → 6,9 MB` no deploy de referência).
- [ ] Nenhuma imagem acima de 500 KB referenciada no HTML (o `verify:seo`
  emite aviso no build).

---

## 8. Conteúdo e qualidade de indexação

Revisar antes de considerar o deploy concluído:

- [ ] Títulos e descriptions dos novos eventos são únicos e descritivos.
- [ ] Eventos sem curadoria não estão com legenda bruta do Instagram.
- [ ] Preço desconhecido aparece como “Consulte”, não “Gratuito”.
- [ ] `ticketUrl` preenchido quando existe link oficial.
- [ ] Endereço e local normalizados.
- [ ] Categorias/locais com zero ou poucos eventos foram revisados.
- [ ] Páginas de eventos passados não estão no sitemap.
- [ ] Links internos da home para categorias/datas estão funcionando.
- [ ] Cards de evento linkam para `/evento/<slug>/`.
- [ ] Nenhuma página órfã importante.

---

## 9. Cronograma de acompanhamento

| Quando | O que verificar |
|---|---|
| **D0** | HTTP/HTTPS, canonical, sitemap, robots, home, eventos, landing pages, 404. |
| **D+1** | Search Console: sitemap lido, primeiras inspeções, erros de rastreamento. |
| **D+3** | Páginas descobertas/indexadas, soft 404, canonical alternativo, CWV inicial. |
| **D+7** | Impressões e consultas não-marca, Event/Breadcrumb no relatório de melhorias. |
| **D+30** | Crescimento de páginas indexadas, CTR, posição média, conversões para ingressos/mapas. |

### Métricas para registrar

| Métrica | D0 | D+7 | D+30 |
|---|---|---|---|
| Páginas indexadas | | | |
| URLs descobertas | | | |
| Impressões | | | |
| Cliques | | | |
| CTR | | | |
| Posição média | | | |
| Eventos com rich result válido | | | |
| LCP mobile | | | |
| Sessões orgânicas | | | |
| Cliques em “Ver ingressos” | | | |

---

## 10. Registro de problemas

| ID | URL | Problema | Severidade | Responsável | Status |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

Classificação sugerida:

- **P0:** produção fora do ar, canonical errado em massa, sitemap inválido,
  HTTPS quebrado.
- **P1:** páginas importantes com 404/noindex indevido, schema inválido,
  regressão de CWV.
- **P2:** conteúdo fino, título/description ruim, links internos ausentes.

---

## 11. Comandos de referência

```bash
# Status e redirects
curl -I https://agenda.maceio.br/
curl -I http://agenda.maceio.br/
curl -I https://agenda.maceio.br/evento/<slug>/

# Robots e sitemap
curl -s https://agenda.maceio.br/robots.txt
curl -s https://agenda.maceio.br/sitemap.xml | head -30

# Contagens
curl -s https://agenda.maceio.br/sitemap.xml | grep -c '<loc>'
curl -s https://agenda.maceio.br/sitemap.xml | grep -c '/evento/'

# Meta tags de uma página
curl -s https://agenda.maceio.br/evento/<slug>/ \
  | grep -E '<title>|canonical|robots|og:url|og:image'

# Workflow de deploy
gh run list --limit 5
gh run watch <run-id> --exit-status
```

---

## 12. Aprovação final

- [ ] Todos os critérios da seção 1 atendidos.
- [ ] Nenhum problema P0/P1 aberto.
- [ ] Sitemap submetido e lido pelo Google e Bing.
- [ ] Search Console sem erros críticos de indexação.
- [ ] Core Web Vitals dentro da meta.
- [ ] Responsável ciente dos próximos passos de conteúdo/backlinks.

**Validado por:** ______________________  
**Data/hora:** ______________________  
**Observações:** ______________________________________________________
