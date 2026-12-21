# Painel administrativo local

Painel para **corrigir e patrocinar eventos** na mesma tela, sem editar JSON à mão. Na versão inicial não há banco de dados: o painel lê e grava os JSONs
de `src/data/` do seu checkout. Commit, push e PR continuam manuais.

```bash
npm ci          # uma vez: raiz + workspaces, inclusive scripts/admin
npm run admin   # abre em http://127.0.0.1:4317
```

Fluxo de trabalho:

```bash
git status               # comece com a árvore limpa
npm run admin            # corrija e/ou patrocine eventos
git diff src/data/       # revise exatamente o que mudou
npm run validate         # lint + admin:typecheck + testes + build
# commit / push / PR manualmente
```

## Só local, sem acesso à produção

O painel é uma ferramenta de desenvolvimento, como o `npm run dev`. Não existe
caminho dele até o site publicado, o GitHub, o Google Sheets, o Instagram ou o GA4.
Para algo chegar ao site, você precisa commitar, abrir PR e passar pelo deploy.

| Garantia | Como é imposta |
| --- | --- |
| Escuta só na sua máquina | Vite em `127.0.0.1:4317` com `strictPort`. Outros aparelhos da rede não conseguem abrir. No Windows, use `http://127.0.0.1:4317` (o WSL encaminha o localhost) |
| Recusa acesso que não seja local | A API `/api` responde 403 a `Host` fora de `127.0.0.1`/`localhost` (bloqueia DNS rebinding) e a `Origin` de outro site. Toda escrita exige `Content-Type: application/json` (415), e sem CORS um site aberto no navegador não consegue gravar |
| Sem rede, shell, git ou segredos | O servidor (`scripts/admin/server/`) só usa `fs`. Não chama `fetch`, `child_process` nem git, não lê `.env*` e só importa `scripts/lib/{events,highlights,local-events,sponsorship}.mjs` |
| Grava só na allowlist | `MUTABLE_FILES` em `scripts/admin/server/repo.mjs`: 9 JSONs de curadoria. `instagram-events.json`, `sponsor-insights.json` e as miniaturas de `public/images/instagram/` são somente leitura |
| Fora do build e do deploy | Workspace separado (`@agenda/admin`), sem script de `build`/`preview`. O `vite build` do site não o inclui e o deploy não o instala. Só o `validate.yml` instala o workspace (via `npm ci`), para typecheck e testes; nenhum workflow sobe o painel |
| Não roda em CI | `vite.config.mjs` aborta se `CI` ou `GITHUB_ACTIONS` estiver definido |
| Sem login | De propósito: quem acessa sua máquina já acessa o repositório. Hospedar o painel exigiria autenticação e está fora do escopo |

`scripts/tests/admin/test-admin-isolation.mjs` e `test-api-admin.mjs` verificam
essas garantias a cada `npm test`.

## A tela

O painel é feito para desktop. A lista fica à esquerda, agrupada por dia, e o evento
abre no centro. A partir de 1280 px de largura, a imagem e o texto do post ficam à
direita, para conferir sem abrir o Instagram; abaixo disso, em **Post original**.
Busca, situação e página ficam na URL, então sobrevivem à troca de evento e ao
recarregar. As setas ↑/↓ andam pela lista, e ←/→, pelas abas.

A lista parte de **todos** os eventos de `src/data/instagram-events.json`, incluindo
ocultos, fora de Maceió, duplicados e passados. A busca cobre título, local,
endereço, perfil, slug e id.

**Detalhes técnicos**, no cabeçalho do evento, vem aberto: página do evento no site e
perfil do Instagram (links em nova aba), id e **Restaurar dados da coleta**. O link da
página usa o título e a data gravados; se a correção ainda não foi publicada, ele só
abre depois do deploy.

O cabeçalho diz **onde o evento aparece na home**, já contando o que você ainda não
salvou, ou por que não aparece no site:

- **Lista:** a home abre nos próximos 7 dias. Depois disso, o evento só aparece com
  outro filtro de data; o cabeçalho mostra o dia em que entra na lista padrão.
- **Carrossel:** só eventos de sexta a domingo do fim de semana em curso, até 8.
  Evento de segunda a quinta nunca entra, nem patrocinado.

