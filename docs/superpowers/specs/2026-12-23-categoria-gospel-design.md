# Categoria Gospel: desenho

Data: 23/12/2026. Status: aprovado pelo Marcelo.

## Context

A agenda não tem categoria gospel, regra de detecção nem perfil monitorado dedicado ao tema. Dos eventos atuais na `main`, nenhum é gospel. A cena existe: a imprensa local noticiou Massayó Gospel (FMAC, 28/11/2026), Luau com Cristo (31/01/2026), 50 anos da RCC (outubro) e Conferência Ecoar (novembro).

**Resultado esperado:** eventos cristãos abertos ao público entram na agenda com filtro e página próprios, vindos de perfis validados pelo Marcelo.

**Decidido pelo Marcelo**
- Uma categoria "Gospel", que cobre música cristã evangélica e católica.
- Entram shows, festivais, noites de louvor, congressos, conferências, Marcha para Jesus e luaus. Cultos e missas de rotina ficam fora.
- **O local define a categoria:** evento dentro de igreja é Gospel, seja qual for o formato ou ritmo.

**Consequência a conferir:** a regra do local vence também Natal. Cantata ou concerto de Natal **dentro de igreja** passa a ser Gospel; fora de igreja, continua Natal.

**Propostas minhas, abertas a correção**
- Gospel vence ritmo e formato ("samba gospel", "festival gospel" → Gospel). Fora de igreja, tema natalino forte continua Natal.
- Sem extensão de madrugada, então `MADRUGADA_CATEGORIES` não muda.
- Perfis seguem o fluxo de dezembro: lista, validação perfil a perfil e só então planilha.

## Abordagens

| Abordagem | Avaliação |
| --- | --- |
| **Categoria de topo `GOSPEL` (recomendada)** | Mesmo padrão de Natal (commit `2a1d35a`): chip, página, SEO e card de graça |
| Só perfis novos, sem categoria | Eventos cairiam em Show/Festival e continuariam difíceis de achar |
| Rótulo da nova taxonomia | `taxonomy.json` ainda não existe no código; bloquearia a entrega |

## Parte 1: categoria (código)

Branch nova `feat/categoria-gospel` a partir de `origin/main` atualizada, em worktree. A branch atual está 28 commits atrás e tem arquivos não versionados, que não serão tocados. Antes do código, registrar este desenho em `docs/superpowers/specs/2026-12-23-categoria-gospel-design.md`. Testes primeiro.

1. **Registro da categoria**, repetindo o que Natal fez:
   - `src/types/event.ts`: enum e `CATEGORY_CONFIG` (label "Gospel", cor `sky`, ainda livre, contraste AA, ícone).
   - `scripts/lib/events.mjs` (`CATEGORY_LABELS`) e `scripts/lib/share-theme.mjs` (mesma cor).
   - `src/data/landing-pages.json`: `/categorias/gospel/`, com texto citando música evangélica e católica. Filtro, rodapé, rota e página estática leem desses registros.
   - `VALID_CATEGORIES` em `event-extractor.js` e `curated-posts.js`, com aliases `LOUVOR`, `WORSHIP` e `MUSICACRISTA`.
2. **Detecção** em `scripts/lib/caption-parser.js`, `detectCategory`: novo `isGospelEvent`, logo depois de `isNatalEvent`.
   - Sinais fortes: gospel, worship, noite/tarde de louvor, louvor e adoração, música cristã/católica, marcha para Jesus, luau com Cristo; ou congresso/conferência/festival/show/encontro perto de cristão, evangélico, católico, carismático.
   - Não bastam no texto: "louvor" solto, nome de santo, "Deus" em legenda de bar, ou "igreja" só citada de passagem.
   - **Regra do local, com prioridade sobre tudo:** novo `isChurchLocation(location)` em `scripts/lib/`, aplicado ao local já resolvido em `parseCaption` e em `normalizeEvent` (Gemini). Reconhece local cujo nome começa por igreja, paróquia, catedral, capela, santuário, basílica, matriz ou templo, e "Assembleia de Deus". Ao virar `GOSPEL`, `danceStyles` e `danceFormat` ficam vazios.
   - Não é igreja por dentro: "Praça da Igreja", "Rua da Matriz", "em frente à igreja". O endereço não é analisado.
   - Categoria preenchida à mão (aba `Posts`, `category-overrides.json`) continua valendo.
3. **Rotina religiosa fora**, também no parser: "culto", "missa", "novena", "escola dominical", "célula" ou "grupo de oração", sem sinal forte de show ou grande encontro, retornam sem evento e sem Gemini (mesmo formato de `commerce-post`, motivo `routine-worship`).
   - A regra vale **só para perfis com categoria `GOSPEL`**, para não descartar eventos de outros perfis.
   - Exceção: celebração natalina (`isNatalEvent`, ex.: missa do galo) não é rotina. Entra como Gospel na igreja e como Natal fora dela.
