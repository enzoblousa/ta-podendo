# Tá Podendo?

Bata na porta sem bater na porta.

Um PWA para quem trabalha em casa. Em vez de bater na porta do escritório ou gritar seu nome, a família abre o app, escolhe o motivo e aperta **Bater na porta**. Seu celular toca, você vê quem chamou e por quê, e responde com um toque. A resposta chega no celular de quem chamou.

## Por quê

Em home office, a família não tem como saber se você está numa reunião ou só lendo e-mail. Cada interrupção custa caro quando você está concentrado. E dizer "agora não" pela porta fechada também não é legal. O Tá Podendo? troca a batida por uma pergunta que você responde quando der.

## Como funciona

```mermaid
sequenceDiagram
    participant F as Familiar (Android)
    participant W as Worker (Cloudflare)
    participant D as Você (iPhone)
    F->>W: Bater na porta (motivo + texto opcional)
    W-->>D: Push: "Mãe bateu na porta"
    D->>W: Abre a chamada (Visto)
    W-->>F: Acompanhamento: Visto
    D->>W: Responde (Disponível, Ocupado, Daqui a 10/30 min ou mensagem)
    W-->>F: Push: "Enzo respondeu"
```

**Motivos:** Quero conversar, Passear com os cachorros, Comprar alguma coisa, Fazer um favor, Está disponível? e Urgente. Todos aceitam um texto curto opcional ("pão e leite").

**Respostas:** Estou disponível, Estou ocupado, Daqui a 10 min, Daqui a 30 min ou uma mensagem livre. As respostas rápidas também podem levar uma mensagem.

**Se você não responder:**

| Chamada | O que acontece |
| --- | --- |
| Normal | Um lembrete depois de 3 min. Sem resposta 3 min depois, quem chamou vê "não respondeu, provavelmente ocupado". |
| Urgente | Toca de novo a cada minuto, até 5 vezes. Depois disso, a mesma mensagem de "não respondeu". |

**Outras regras:**
- Se a mesma pessoa chamar de novo com uma chamada aberta, a nova substitui a antiga.
- Quem chamou pode cancelar com **Deixa, já resolvi**, e os lembretes param.
- O histórico guarda só as últimas 24 horas e se apaga sozinho.
- Não tem login. A família entra por um link com um código secreto e cada pessoa digita o próprio nome uma vez. Você entra por um link de dono, o único que recebe as chamadas.

## Arquitetura

Tudo roda no plano gratuito da Cloudflare, sem cartão.

```mermaid
flowchart LR
    A[App React PWA<br/>service worker] -- arquivos estáticos --> W
    A -- /api/* a cada 3–15 s<br/>com a tela visível --> W
    subgraph Cloudflare [Cloudflare, plano gratuito]
        W[Worker<br/>app + API + cron a cada minuto]
        DB[(D1<br/>famílias, aparelhos, chamadas)]
    end
    W --> DB
    W -- Web Push VAPID --> P[Serviços de push<br/>Apple / Google]
    P --> A
```