As abas:

| Aba | Conteúdo |
| --- | --- |
| Evento | Título, data, horário, local, endereço, categoria, ingresso, estilo de dança, descrição, Curadoria Agenda Maceió (**pública**), destaque manual e ocultar |
| Patrocínio | Campanhas do evento |

Um único **Salvar** grava as correções e o patrocínio juntos. Se um lado for
inválido, nada é gravado, e a tela abre a aba do primeiro campo com erro.

## Eventos

| Campo no editor | Arquivo |
| --- | --- |
| Local, endereço, data, horário, link do ingresso | `event-overrides.json` |
| Título editorial | `editorial-titles.json` |
| Descrição editorial | `editorial-descriptions.json` |
| Curadoria Agenda Maceió: **pública**, sai na página do evento e na descrição para buscadores | `editorial-notes.json` |
| Categoria | `category-overrides.json` |
| Estilo e formato de dança (só com categoria Dança) | `dance-style-overrides.json` |
| Destaque manual | `featured-event-ids.json` |
| Ocultar/reexibir | `hidden-event-ids.json` |

Regras:

- Nada é gravado até **Salvar**. Enquanto você edita, o painel roda o `buildEvents`
  real num diretório temporário; o resultado e os arquivos que mudam ficam em
  **O que será gravado**.
- Um valor igual ao original remove a chave do override. O campo que difere da
  coleta mostra **Usar original**.
- **Ano suspeito:** se a data é mais de 30 dias anterior ao post (o limite de
  `resolveYear` em `scripts/lib/caption-parser.js`), o painel oferece o mesmo dia no
  ano provável. A data do post vem do nome da miniatura.
- Data e hora são gravadas em par (`date` + `time`, inclusive `time: null`).
- A curadoria segue a regra do `buildEvents`: vale o id atual ou um id absorvido
  pelo dedupe (`mergedIds`). Ao editar um campo, a chave migra para o id atual. Os
  outros campos ficam onde estão.
- Um evento de campanha **agendada ou ativa** não pode sair da agenda (ocultado,
  fora de Maceió ou absorvido pelo dedupe). Retire-o da campanha no mesmo Salvar.
- Categorias vêm de `CATEGORY_LABELS` (`scripts/lib/events.mjs`). Estilos vêm de
  `dance-styles.json`, e formatos, de `DanceFormat` (`src/types/event.ts`).

## Para revisar

O filtro **Para revisar** junta os eventos com algo que a coleta costuma errar e mostra
o motivo em cada linha (regras em `scripts/admin/server/review.mjs`):

| Motivo | Regra |
| --- | --- |
| Ano suspeito | Data mais de 30 dias anterior ao post. É o único motivo que traz evento passado |
| Título ruim | Vazio, começa em minúscula, tem mais de 70 caracteres ou contém `!!` |
| Endereço genérico | Vazio ou só com a cidade (`Maceió - AL`) |

Falta de horário aparece na linha, mas não põe o evento na fila. **Salvar e ir para o
próximo** segue a ordem da lista; sem alterações, o botão vira **Pular**. Não existe
“marcar como revisado”: um evento que não dá para melhorar continua na fila.

## Patrocínio

A aba grava `src/data/sponsored-campaigns.json` (formato em `docs/PATROCINIOS.md`,
§2.3). Dá para patrocinar o evento, incluí-lo em uma campanha existente, editar,
retirar o evento e excluir a campanha; **uma mudança de campanha por Salvar**.

- **Validação idêntica ao `test:app`:** o painel usa `validateCampaigns`
  (`scripts/lib/sponsorship.mjs`). Só erros novos bloqueiam: um problema antigo em
  outra campanha aparece no filtro **Patrocinados**, mas não impede salvar.
- **Id:** sugerido a partir do patrocinador e do mês de início (`marca-x-2027-01`).
  Depois de criado não muda, porque está nos links já divulgados. Fica em **Opções
  avançadas**, com os outros eventos, as mídias do Instagram e os slugs extras.
