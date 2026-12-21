# Painel administrativo local

Painel para **corrigir eventos** e **cadastrar campanhas patrocinadas** sem editar
JSON à mão. Na versão inicial não há banco de dados: o painel lê e grava os JSONs
de `src/data/` do seu checkout. Commit, push e PR continuam manuais.

```bash
npm ci          # uma vez: raiz + workspaces, inclusive scripts/admin
npm run admin   # abre em http://127.0.0.1:4317
```

Fluxo de trabalho:

```bash
git status               # comece com a árvore limpa
npm run admin            # corrija eventos e/ou edite campanhas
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
| Sem rede, shell, git ou segredos | O servidor (`scripts/admin/server/`) só usa `fs`. Não chama `fetch`, `child_process` nem git, não lê `.env*` e só importa `scripts/lib/{events,local-events,sponsorship}.mjs` |
| Grava só na allowlist | `MUTABLE_FILES` em `scripts/admin/server/repo.mjs`: 9 JSONs de curadoria. `instagram-events.json` e `sponsor-insights.json` são somente leitura |
| Fora do build e do deploy | Workspace separado (`@agenda/admin`), sem script de `build`/`preview`. O `vite build` do site não o inclui e o deploy não o instala. Só o `validate.yml` instala o workspace (via `npm ci`), para typecheck e testes; nenhum workflow sobe o painel |
| Não roda em CI | `vite.config.mjs` aborta se `CI` ou `GITHUB_ACTIONS` estiver definido |
| Sem login | De propósito: quem acessa sua máquina já acessa o repositório. Hospedar o painel exigiria autenticação e está fora do escopo |

`scripts/tests/admin/test-admin-isolation.mjs` e `test-api-admin.mjs` verificam
essas garantias a cada `npm test`.

## Eventos

A lista parte de **todos** os eventos de `src/data/instagram-events.json`, incluindo
ocultos, fora de Maceió, duplicados e passados. A busca cobre título, local,
endereço, perfil, slug e id. Filtros: Próximos, Todos, Corrigidos, Ocultos, Fora de
Maceió, Duplicados, Passados, Na agenda, Destaques e Patrocinados.

| Campo no editor | Arquivo |
| --- | --- |
| Local, endereço, data, horário, link do ingresso | `event-overrides.json` |
| Título editorial | `editorial-titles.json` |
| Descrição editorial | `editorial-descriptions.json` |
| Nota editorial interna | `editorial-notes.json` |
| Categoria | `category-overrides.json` |
| Estilo e formato de dança (só com categoria Dança) | `dance-style-overrides.json` |
| Destaque manual | `featured-event-ids.json` |
| Ocultar/reexibir | `hidden-event-ids.json` |

Regras:

- Nada é gravado até **Salvar alterações**. Enquanto você edita, a prévia lateral
  roda o `buildEvents` real num diretório temporário e mostra como o evento fica e
  quais arquivos mudam.
- Um valor igual ao original remove a chave do override. Cada campo tem **Usar
  original**, e **Restaurar tudo** volta o formulário inteiro.
- Data e hora são gravadas em par (`date` + `time`, inclusive `time: null`).
- A curadoria segue a regra do `buildEvents`: vale o id atual ou um id absorvido
  pelo dedupe (`mergedIds`). Ao editar um campo, a chave migra para o id atual. Os
  outros campos ficam onde estão.
- Um evento de campanha **agendada ou ativa** não pode sair da agenda (ocultado,
  fora de Maceió ou absorvido pelo dedupe). Para isso, remova-o primeiro da campanha.
- Categorias vêm de `CATEGORY_LABELS` (`scripts/lib/events.mjs`). Estilos vêm de
  `dance-styles.json`, e formatos, de `DanceFormat` (`src/types/event.ts`).

## Campanhas patrocinadas

CRUD de `src/data/sponsored-campaigns.json` (formato em `docs/PATROCINIOS.md`, §2.3).

- **Validação idêntica ao `test:app`:** o painel usa `validateCampaigns`
  (`scripts/lib/sponsorship.mjs`). Se o painel aceitou, o teste aceita. Só erros
  novos bloqueiam: um problema antigo em outra campanha (por exemplo, um evento que
  saiu da coleta) aparece em destaque, mas não impede editar as demais.
- **Id:** sugerido a partir do patrocinador e do mês de início
  (`marca-x-2027-01`). Depois de criado, não muda mais, porque está nos links
  `utm_campaign` já divulgados.
- **Eventos:** escolhidos por busca (título, local, slug ou id), o que substitui o
  comando do §2.2 de `PATROCINIOS.md`.
- **Status:** Agendada, Ativa ou Encerrada, calculado em `America/Maceio`.
- **Links e relatório:** cada campanha mostra, para copiar, os comandos
  `npm run sponsor:links -- --campaign <id>` e `npm run sponsor:report -- --campaign <id>`.
  O painel não os executa, porque dependem de GA4 e Instagram.

## Gravação

- Atômica (arquivo temporário + `rename`). Só os arquivos cujo conteúdo mudou são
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
| `POST` | `/api/events/:id/simulate` | Simula o estado desejado sem gravar |
| `PUT` | `/api/events/:id` | Grava (`{ version, event }`) |
| `GET` | `/api/campaigns` | Campanhas com status e eventos, erros atuais, `version` |
| `POST` | `/api/campaigns` | Cria (`{ version, campaign }`) |
| `PUT` / `DELETE` | `/api/campaigns/:id` | Edita / exclui (`{ version, … }`) |

## Estrutura

```text
scripts/admin/
├── package.json          # workspace @agenda/admin (só `dev` e `typecheck`)
├── vite.config.mjs       # Vite em 127.0.0.1 + middleware /api; aborta em CI
├── server/               # Node (.mjs), só fs
│   ├── api.mjs           # roteador, Host/Origin/Content-Type, limite de corpo
│   ├── events.mjs        # lista, editor e simulação sobre lib/events.mjs
│   ├── campaigns.mjs     # CRUD sobre lib/sponsorship.mjs
│   ├── repo.mjs          # allowlist, hash de versão, escrita atômica com diff mínimo
│   └── http-error.mjs
└── src/                  # SPA React 19 + TS + Tailwind 4 + React Router 7
    ├── components/       # Dialog, ConfirmDialog, Badge, CampaignDialog
    └── pages/            # EventsPage, EventEditorPage, CampaignsPage
```

## Testes

`npm run test:admin` (suíte `admin` em `scripts/test-suites.json`) usa fixtures em
diretório temporário e nunca toca nos dados reais. `npm run admin:typecheck` faz
parte do `npm run validate`.
