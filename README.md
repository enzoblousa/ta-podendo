# Tá Podendo?

Bata na porta sem bater na porta.

Um PWA para quem trabalha em casa. Em vez de bater na porta do escritório ou gritar seu nome, a família abre o app, escolhe o motivo e aperta **Bater na porta**. Seu celular toca, você vê quem chamou e por quê, e responde com um toque. A resposta chega no celular de quem chamou.

## Por quê

Em home office, a família não tem como saber se você está numa reunião ou só lendo e-mail. Cada interrupção custa caro quando você está concentrado. E dizer "agora não" pela porta fechada também não é legal. O Tá Podendo? troca a batida por uma pergunta que você responde quando der.

## Como funciona

```mermaid
sequenceDiagram
    participant F as Familiar (Android)
    participant S as Firebase
    participant D as Você (iPhone)
    F->>S: Bater na porta (motivo + texto opcional)
    S-->>D: Push: "Mãe bateu na porta"
    D->>S: Abre a chamada (Visto)
    S-->>F: Acompanhamento: Visto
    D->>S: Responde (Disponível, Ocupado, Daqui a 10/30 min ou mensagem)
    S-->>F: Push: "Enzo respondeu"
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

```mermaid
flowchart LR
    subgraph Celulares
        A[App React PWA<br/>service worker]
    end
    subgraph Firebase [Firebase, plano Blaze, southamerica-east1]
        H[Hosting]
        CF[Cloud Functions<br/>entrar, chamar, responder,<br/>marcarVista, cancelar, salvarToken]
        L[Função agendada<br/>lembretes, a cada 1 min]
        FS[(Firestore<br/>TTL de 24h)]
        M[Cloud Messaging]
    end
    A -- carrega --> H
    A -- lê ao vivo --> FS
    A -- toda escrita --> CF
    CF --> FS
    L --> FS
    CF -- push --> M
    L -- push --> M
    M -- web push --> A
```

- **O app não escreve no Firestore.** Toda escrita passa pelas Cloud Functions, que conferem os códigos. As regras do Firestore só deixam ler as chamadas de quem sabe o código da família, porque o código faz parte do caminho (`familias/{codigo}/chamadas`). Os tokens de push e o código de dono não podem ser lidos por ninguém.
- **O push é só "data".** O service worker (`src/sw.ts`) monta a notificação. No iPhone, isso é obrigatório: todo push precisa mostrar uma notificação.
- **O domínio é compartilhado.** `functions/src/dominio.ts` tem os motivos, as respostas e as regras de lembrete, usados pelo app e pelas functions. A lógica de lembretes é pura e testada.

```
src/                    app React (Vite + TypeScript)
  telas/                Entrada, BoasVindas, TelaFamilia, TelaDono
  components/           Placa (a plaquinha), Alerta, Ilustracao (desenhos), Historico…
  lib/                  firebase, api, push, identidade (localStorage), dados (Firestore ao vivo)
  sw.ts                 service worker: cache offline + push