- **Campanha com vários eventos:** a aba lista os outros, com link, e diz quais já
  passaram. A busca para acrescentar mostra só os futuros, salvo
  **Incluir encerrados**. Retirar o último evento pede confirmação, porque exclui a
  campanha.
- **Data passada:** patrocinar um evento encerrado gera aviso, mas não bloqueia,
  porque registrar campanha retroativa é legítimo.
- **Destaque no site:** se a peça está marcada e o evento fica fora do carrossel, a aba
  avisa. O selo continua no card e na página do evento.
- **Selo:** o site mostra **Patrocinado** enquanto a campanha existir no JSON, mesmo
  fora de início/fim. O período vale para o relatório.
- **Sem evento na coleta:** campanha cujos eventos saíram da coleta aparece no fim do
  filtro **Patrocinados**, com excluir. Essa exclusão é gravada na hora.
- **Links e relatório:** os comandos `sponsor:links` e `sponsor:report` são só para
  copiar. O painel não os executa, porque dependem de GA4 e Instagram.

## Gravação

- Arquivo temporário + `rename`; todos os temporários ficam prontos antes do primeiro
  `rename`. Só os arquivos cujo conteúdo mudou são
  gravados.
- **Diff mínimo:** arquivos com layout próprio (`category-overrides.json` com grupos
  separados por linha em branco e `dance-style-overrides.json` com uma entrada por
  linha) mantêm o layout, e só as linhas alteradas mudam. Os demais usam
  `JSON.stringify(…, null, 2)`, que é o formato atual deles.
- **Conflito:** cada leitura devolve um hash (`version`) dos arquivos graváveis. Se
  algo mudou no disco desde então (outro editor, `git checkout`, coleta), a gravação
  volta 409 e a tela oferece recarregar.

## API local

| Método | Rota | Uso |
| --- | --- | --- |
| `GET` | `/api/taxonomy` | Categorias, estilos e formatos de dança |
| `GET` | `/api/events?q=&filter=&page=&pageSize=` | Lista paginada e contadores |
| `GET` | `/api/events/:id` | Detalhe, original, atual, campanhas, `version` |
| `POST` | `/api/events/:id/simulate` | Simula `{ event, campaign? }` sem gravar |
| `PUT` | `/api/events/:id` | Grava `{ version, event, campaign? }` |
| `GET` | `/api/campaigns` | Campanhas com status e eventos, erros atuais, `version` |
| `DELETE` | `/api/campaigns/:id` | Exclui (`{ version }`); usada para campanha sem evento |
| `GET` | `/api/images/:arquivo` | Miniatura de `public/images/instagram/` |

`campaign` é uma mudança: `{ action: "create", campaign }`,
`{ action: "update", id, campaign }` ou `{ action: "attach" | "detach" | "delete", id }`.
Nas respostas, `warnings` bloqueiam a gravação e `notices` só avisam.

## Estrutura

```text
scripts/admin/
├── package.json          # workspace @agenda/admin (só `dev` e `typecheck`)
├── vite.config.mjs       # Vite em 127.0.0.1 + middleware /api; aborta em CI
├── server/               # Node (.mjs), só fs
│   ├── api.mjs           # roteador, Host/Origin/Content-Type, limite de corpo
│   ├── events.mjs        # lista, simulação e gravação de evento + campanha
│   ├── campaign-rules.mjs # aplica e valida mudança de campanha (puro)
│   ├── campaigns.mjs     # leitura das campanhas e exclusão avulsa
│   ├── repo.mjs          # allowlist, hash de versão, escrita atômica com diff mínimo
│   └── http-error.mjs
└── src/                  # SPA React 19 + TS + Tailwind 4 + React Router 7
    ├── components/       # EventList, Tabs, Field, Dialog, Badge…
    │   └── editor/       # cabeçalho, uma aba por arquivo, barra de salvar
    ├── hooks/            # useEventEditor: carga, simulação, salvar, conflito
    ├── eventForm.ts      # formulário ↔ dados enviados à API
    └── pages/            # EventsPage: lista + evento
```

## Testes

`npm run test:admin` (suíte `admin` em `scripts/test-suites.json`) usa fixtures em
diretório temporário e nunca toca nos dados reais. `npm run admin:typecheck` faz
parte do `npm run validate`.