- **Um Worker só** serve o app (os arquivos estáticos não contam no limite de requisições), a API em `/api/*` e o cron de cada minuto (lembretes, "sem resposta" e limpeza de 24h).
- **D1** é o banco (SQLite). O esquema está em `migrations/`.
- **Web Push padrão (VAPID)**, enviado direto para os serviços da Apple e do Google com a [`@pushforge/builder`](https://github.com/draphy/pushforge), que usa a WebCrypto. Sem Firebase, sem intermediário. O service worker (`src/sw.ts`) monta a notificação. No iPhone, todo push precisa mostrar uma.
- **O app consulta a API** a cada 3 s quando tem chamada aberta, a cada 15 s quando não tem, e só com a tela visível. As notificações cobrem o resto.
- **Segurança:** toda operação confere o código da família, e as de dono conferem o código de dono. A API nunca devolve o id do aparelho de ninguém, então só quem chamou pode cancelar.
- **O domínio é compartilhado.** `shared/dominio.ts` tem os motivos, as respostas e as regras de lembrete, usados pelo app e pelo Worker.

```
src/                    app React (Vite + TypeScript)
  telas/                Entrada, BoasVindas, TelaFamilia, TelaDono
  components/           Placa (a plaquinha), Alerta, Ilustracao (desenhos), Historico…
  lib/                  api, push, identidade (localStorage), dados (consulta periódica)
  sw.ts                 service worker: cache offline + push
worker/src/             Worker: index (HTTP + cron), servico (regras), push (Web Push)
worker/test/            testes das regras do servidor sobre SQLite em memória
shared/                 domínio compartilhado
migrations/             esquema do D1
scripts/                vapid.mjs (chaves do push), codigos.mjs (links de acesso)
```

### Limites do plano gratuito

Folgados para uma família, mas é bom saber:
- 100 mil requisições por dia à API. Um aparelho com o app aberto o dia inteiro gastaria cerca de 6 mil.
- 10 ms de CPU por requisição e por execução do cron. Esperar o banco ou a rede não conta.
- D1: 5 milhões de linhas lidas e 100 mil escritas por dia, 500 MB por banco.

## Limitações do iPhone

O app é um PWA, não um app nativo. No iPhone isso traz limites:

- Precisa do **iOS 16.4 ou mais novo**, e o app tem que estar **na Tela de Início**. Pelo Safari comum, não chega notificação.
- O app instalado **não compartilha dados com o Safari**. Por isso, antes de instalar, copie seu link (o app mostra o botão) e cole quando abrir pelo ícone.
- A notificação usa o **som padrão** e **não fura o modo silencioso nem o Foco**. Se você usa Foco no trabalho, libere o app em **Ajustes > Foco > (seu foco) > Apps**.
- A notificação não tem botões. Você toca, o app abre na chamada e você responde lá.

No Android (Chrome) tudo funciona com o app fechado, com vibração.

## Colocar no ar (uma vez)

1. Crie uma conta gratuita em [dash.cloudflare.com](https://dash.cloudflare.com). Não pede cartão.
2. Instale e faça login:
   ```bash
   npm install
   npx wrangler login
   ```
3. Crie o banco e copie o `database_id` que aparecer para o `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create ta-podendo
   ```
4. Gere as chaves do push e guarde as duas num lugar seguro, como um gerenciador de senhas:
   ```bash
   npm run vapid
   ```
   - Ponha a **pública** no `.env` como `VITE_VAPID_PUBLIC_KEY=…`.
   - Ponha a **privada** no Worker: `npx wrangler secret put VAPID_PRIVATE_JWK` e cole o JSON quando ele pedir.
5. Publique:
   ```bash
   npm run deploy
   ```
   O comando mostra o endereço do app, algo como `https://ta-podendo.SEU-USUARIO.workers.dev`.
6. Crie a família e os links:
   ```bash
   npm run codigos -- criar --nome Enzo --url https://ta-podendo.SEU-USUARIO.workers.dev
   ```
   O script mostra o **link da família**, para mandar para todo mundo, e o **seu link de dono**, que fica só no seu celular.

## Instalar nos celulares

**Você (iPhone):**
1. Abra o link de dono no **Safari** e toque em **Copiar link**.
2. Toque em Compartilhar > **Adicionar à Tela de Início**.
3. Abra pelo ícone, cole o link e toque em **Ativar notificações**.
4. Se usa Foco, libere o app (veja acima).

**Família (Android):**
1. Abra o link da família no **Chrome**.
2. Digite o nome e toque em **Ativar notificações**.
3. Opcional: menu ⋮ > **Instalar app**, para ganhar um ícone.

O link da família também está na sua tela, em **Compartilhar link**.

## Desenvolvimento local

```bash
npm install
npm run vapid                       # chaves só para teste:
#   pública  -> .env.development.local   (VITE_VAPID_PUBLIC_KEY=…)
#   privada  -> .dev.vars                (VAPID_PRIVATE_JWK=…)
npm run dev:api                     # Worker + D1 local em http://localhost:8787
npm run codigos -- criar --nome Enzo --url http://localhost:5173 --local
npm run dev                         # app em http://localhost:5173 (encaminha /api para o Worker)
```

Abra o link de dono numa janela e o da família em outra (aba anônima) para testar o fluxo. Para rodar o cron na mão: `npx wrangler dev --test-scheduled` e abra `http://localhost:8787/cdn-cgi/handler/scheduled`.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | App em modo desenvolvimento |
| `npm run dev:api` | Worker e D1 locais |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript do app, do service worker e do Worker |
| `npm test` | Testes do domínio, do app e do servidor (SQLite em memória) |
| `npm run build` | Build de produção em `dist/` |
| `npm run deploy` | Build, migrações do D1 e publicação do Worker |
| `npm run vapid` | Gera chaves de push |
| `npm run codigos -- …` | Cria e troca códigos (veja abaixo) |

## CI/CD

Pelo GitHub Actions (`.github/workflows/`):

- **Em cada pull request** (`ci.yml`): lint, tipos, testes, build e uma conferência do Worker sem publicar (`wrangler deploy --dry-run`).
- **Em cada push na `main`** (`deploy.yml`): roda as mesmas verificações, aplica as migrações do D1 e publica o Worker. O job usa o environment `producao`, então dá para exigir aprovação manual em **Settings > Environments**.

Não há preview por PR: um preview usaria o mesmo banco de produção.

### Secrets e variáveis do GitHub

Em **Settings > Secrets and variables > Actions**:

| Tipo | Nome | Valor |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | Token da Cloudflare (veja abaixo) |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | ID da conta, que aparece em `npx wrangler whoami` |
| Variable | `VITE_VAPID_PUBLIC_KEY` | A chave pública do push. Ela vai para o navegador, então não é secreta. |

**Token da Cloudflare:** em [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens), crie um token a partir do modelo **Edit Cloudflare Workers** e adicione a permissão **Account > D1 > Edit**.

## Trocar os códigos

Se um link vazar:

```bash
# Novo link da família. O antigo para de funcionar e o histórico é apagado.
npm run codigos -- trocar-familia --familia CODIGO_ATUAL --url https://ta-podendo.SEU-USUARIO.workers.dev

# Novo link de dono. Os aparelhos de dono antigos param de receber chamadas.
npm run codigos -- trocar-dono --familia CODIGO --url https://ta-podendo.SEU-USUARIO.workers.dev
```

Depois de trocar, mande o link novo e abra o seu de novo no iPhone (colar o link no app basta).

## Fora da v1

- Status manual (livre ou ocupado)
- Alerta no computador
- Aviso quando acaba o "Daqui a X min"
- Editar os motivos pelo app
- Outras pessoas recebendo chamadas

## Licença

MIT. Veja [LICENSE](LICENSE).
