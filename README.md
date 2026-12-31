# 🎭 Agenda Maceió

**Descubra os melhores eventos de entretenimento e cultura da capital alagoana.**

[![Deploy to GitHub Pages](https://github.com/celosauro/agenda.maceio.br/actions/workflows/deploy.yml/badge.svg)](https://github.com/celosauro/agenda.maceio.br/actions/workflows/deploy.yml)

🌐 **Site:** [https://agenda.maceio.br](https://agenda.maceio.br)

---

## 📋 Sobre o Projeto

Agenda Maceió é uma plataforma web para descobrir eventos culturais e de entretenimento em Maceió, Alagoas. É uma SPA em React que também gera HTML estático para eventos, guias e páginas de coleção, com foco em SEO, acessibilidade e experiência mobile.

### ✨ Funcionalidades

- 🎪 **Carrossel de Destaques** — eventos do próximo fim de semana (sexta a domingo, em `America/Maceio`) recalculados a cada coleta e ordenados por proximidade, no máximo 8
- 🏷️ **Filtros por Categoria** — uma categoria primária por experiência (Festas e Shows, Teatros e Espetáculos, Cinema, Artes Visuais, Stand Up Comedy, Congressos e Palestras, Cursos e Workshops, Gastronomia, Religião e Espiritualidade, Passeios e Tours, Esportes); gênero, formato, tipo de local, tema e experiência são pesquisáveis na busca
- 📅 **Filtros por Data** — Hoje, Fim de semana, Próximos 7 dias (padrão) e Qualquer data
- 🔍 **Busca** — pesquisa por título, local ou descrição em todas as datas
- 📍 **Landing pages de SEO** — agenda por data, categoria e local, com HTML pré-renderizado
- 📱 **Responsivo** — mobile-first, alvos de toque ≥ 44×44 px
- ♿ **Acessível** — navegação por teclado, foco gerenciado e suporte a leitores de tela

---

## 🛠️ Tecnologias

- **React 19** + **TypeScript** + **Vite** + **React Router**
- **Tailwind CSS 4** e **Lucide React**
- **ESLint**, testes Node (`node --test`) e **Playwright**
- Scripts Node para ingestão, HTML estático, imagens, compartilhamento e SEO

---

## 🚀 Desenvolvimento Local

### Pré-requisitos

- Node.js **22.12+** (veja `engines` em `package.json`)
- npm com `package-lock.json` — prefira `npm ci`

### Instalação

```bash
git clone https://github.com/celosauro/agenda.maceio.br.git
cd agenda.maceio.br
npm ci
npm run dev
```

O site estará disponível em `http://localhost:5173`.

### Scripts Disponíveis

A lista completa fica em `package.json`; os principais são:

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Inicia o servidor Vite em `http://localhost:5173` |
| `npm run admin` | Painel administrativo local em `http://127.0.0.1:4317`: corrige eventos e cadastra campanhas patrocinadas gravando os JSONs de `src/data/` ([`docs/ADMIN_LOCAL.md`](docs/ADMIN_LOCAL.md)) |
| `npm run validate` | Gate completo antes de commit: `lint` + `admin:typecheck` + `test` + `build` |
| `npm run lint` | ESLint em todo o projeto |
| `npm test` | Todos os testes Node (`scripts/tests/**/test-*.mjs`), incluindo paridade SPA × HTML estático (`test:parity`) |
| `npm run test:fetch` | Testes do pipeline de coleta (Apify, parser, Gemini, dedupe, merge e destaques) |
| `npm run test:sync` | Testes de sincronização de perfis e posts curados (Google Sheets) |
| `npm run test:carousel` | Testes dos carrosséis `today` e `weekend` |
| `npm run test:publish` | Testes de autenticação e publicação no Instagram |
| `npm run test:build` | Testes de HTML estático, guias, locais, imagens e cards de compartilhamento |
| `npm run test:app` | Testes dos utilitários da SPA (datas, busca, destaques) |
| `npm run test:parity` | Contrato SPA × HTML estático |
| `npm run test:admin` | Painel local: eventos, campanhas, API e isolamento |
| `npm run test:e2e` | Playwright mobile-first contra o dev server |
| `npm run lighthouse` | Gate Lighthouse/LHCI local (mobile) sobre o `preview` |
| `npm run build` | `tsc -b`, Vite, imagens, páginas estáticas, cards de compartilhamento, `verify:share` e `verify:seo` |
| `npm run preview` | Sobe o preview do build de produção |

Demais scripts, agrupados:

- **Etapas do build:** `generate:static`, `optimize:images`, `share:generate`, `share:static-og`, `verify:seo`, `verify:share`
- **Coleta:** `sync:instagram`, `sync:curated-posts`, `fetch:instagram`, `seed:profiles-sheet`
- **Publicação e divulgação:** `ig:publish`, `ig:token`, `carousel:weekend`, `carousel:today`, `generate:divulgue`, `validate:divulgue`
- **Taxonomia:** `audit:taxonomy`
- **Testes:** as suítes por domínio ficam em `scripts/test-suites.json`; os workflows de coleta, sincronização e publicação executam apenas a suíte da própria pipeline, e `npm test` continua rodando todas. Cada domínio de script é um workspace npm com dependências próprias: `npm ci -w scripts/ingest` no fetch/sync, `npm ci -w scripts/publish` na publicação, `npm ci --include-workspace-root -w scripts/build` no deploy; `npm ci` local instala tudo.

Regras do pipeline, curadoria e taxonomia estão em `AGENTS.md` (e em `scripts/AGENTS.md` e `src/data/AGENTS.md`); operação de Apify e Sheets em `docs/APIFY_SETUP.md` e `docs/GOOGLE_SHEETS_SETUP.md`; publicação no Instagram em `docs/INSTAGRAM_PUBLISHING.md`; patrocínios (cadastro, links, insights e relatório) em [`docs/PATROCINIOS.md`](docs/PATROCINIOS.md).

---

## 📣 Mídias de compartilhamento

- O build gera **um card por evento** em `dist/share/evento/<slug>-<hash>.jpg` (**1200×630**) e um card da home em `dist/share/home-<hash>.jpg` (**1200×1200**, quadrado para o thumbnail 1:1 do WhatsApp), todos em JPEG.
- Também são gerados aliases estáveis `dist/share/home.jpg` e `dist/share/evento/<slug>.jpg`, usados pelo compartilhamento direto de arquivo no mobile.
- O template usa a paleta real do app (coral `#E11D48`, âmbar `#F59E0B`, rose-50 `#FFF1F2`) e a cor da categoria como acento. Eventos sem flyer (ou com flyer quebrado/WebP inválido) caem no card tipográfico de fallback; o build não quebra.
- `index.html` e as páginas de evento recebem `og:image`, `og:image:width/height/type`, `og:image:alt`, `twitter:image` e `twitter:image:alt`.
- No mobile, o `shareEvent` tenta enviar o JPEG como arquivo via Web Share API (Level 2); se o aparelho não aceitar, compartilha o link com `?v=<VITE_SHARE_VERSION>` para furar o cache de preview. O deploy define `VITE_SHARE_VERSION` com `github.run_id`; para links já compartilhados, use uma URL nova ou o Facebook Sharing Debugger.
- Ao mudar o desenho do card, suba `SHARE_TEMPLATE_VERSION` em `scripts/lib/share-theme.mjs` e rode `npm run share:static-og`.

---

## 📸 Carrosséis de Instagram

- Execução manual: `npm run carousel:weekend` usa a próxima sexta-feira em Maceió e grava em `out/instagram/<sexta>/`; `npm run carousel:today` usa o dia corrente em Maceió e grava em `out/instagram/hoje/<data>/`. `-- --preview` gera capa, contra capa e três eventos para revisão.
- Até 20 slides: capa + eventos + CTA com QR. Até 18 eventos, um slide para cada; acima disso, um destaque por categoria e os demais em grades de 4 ou 6 flyers. A legenda lista os eventos que couberem em 2.200 caracteres.
- Publicação: `npm run ig:publish -- --dir <saída> --dry-run` para prévia; os workflows `publish-today.yml` (08:00 em Maceió), `publish-weekend.yml` (sexta, 09:00) e `publish-instagram.yml` (manual) usam o Environment `instagram`, com estado em `src/data/instagram-posts.json`. Guia: [`docs/INSTAGRAM_PUBLISHING.md`](docs/INSTAGRAM_PUBLISHING.md).
- `out/` e `output/` são ignorados pelo Git; os scripts não enviam nada ao repositório.
- Guias dos carrosséis: [`docs/WEEKEND_CAROUSEL.md`](docs/WEEKEND_CAROUSEL.md) e [`docs/TODAY_CAROUSEL.md`](docs/TODAY_CAROUSEL.md).

---

## 🔎 SEO

- A home é pré-renderizada com os próximos eventos e links internos.
- Cada evento tem página estática em `/evento/<slug>/` com canonical, OG e JSON-LD `Event`; os guias ficam em `/guias/` e `/guias/<slug>/`.
- Landing pages estáticas: `/eventos/`, `/eventos-hoje/`, `/eventos/fim-de-semana/`, `/eventos/proximos-7-dias/`, `/categorias/<slug>/` e `/locais/<slug>/`.
- Eventos passados saem do sitemap e recebem `noindex`; eventos futuros entram com canonical e `Event`.
- O build valida SEO com `verify:seo` e otimiza imagens com `optimize:images`.
- Guias: [`docs/SEO_VALIDATION.md`](docs/SEO_VALIDATION.md), [`docs/SEO_POS_DEPLOY.md`](docs/SEO_POS_DEPLOY.md) e [`docs/SEO_PLAYBOOK.md`](docs/SEO_PLAYBOOK.md).

Próximos passos operacionais: verificar o site no Google Search Console e no Bing Webmaster Tools, enviar `https://agenda.maceio.br/sitemap.xml` e configurar IndexNow.

---

## 📦 Deploy

O deploy é automatizado via **GitHub Actions** para o **GitHub Pages**. Cada push na branch `main` faz build com Vite, publica no GitHub Pages e responde no domínio personalizado.

Os dados são atualizados por workflows separados:

- **Sync Instagram Profiles** (`sync-profiles.yml`) — a cada 3 horas, lê as abas `Perfis` e `Posts` do Google Sheets, atualiza perfis e posts curados e commita com `[skip ci]`.
- **Fetch Instagram Events** (`fetch-instagram.yml`) — em cinco rodadas por dia, das 9h às 21h ([detalhes](docs/COLETA_RODADAS.md)), coleta posts via Apify, extrai eventos e imagens, recalcula os destaques do próximo fim de semana e commita o resultado. Como o commit usa `[skip ci]`, o deploy é disparado pela conclusão desse workflow.
- **Publish Instagram Carousel** (`publish-instagram.yml`, `publish-today.yml`, `publish-weekend.yml`) — gera, valida e publica os carrosséis no Instagram, sem aprovação manual, com os secrets do Environment `instagram`.

O gate de Lighthouse roda localmente com `npm run build` e `npm run lighthouse`.

### Configuração do Domínio

O site utiliza o domínio personalizado `agenda.maceio.br`:

1. **Registros DNS** (no provedor do domínio):
   ```text
   A (apex): 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153
   CNAME (www): www -> agenda.maceio.br
   ```
2. **GitHub Settings** (Settings > Pages): Source `GitHub Actions`, Custom domain `agenda.maceio.br`, Enforce HTTPS ativado.

> O apex redireciona HTTP → HTTPS. O `www` ainda depende de certificado
> cobrindo o subdomínio; a alternativa mais simples é Cloudflare com
> redirect 301 `www` → apex.

---

## 💰 Monetização e conformidade (AdSense)

- **Consentimento (LGPD/UE):** banner com aceitar, recusar e preferências; o script do AdSense só carrega após autorização de publicidade. O estado fica em `localStorage` (`agenda-consent-v1`) e pode ser revogado pelo rodapé ou por `/?cookies=preferences`.
- **Consent Mode:** os sinais do Google começam negados e são atualizados conforme a escolha do usuário.
- **Blocos de anúncio:** `AdSlot` só renderiza com client, slot e consentimento, fora de CTAs, 404 e estados vazios; o script do AdSense só carrega quando um bloco é exibido em página com conteúdo. Se ativar Auto Ads, exclua `/404` e estados vazios nas configurações do AdSense.
- **Prévia local:** em `npm run dev`, os blocos mostram um placeholder com o layout real e não carregam o script do AdSense, evitando impressões inválidas em localhost.
- **`ads.txt`:** gerado no build quando `VITE_ADSENSE_CLIENT` está configurado; sem a variável, o site funciona sem anúncios e o build só emite um aviso.

### Configuração

1. Copie `.env.example` para `.env.local` (ou configure as variáveis no GitHub Actions) e preencha `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_SLOT_HOME`, `VITE_ADSENSE_SLOT_DETAIL` e `SITE_URL`.
2. No AdSense, cadastre o site e conclua a verificação de propriedade (a meta `google-adsense-account` é injetada quando `VITE_ADSENSE_CLIENT` está definido) e crie os blocos de anúncio.
3. Ative a mensagem de consentimento (CMP certificada) em **Privacidade e mensagens** para tráfego do EEE/Reino Unido/Suíça.
4. Rode `npm run build` e confirme `dist/ads.txt` (`google.com, pub-…, DIRECT, f08c47fec0942fa0`), `dist/sitemap.xml` e `dist/evento/<slug>/index.html` com meta tags próprias.

> **Importante:** crie as caixas de e-mail `contato@agenda.maceio.br`, `privacidade@agenda.maceio.br` e `conteudo@agenda.maceio.br` (ou ajuste os endereços em `public/about.html`, `public/contact.html`, `public/terms.html` e `public/privacy-policy.html`). A LGPD e as políticas do AdSense exigem um canal real de contato e de direitos do titular.

### Coleta de feedback

O botão persistente **“Feedback”** (disponível após a decisão de cookies), o link **“Enviar sugestão”** do rodapé e o convite proativo (aparece após ~1s, reaparece até dispensar por 30 dias ou abrir o formulário por 90 dias) abrem um modal acessível com o Google Forms incorporado. O iframe só é carregado quando o modal abre. Configure a URL em `VITE_FEEDBACK_FORM_URL` (termina com `?embedded=true`); sem a variável, vale o formulário padrão de **Sugestões e reclamações**. O estado do convite fica em `localStorage` (`agenda-feedback-v1`). Detalhes em [`docs/FEEDBACK_SETUP.md`](docs/FEEDBACK_SETUP.md).

### Conteúdo e direitos autorais

- Curadoria e revisão de texto ficam em `src/data/editorial-notes.json`, `editorial-titles.json` e `editorial-descriptions.json`; eventos duplicados ou fora do escopo podem ser ocultados em `src/data/hidden-event-ids.json` (o pipeline não os remove do JSON de origem, mas eles não entram na aplicação nem nas páginas estáticas).
- Textos e imagens de origem pública são creditados e linkados; pedidos de correção/remoção devem ser feitos para `conteudo@agenda.maceio.br`.
- Antes de publicar novos eventos do Instagram, revise títulos e descrições e garanta autorização de uso das imagens.
- Eventos de bares e conteúdo relacionado a álcool podem receber menos anúncios devido às restrições do Google para publishers.

---

## 📁 Estrutura do Projeto

```text
agenda.maceio.br/
├── .github/workflows/     # deploy, sync de perfis, coleta, publicação no Instagram
├── docs/                  # SEO, operação e integrações
├── e2e/                   # testes Playwright
├── public/                # ativos, páginas institucionais, CNAME, 404, logo
├── scripts/               # pipeline de conteúdo separado por domínio
│   ├── ingest/            # coleta, sync de perfis/curadoria e merge (workspace npm)
│   ├── publish/           # publicação e carrosséis do Instagram (workspace npm)
│   ├── build/             # HTML estático, imagens, share e SEO (workspace npm)
│   ├── marketing/         # divulgação, QR/PDF e setup Meta (workspace npm)
│   ├── lib/               # funções compartilhadas entre domínios
│   └── tests/             # testes Node por domínio
├── src/
│   ├── components/        # componentes React
│   ├── data/              # eventos, curadoria, taxonomia e landing pages
│   ├── hooks/             # hooks customizados
│   ├── pages/             # páginas da aplicação
│   ├── types/             # tipos TypeScript
│   └── utils/             # funções utilitárias
├── index.html
├── opencode.jsonc         # permissões e comandos do OpenCode
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 🤝 Contribuindo

1. Faça um Fork e crie uma branch (`git checkout -b feature/nova-feature`).
2. Siga as regras de `AGENTS.md`; rode `npm run validate` antes de commitar.
3. Abra um Pull Request com título `[tipo]: resumo curto` e descrição técnica, impacto e validações.

---

## 📄 Licença

Este projeto está sob a licença MIT.

---

## 📧 Contato

Feito com ♥ para a comunidade maceioense.

**Agenda Maceió** — conectando você aos melhores eventos da cidade.
