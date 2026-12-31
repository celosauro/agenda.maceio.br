# Banner do Tábua de Marés na home

**Objetivo:** divulgar <https://tabuademares.maceio.br/> para quem visita a
Agenda Maceió. Aprovado em 30/12/2026.

- **Posição:** só na home, logo abaixo do carrossel. Não aparece na busca, na
  visão de local nem em outras páginas.
- **Visual:** HTML/CSS (sem imagem), tons de azul-mar, claro e escuro, área
  inteira clicável. Sem rótulo "Publicidade": o site é do mesmo grupo.
- **Link:** nova aba, `rel="noopener"`, UTM
  `agenda-maceio / banner / divulgacao`, conteúdo `home`.
- **Consentimento:** é um link próprio, sem script de terceiros nem cookie;
  não depende do consentimento de publicidade, que continua valendo para o AdSense.
- **Medição:** `banner_view` (1× por sessão, ≥ 50% visível) e `banner_click`,
  separados de `view_promotion`/`select_promotion` para não entrar nos
  relatórios de patrocínio.
- **Duração:** sem data de término; sai removendo `<TideBanner />` da home.

## Alternativas consideradas

- **Posição:** depois da lista (mais discreto, pouco visto) ou também na página
  de evento. Escolhido: abaixo do carrossel.
- **Imagem pronta:** mais pesada e ilegível em telas pequenas.
- **Cadastro genérico de banners:** desnecessário para um único banner.
