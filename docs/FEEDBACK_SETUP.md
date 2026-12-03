# 💬 Configuração da coleta de feedback

O site usa um **Google Forms** incorporado para receber sugestões e reclamações. Há três entradas para o mesmo formulário:

- botão flutuante **Feedback** (aparece depois da decisão de cookies);
- convite proativo na tela, exibido após ~40s e no máximo uma vez a cada 30 dias;
- link **“Enviar sugestão”** no rodapé.

O modal só monta o `iframe` quando é aberto. Nenhuma requisição ao Google acontece antes da ação do usuário.

## 1. Criar ou escolher o formulário

1. Abra o [Google Forms](https://forms.google.com/) e crie um formulário (por exemplo, **Sugestões e reclamações**).
2. Adicione as perguntas desejadas. Evite pedir dados sensíveis ou senhas.
3. Em **Respostas**, mantenha a planilha/relatório do Google para acompanhar os envios.
4. Em **Configurações**, deixe o formulário público (sem exigir login) para que o embed funcione para visitantes.

## 2. Obter a URL de incorporação

No formulário, use **Enviar > Incorporar** e copie a URL que termina com `?embedded=true`, no formato:

```text
https://docs.google.com/forms/d/e/<ID>/viewform?embedded=true
```

O link curto `https://forms.gle/...` serve para abrir em nova aba, mas **não** é ideal para o `iframe`.

## 3. Configurar o site

Crie/edite o `.env` com:

```bash
VITE_FEEDBACK_FORM_URL=https://docs.google.com/forms/d/e/<ID>/viewform?embedded=true
```

Sem a variável, o site usa o formulário padrão de sugestões e reclamações. O valor é lido em tempo de build; rode `npm run build` novamente após alterar.

## 4. Comportamento do convite

O estado fica em `localStorage`, na chave `agenda-feedback-v1`:

| Campo | Significado |
|-------|-------------|
| `shownAt` | última vez em que o convite foi exibido |
| `dismissedAt` | último “Agora não” |
| `openedAt` | última abertura do modal |

Regras atuais:

- o convite espera ~1s **a partir da visita** e só aparece depois da decisão de cookies;
- se a decisão de cookies vier depois do atraso, o convite aparece assim que a escolha for salva;
- não aparece com o banner ou as preferências de cookies abertos;
- enquanto não for dispensado nem aberto, o convite reaparece nas próximas visitas;
- “Agora não” pausa o convite por 30 dias;
- abrir o modal pausa o convite por 90 dias;
- o botão flutuante continua disponível mesmo com o convite pausado;
- limpar os dados do site no navegador reinicia o ciclo.

Para testar o primeiro acesso novamente, remova `agenda-feedback-v1` no DevTools
(**Application > Local Storage**) e recarregue. Se quiser rever também o banner
de cookies, remova `agenda-consent-v1`.

## 5. Acessibilidade

- O modal usa `role="dialog"`, `aria-modal`, foco inicial no botão de fechar e retorno de foco ao elemento de origem.
- Tab/Shift+Tab ficam presos no diálogo; `Escape` fecha; o fundo recebe `inert` e o scroll é bloqueado.
- O formulário é um `iframe` cross-origin: `Escape` dentro dele não chega ao site. Por isso o botão **X** fica no cabeçalho do modal, sempre acessível, e o `Escape` funciona quando o foco está fora do formulário.
- O convite não usa `role="alert"` e não rouba o foco.

## 6. Testes

```bash
npx playwright test e2e/feedback.spec.ts
```

Os testes cobrem: abertura pelo convite, carregamento tardio do iframe, botão flutuante, link do rodapé, retorno de foco, dispensa por 30 dias, não repetição após abrir e ausência do convite sem consentimento.

Os testes existentes em `e2e/mobile.spec.ts` suprimem o convite via `localStorage` para não interferir nos testes de layout.

## 7. Privacidade

O formulário é hospedado pelo Google. A Política de Privacidade (`public/privacy-policy.html`) descreve o tratamento, a base legal e o contato. Ao mudar perguntas ou finalidade, revise também esse texto e o prazo de retenção das respostas.
