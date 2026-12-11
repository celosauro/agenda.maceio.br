# 🎭 Agenda Maceió

**Descubra os melhores eventos de entretenimento e cultura da capital alagoana.**

[![Deploy to GitHub Pages](https://github.com/celosauro/agenda.maceio.br/actions/workflows/deploy.yml/badge.svg)](https://github.com/celosauro/agenda.maceio.br/actions/workflows/deploy.yml)

🌐 **Site:** [https://agenda.maceio.br](https://agenda.maceio.br)

---

## 📋 Sobre o Projeto

Agenda Maceió é uma plataforma web para descobrir eventos culturais e de entretenimento em Maceió, Alagoas. O site permite filtrar eventos por categoria, data e busca textual.

### ✨ Funcionalidades

- 🎪 **Carrossel de Destaques** - Eventos do próximo fim de semana processados a cada coleta (curadoria opcional), ordenados por proximidade
- 🏷️ **Filtros por Categoria** - Shows, Samba, Pagode, Forró, Teatro, Festival, Stand-up, Exposição, Cinema, Dança, Barzinho
- 📅 **Filtros por Data** - Hoje, Fim de semana, Próximos 7 dias (padrão) e Qualquer data
- 🔍 **Busca** - Pesquisa por título, local ou descrição em todas as datas
- 📍 **Landing pages de SEO** - Agenda por data, categoria e local, com HTML pré-renderizado
- 📱 **Responsivo** - Design adaptável para mobile e desktop
- ♿ **Acessível** - Navegação por teclado e suporte a leitores de tela

---

## 🛠️ Tecnologias

- **React 19** - Biblioteca de UI
- **TypeScript** - Tipagem estática
- **Vite** - Build tool e dev server
- **Tailwind CSS 4** - Estilização utilitária
- **React Router** - Roteamento SPA
- **Lucide React** - Ícones

---

## 🚀 Desenvolvimento Local

### Pré-requisitos

- Node.js 20+
- npm ou yarn

### Instalação

```bash
# Clone o repositório
git clone https://github.com/celosauro/agenda.maceio.br.git
cd agenda.maceio.br

# Instale as dependências
npm install

# Inicie o servidor de desenvolvimento
npm run dev
```

> ⚠️ **Importante:** Antes de executar qualquer comando, certifique-se de estar no diretório correto da aplicação:
> ```bash
> cd /caminho/para/agenda.maceio.br
> ```

O site estará disponível em `http://localhost:5173`

### Scripts Disponíveis

> O `package.json` é JSON e não aceita comentários; a função de cada script está documentada aqui.

**Desenvolvimento e validação**

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Inicia o servidor Vite de desenvolvimento em `http://localhost:5173` |
| `npm run lint` | Executa o ESLint em todo o projeto |
| `npm test` | Roda todos os testes Node do pipeline (`scripts/test-*.mjs`) e, ao final, `test:parity` |
| `npm run test:parity` | Verifica se a SPA e o HTML estático produzem a mesma lista de eventos (já incluso em `npm test`) |
| `npm run test:carousel` | Testa a seleção e o layout do carrossel do fim de semana (alias isolado de `test-weekend-carousel.mjs`) |
| `npm run test:e2e` | Executa os testes Playwright mobile-first contra o dev server |
| `npm run validate` | Gate completo antes de commit: `lint` + `test` + `build` |
| `npm run lighthouse` | Roda o gate de Lighthouse/LHCI localmente (mobile) sobre o `preview` |

**Build e conteúdo estático**

| Comando | Descrição |
|---------|-----------|
| `npm run build` | Pipeline de produção: `tsc -b`, Vite, otimização de imagens, páginas estáticas, cards de compartilhamento e validações de OG + SEO |
| `npm run preview` | Sobe o preview do build de produção (usado pelo `npm run lighthouse`) |
| `npm run generate:static` | Regenera apenas páginas de evento, landing pages e sitemap sobre um `dist/` já construído |
| `npm run optimize:images` | Reencoda as imagens de evento já copiadas para `dist/` |
| `npm run share:generate` | Gera apenas os cards de compartilhamento (home + eventos) em `dist/share/` |
| `npm run share:static-og` | Regenera o fallback `public/og-image.png` — rode após mudar o template de cards |
| `npm run verify:share` | Valida OG (home 1200×1200, eventos 1200×630), formato JPEG e limite de 300 KB |
| `npm run verify:seo` | Valida canonical, sitemap, H1, title/description, JSON-LD `Event` e regras de `noindex` |

**Coleta de conteúdo**

| Comando | Descrição |
|---------|-----------|
| `npm run sync:instagram` | Sincroniza os perfis da aba Perfis do Google Sheets para `scripts/instagram-profiles.json` e `profile-metadata.json` |
| `npm run sync:curated-posts` | Sincroniza a aba Posts (posts curados de perfis sazonais) para `src/data/curated-posts.json` |
| `npm run fetch:instagram` | Coleta e processa posts do Instagram (Apify/Playwright + Gemini), atualizando `src/data/instagram-events.json` e as imagens |
| `npm run seed:profiles-sheet` | Popula a aba Perfis do Google Sheets a partir de `scripts/instagram-profiles.json` |
| `npm run carousel:weekend` | Gera o carrossel de Instagram do próximo fim de semana em `out/instagram/` (execução local) |
| `npm run carousel:today` | Gera o carrossel de Instagram dos eventos de hoje em `out/instagram/hoje/` (execução local) |

**Divulgação**

| Comando | Descrição |
|---------|-----------|
| `npm run generate:divulgue` | Gera os kits de divulgação com QR Code em `public/divulgue/` |
| `npm run validate:divulgue` | Decodifica todos os QR Codes dos kits e confere se apontam para a URL esperada |

---

## 📣 Mídias de compartilhamento

- O build gera **um card por evento** em `dist/share/evento/<slug>-<hash>.jpg` (**1200×630**) e um card da home em `dist/share/home-<hash>.jpg` (**1200×1200**, quadrado para o thumbnail 1:1 do WhatsApp), todos em JPEG.
- Também são gerados aliases estáveis `dist/share/home.jpg` e `dist/share/evento/<slug>.jpg`, usados pelo compartilhamento direto de arquivo no mobile.
- O template usa a paleta real do app (coral `#E11D48`, âmbar `#F59E0B`, rose-50 `#FFF1F2`) e a cor da categoria como acento.
- Eventos sem flyer (ou com flyer quebrado/WebP inválido) caem no card tipográfico de fallback; o build não quebra.
- O `index.html` e as páginas de evento recebem `og:image`, `og:image:width/height/type`, `og:image:alt`, `twitter:image` e `twitter:image:alt` corretos.
- No mobile, o `shareEvent` tenta enviar o JPEG como arquivo via Web Share API (Level 2); se o aparelho não aceitar, compartilha o link com `?v=<VITE_SHARE_VERSION>` para furar o cache de preview.
- O deploy define `VITE_SHARE_VERSION` com um identificador único da execução (`github.run_id`). WhatsApp/Facebook/X cacheiam por URL; para links já compartilhados, use uma URL nova ou o Facebook Sharing Debugger.
- Ao mudar o desenho do card, suba `SHARE_TEMPLATE_VERSION` em `scripts/lib/share-theme.mjs` e rode `npm run share:static-og`.

---

## 📸 Carrosséis de Instagram

- Execução manual: `npm run carousel:weekend` usa a próxima sexta-feira em Maceió e grava em `out/instagram/<sexta>/`.
- Execução manual: `npm run carousel:today` usa o dia corrente em Maceió e grava em `out/instagram/hoje/<data>/`.
- `npm run carousel:weekend -- --preview` e `npm run carousel:today -- --preview` geram capa, contra capa e três eventos para revisão.
- Limite de 10 slides: capa + um evento por categoria (o mais antigo de cada) + CTA com QR.
- A legenda lista todos os eventos da janela; os demais continuam fora dos slides.
- `out/` e `output/` são ignorados pelo Git; os scripts não enviam nada ao repositório.
- Guias: [`docs/WEEKEND_CAROUSEL.md`](docs/WEEKEND_CAROUSEL.md) e [`docs/TODAY_CAROUSEL.md`](docs/TODAY_CAROUSEL.md).

---

## 🔎 SEO

- A home é pré-renderizada com os próximos eventos e links internos.
- Cada evento tem página estática em `/evento/<slug>/` com canonical, OG e JSON-LD `Event`.
- Landing pages estáticas: `/eventos/`, `/eventos-hoje/`, `/eventos/fim-de-semana/`, `/eventos/proximos-7-dias/`, `/categorias/<slug>/` e `/locais/<slug>/`.
- Eventos passados saem do sitemap e recebem `noindex`; eventos futuros entram com canonical e `Event`.
- O build valida SEO com `npm run verify:seo` e otimiza imagens com `npm run optimize:images`.
- Guias: [`docs/SEO_VALIDATION.md`](docs/SEO_VALIDATION.md), [`docs/SEO_POS_DEPLOY.md`](docs/SEO_POS_DEPLOY.md) e [`docs/SEO_PLAYBOOK.md`](docs/SEO_PLAYBOOK.md).

Próximos passos operacionais: verificar o site no Google Search Console e no Bing Webmaster Tools, enviar `https://agenda.maceio.br/sitemap.xml` e configurar IndexNow.

---

## 📦 Deploy

O deploy é automatizado via **GitHub Actions** para o **GitHub Pages**.

### Deploy Automático

Cada push na branch `main` dispara automaticamente:
1. Build do projeto com Vite
2. Deploy para GitHub Pages
3. Publicação no domínio personalizado

Os dados são atualizados por dois workflows separados:

- **Sync Instagram Profiles** — a cada 2 horas, lê a aba `Perfis` do Google Sheets e atualiza a lista de perfis monitorados (não altera o site).
- **Fetch Instagram Events** — a cada 6 horas, coleta posts via Apify, extrai eventos e imagens, recalcula os destaques do próximo fim de semana e commita o resultado. Como o commit usa `[skip ci]`, o deploy é disparado pela conclusão desse workflow.

O gate de Lighthouse roda localmente com:

```bash
npm run build
npm run lighthouse
```

### Configuração do Domínio

O site utiliza o domínio personalizado `agenda.maceio.br`. Para configurar:

1. **Registros DNS** (no provedor do domínio):
   ```
   Tipo A (apex):
   185.199.108.153
   185.199.109.153
   185.199.110.153
   185.199.111.153

   CNAME (www):
   www -> agenda.maceio.br
   ```

2. **GitHub Settings** (Settings > Pages):
   - Source: GitHub Actions
   - Custom domain: `agenda.maceio.br`
   - Enforce HTTPS: ✅ (já ativado)

   > O apex redireciona HTTP → HTTPS. O `www` ainda depende de certificado
   > cobrindo o subdomínio; a alternativa mais simples é Cloudflare com
   > redirect 301 `www` → apex.

---

## 💰 Monetização e conformidade (AdSense)

O projeto já inclui a infraestrutura de conformidade para o Google AdSense:

- **Consentimento (LGPD/UE):** banner com aceitar, recusar e preferências; o script do AdSense só é carregado após autorização de publicidade. O estado fica em `localStorage` (`agenda-consent-v1`) e pode ser revogado pelo rodapé ou por `/?cookies=preferences`.
- **Consent Mode:** os sinais do Google começam negados e são atualizados conforme a escolha do usuário.
- **Blocos de anúncio:** `AdSlot` só renderiza com client, slot e consentimento. Blocos manuais ficam fora de CTAs, 404 e estados vazios. O script do AdSense só é carregado quando um bloco é exibido em página com conteúdo. Se ativar Auto Ads, exclua `/404` e estados vazios nas configurações do AdSense.
- **Prévia local:** em `npm run dev`, os blocos mostram um placeholder com o layout real (largura, rótulo “Publicidade” e altura mínima) e **não carregam o script do AdSense**, evitando impressões inválidas em localhost. Em produção, o bloco real substitui o placeholder.
- **Páginas estáticas por evento:** o build gera `dist/evento/<slug>/index.html` com HTTP 200, título, description, canonical, Open Graph e JSON-LD `Event` próprios.
- **Sitemap dinâmico:** inclui home, eventos e páginas institucionais.
- **`ads.txt`:** gerado automaticamente no build quando `VITE_ADSENSE_CLIENT` está configurado.

### Configuração

1. Copie `.env.example` para `.env.local` (ou configure as variáveis no GitHub Actions).
2. Preencha:
   ```env
   VITE_ADSENSE_CLIENT=ca-pub-0000000000000000
   VITE_ADSENSE_SLOT_HOME=0000000000
   VITE_ADSENSE_SLOT_DETAIL=0000000000
   SITE_URL=https://agenda.maceio.br
   ```
3. No AdSense, cadastre o site e conclua a verificação de propriedade. A meta `google-adsense-account` é injetada automaticamente no `<head>` quando `VITE_ADSENSE_CLIENT` está definido.
4. Crie os blocos de anúncio no AdSense e use os IDs em `VITE_ADSENSE_SLOT_HOME` e `VITE_ADSENSE_SLOT_DETAIL`.
5. Ative a mensagem de consentimento (CMP certificada) em **Privacidade e mensagens** no AdSense para tráfego do EEE/Reino Unido/Suíça.
6. Rode `npm run build` e confirme:
   - `dist/ads.txt` com a linha `google.com, pub-…, DIRECT, f08c47fec0942fa0`;
   - `dist/sitemap.xml` com as URLs de evento;
   - `dist/evento/<slug>/index.html` com meta tags próprias.

> Sem `VITE_ADSENSE_CLIENT`, o site funciona normalmente, sem anúncios e sem `ads.txt`. O build apenas emite um aviso.

> **Importante:** crie as caixas de e-mail `contato@agenda.maceio.br`, `privacidade@agenda.maceio.br` e `conteudo@agenda.maceio.br` (ou ajuste os endereços nas páginas `public/about.html`, `public/contact.html`, `public/terms.html` e `public/privacy-policy.html`). A LGPD e as políticas do AdSense exigem um canal real de contato e de direitos do titular.

### Coleta de feedback

O site tem dois pontos de entrada para sugestões e reclamações:

- **Botão persistente “Feedback”**, disponível após a decisão de cookies, e link **“Enviar sugestão”** no rodapé.
- **Convite proativo**, exibido após ~1s; reaparece nas visitas até o usuário dispensar (30 dias) ou abrir o formulário (90 dias).

Os dois abrem um modal acessível com o Google Forms incorporado. O iframe só é carregado quando o modal abre, evitando requisições ao Google antes da ação do usuário.

Configure a URL de incorporação em `VITE_FEEDBACK_FORM_URL` (termina com `?embedded=true`). Sem a variável, o site usa o formulário padrão de **Sugestões e reclamações**. O estado do convite fica em `localStorage` (`agenda-feedback-v1`) e pode ser limpo pelo usuário no navegador.

### Conteúdo e direitos autorais

- A curadoria própria fica em `src/data/editorial-notes.json` (campo `editorial`).
- Títulos revisados manualmente ficam em `src/data/editorial-titles.json` e vencem o texto extraído do Instagram.
- Eventos duplicados ou fora do escopo podem ser ocultados em `src/data/hidden-event-ids.json` (o pipeline não os remove do JSON de origem, mas eles não entram na aplicação nem nas páginas estáticas).
- Textos e imagens de origem pública são creditados e linkados; pedidos de correção/remoção devem ser feitos para `conteudo@agenda.maceio.br`.
- Antes de publicar novos eventos do Instagram, revise títulos e descrições e garanta autorização de uso das imagens.
- Eventos de bares e conteúdo relacionado a álcool podem receber menos anúncios devido às restrições do Google para publishers. Isso não é uma violação, mas limita a monetização dessas páginas.

---

## 📁 Estrutura do Projeto

```
agenda.maceio.br/
├── .github/
│   └── workflows/
│       ├── sync-profiles.yml    # Atualiza perfis do Google Sheets
│       ├── fetch-instagram.yml  # Coleta eventos via Apify
│       └── deploy.yml           # Build e deploy no GitHub Pages
├── docs/                  # SEO, operação e integrações
├── public/
│   ├── CNAME              # Domínio personalizado
│   ├── 404.html           # Not found (HTTP 404 + noindex)
│   └── logo.svg           # Logo do site
├── scripts/
│   ├── generate-static-pages.mjs  # Home, eventos, landing pages, sitemap
│   ├── optimize-images.mjs        # Compressão das imagens no dist
│   └── verify-seo.mjs             # Gate de SEO do build
├── src/
│   ├── components/        # Componentes React
│   ├── data/              # Eventos, curadoria e landing pages
│   ├── hooks/             # Hooks customizados
│   ├── pages/             # Páginas da aplicação
│   ├── types/             # Tipos TypeScript
│   └── utils/             # Funções utilitárias
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Sinta-se à vontade para:

1. Fazer um Fork do projeto
2. Criar uma branch para sua feature (`git checkout -b feature/nova-feature`)
3. Commit suas mudanças (`git commit -m 'feat: adiciona nova feature'`)
4. Push para a branch (`git push origin feature/nova-feature`)
5. Abrir um Pull Request

---

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

---

## 📧 Contato

Feito com ♥ para a comunidade maceioense.

**Agenda Maceió** - Conectando você aos melhores eventos da cidade.