4. **Gemini** (`buildPrompt`, regra 9 e regra 4): quando usar `GOSPEL` e o que ignorar, com os mesmos critérios, incluindo "evento dentro de igreja é sempre GOSPEL".
5. **Perfis novos** em `scripts/lib/profile-sync.js` (`CATEGORY_RULES`): gospel, worship, igreja, church, ministério de louvor, comunidade católica → `GOSPEL`. A regra vem antes de Festival e das genéricas. "Ministério" sozinho não conta (órgão público).
   - `GOSPEL` não entra em `CULTURAL_CATEGORIES`, o que manteria todo carrossel de igreja no Gemini.
6. **Documentação:** `docs/APIFY_SETUP.md` e `docs/INSTAGRAM_SCRAPING_PLAN.md`.

**Testes** (arquivos existentes, sem mudar o manifesto): `test-caption-parser.mjs` (positivos, falsos positivos, evento em igreja sempre Gospel, inclusive samba e Natal, Praça da Igreja não, Natal fora de igreja, rotina descartada só em perfil gospel), `test-event-extractor` ou equivalente da suíte `fetch` (regra do local no caminho do Gemini), `test-curated-posts.mjs`, `test-profile-sync.mjs` e `e2e/mobile.spec.ts` (chip "Gospel", como o de Natal).

## Parte 2: mapeamento de perfis (pesquisa, sem Apify)

Entrega: `docs/PERFIS_GOSPEL_2026-12.md`, no formato de `docs/PERFIS_MAPEADOS_2026-12.md` ("Incluir?", recomendação, perfil, o que é, último post, evento visto).

1. **Pontos de partida, ainda não conferidos no Instagram:**

   | Pista | Situação |
   | --- | --- |
   | `@pibmaceio` | Citado na página da Conferência Ecoar |
   | `@vempracristomcz` | Citado pela imprensa em 2024 |
   | Luau com Cristo / Ministério Tronos | Falta achar o perfil |
   | RCC Maceió, Convenção Batista Alagoana | Falta achar o perfil |
   | DD Junior, Ungidos 4, Ministério Ello | Atrações do Massayó Gospel; falta achar o perfil |
   | `@fmacmaceio`, `@semcemaceio` | Já monitorados; a Parte 1 passa a classificar os eventos gospel deles |

2. **Ampliar** por grupo: igrejas com agenda aberta, produtoras, festivais, ministérios e artistas locais, comunidades católicas, Arquidiocese, bilheterias. Parar quando novas buscas só repetirem nomes.
3. **Conferir cada perfil no Chrome**, só leitura. O que não der para ver fica como "não conferido".
4. **Recomendo quando:** é de Maceió ou região, público, postou nos últimos 60 dias e divulga evento aberto com data. Perfil só de culto vai para "não recomendados". Artista de fora com data aqui vai para a aba `Posts`.
5. **Parada obrigatória:** o Marcelo valida a lista.
6. **Inclusão**, só dos aprovados e só **depois do deploy da Parte 1**, no fim da aba `Perfis`:
   - Conferir o uso da Apify antes; parar em 80% do limite mensal. Em 22/12 eram US$ 8,04 de US$ 19,00, com ciclo até 11/01/2027.
   - Há 120 perfis na `main` para um teto de 250 no código, e os 72 aprovados ontem ainda estão entrando, 10 por rodada. Conferir também se a variável `MAX_PROFILES` do repositório não impõe um teto menor.
   - Depois da sincronização, conferir se cada perfil entrou como `GOSPEL`.

## Ordem

As partes são independentes até a inclusão: código → PR → validação da lista → merge e deploy → planilha. Merge e escrita na planilha dependem do ok do Marcelo.

## Verificação

- `npm run test:fetch`, `test:sync` e `test:parity` durante o trabalho; `npm run validate` verde no fim.
- `npm run test:e2e`, `npm run verify:seo` e `npm run verify:share`.
- Abrir `/categorias/gospel/` em 320 px, claro e escuro, na SPA e no HTML de `dist/`, inclusive o estado sem eventos.
- Reclassificar os eventos atuais e comparar antes/depois: só mudam os de igreja ou com sinal gospel. Caso conhecido: concerto de 16/12 na Igreja Nossa Senhora Mãe do Povo (hoje Show) deve dar Gospel.
- Após a primeira coleta com perfis novos: revisar eventos gospel, categoria e ausência de cultos de rotina.

## Fora do escopo

Migrar para a nova taxonomia, filtro separado para católico/evangélico, guia editorial gospel e recuperar eventos passados.