functions/src/          Cloud Functions + domínio compartilhado
tests/rules/            testes das regras do Firestore (emulador)
scripts/codigos.mjs     cria e troca os códigos de acesso
```

## Limitações do iPhone

O app é um PWA, não um app nativo. No iPhone isso traz limites:

- Precisa do **iOS 16.4 ou mais novo**, e o app tem que estar **na Tela de Início**. Pelo Safari comum, não chega notificação.
- O app instalado **não compartilha dados com o Safari**. Por isso, antes de instalar, copie seu link (o app mostra o botão) e cole quando abrir pelo ícone.
- A notificação usa o **som padrão** e **não fura o modo silencioso nem o Foco**. Se você usa Foco no trabalho, libere o app em **Ajustes > Foco > (seu foco) > Apps**.
- A notificação não tem botões. Você toca, o app abre na chamada e você responde lá.

No Android (Chrome) tudo funciona com o app fechado, com vibração.

## Configurar o Firebase (uma vez)

1. Crie um projeto em [console.firebase.google.com](https://console.firebase.google.com).
2. **Mude para o plano Blaze.** As Cloud Functions exigem o Blaze. O uso de uma família fica dentro da cota gratuita, mas crie um alerta de orçamento para não ter surpresa: no [Google Cloud Console](https://console.cloud.google.com/billing), abra **Faturamento > Orçamentos e alertas** e crie um orçamento de US$ 1 com alertas em 50%, 90% e 100%.
3. Em **Firestore Database**, crie o banco em modo produção, na região **`southamerica-east1` (São Paulo)**. A região não pode ser trocada depois.
4. Em **Configurações do projeto > Seus apps**, adicione um app **Web** e copie a configuração.
5. Em **Configurações do projeto > Cloud Messaging > Certificados push da Web**, gere um par de chaves e copie a chave pública (VAPID).
6. Copie `.env.example` para `.env` e preencha com os valores dos passos 4 e 5.
7. Troque `SEU-PROJETO-ID` no `.firebaserc` pelo ID do projeto.
8. Instale as ferramentas e faça o primeiro deploy:
   ```bash
   npm install && npm install --prefix functions
   npx firebase login
   npm run build
   npx firebase deploy
   ```
   O deploy também aplica as regras, os índices e a política de TTL de 24h do Firestore (campo `expiraEm`, em `firestore.indexes.json`).
9. Crie a família e os links:
   ```bash
   gcloud auth application-default login   # credenciais para o script
   npm run codigos -- criar --nome Enzo --url https://SEU-PROJETO.web.app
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
npm install && npm install --prefix functions
cp .env.example .env            # deixe VITE_USAR_EMULADORES=true
npm --prefix functions run build
npm run emuladores              # Firestore + Functions + UI em http://localhost:4000
# em outro terminal:
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run codigos -- criar --nome Enzo --url http://localhost:5173 --projeto demo-ta-podendo
npm run dev
```

O push não funciona nos emuladores, mas todo o resto funciona. Abra o link de dono numa janela e o da família em outra (aba anônima) para testar o fluxo.

Os emuladores precisam de Java 11 ou mais novo.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | App em modo desenvolvimento |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript do app e das functions |
| `npm test` | Testes unitários (app e regras de lembrete) |
| `npm run test:rules` | Testes das regras do Firestore, no emulador |
| `npm run build` | Build de produção em `dist/` |
| `npm run codigos -- …` | Cria e troca códigos (veja abaixo) |

## CI/CD

Pelo GitHub Actions (`.github/workflows/`):

- **Em cada pull request** (`ci.yml`): lint, tipos, testes unitários, testes das regras no emulador e build. Se tudo passar, publica um **preview** num canal temporário do Firebase Hosting (expira em 7 dias) e comenta o link no PR.
- **Em cada push na `main`** (`deploy.yml`): roda as mesmas verificações e faz o deploy completo (Hosting, Functions, regras, índices e TTL). O job usa o environment `producao`, então dá para exigir aprovação manual em **Settings > Environments**.

### Secrets e variáveis do GitHub

Em **Settings > Secrets and variables > Actions**:

| Tipo | Nome | Valor |
| --- | --- | --- |
| Secret | `FIREBASE_SERVICE_ACCOUNT` | JSON da conta de serviço (veja abaixo) |
| Variable | `FIREBASE_PROJECT_ID` | ID do projeto |
| Variable | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | Os mesmos valores do `.env`. Eles ficam no navegador de qualquer jeito, então não são secretos. |

**Conta de serviço:** o jeito mais rápido é rodar `npx firebase init hosting:github`, que cria a conta com as permissões de Hosting e grava o secret. Para o deploy completo, adicione a essa conta, no [IAM do Google Cloud](https://console.cloud.google.com/iam-admin/iam), os papéis:
- Cloud Functions Admin
- Cloud Scheduler Admin
- Service Account User
- Firebase Rules Admin
- Cloud Datastore Index Admin
- Artifact Registry Administrator
- Cloud Build Editor
- Service Usage Consumer

## Trocar os códigos

Se um link vazar:

```bash
# Novo link da família. O antigo para de funcionar e o histórico é apagado.
npm run codigos -- trocar-familia --familia CODIGO_ATUAL --url https://SEU-PROJETO.web.app

# Novo link de dono. Os aparelhos de dono antigos param de receber chamadas.
npm run codigos -- trocar-dono --familia CODIGO --url https://SEU-PROJETO.web.app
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
