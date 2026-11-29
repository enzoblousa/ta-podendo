import { criarEnvioPush } from "./push";
import * as servico from "./servico";
import { ErroApi, type Banco, type Contexto } from "./servico";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Chave privada VAPID em JWK (secret: wrangler secret put VAPID_PRIVATE_JWK). */
  VAPID_PRIVATE_JWK: string;
  /** URL ou mailto de contato que vai no VAPID. Fica nos serviços de push da Apple e do Google. */
  CONTATO_PUSH: string;
}

function contexto(env: Env): Contexto {
  return {
    db: env.DB as unknown as Banco,
    push: criarEnvioPush(env.VAPID_PRIVATE_JWK, env.CONTATO_PUSH),
    agora: () => Date.now(),
    novoId: () => crypto.randomUUID(),
  };
}

type Operacao = (ctx: Contexto, dados: Record<string, unknown>) => Promise<unknown>;

const LEITURAS: Record<string, Operacao> = {
  "/api/familia": servico.familia,
  "/api/chamadas": servico.listar,
};

const ESCRITAS: Record<string, Operacao> = {
  "/api/entrar": servico.entrar,
  "/api/push": servico.salvarPush,
  "/api/chamar": servico.chamar,
  "/api/vista": servico.marcarVista,
  "/api/responder": servico.responder,
  "/api/cancelar": servico.cancelar,
};

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  try {
    let operacao: Operacao | undefined;
    let dados: Record<string, unknown>;
    if (request.method === "GET" && (operacao = LEITURAS[url.pathname])) {
      // Nas leituras, os códigos vão na query: ?f=família&d=dispositivo.
      dados = { familia: url.searchParams.get("f"), dispositivo: url.searchParams.get("d") };
    } else if (request.method === "POST" && (operacao = ESCRITAS[url.pathname])) {
      if (Number(request.headers.get("Content-Length") ?? 0) > 8192) throw new ErroApi(413, "Pedido grande demais.");
      const corpo: unknown = await request.json().catch(() => null);
      if (typeof corpo !== "object" || corpo === null) throw new ErroApi(400, "Pedido vazio.");
      dados = corpo as Record<string, unknown>;
    } else {
      return json({ erro: "Não encontrado." }, 404);
    }
    return json(await operacao(contexto(env), dados));
  } catch (erro) {
    if (erro instanceof ErroApi) return json({ erro: erro.message }, erro.status);
    console.error(erro);
    return json({ erro: "Erro no servidor. Tente de novo." }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return api(request, env, url);
    return env.ASSETS.fetch(request);
  },

  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(servico.lembretes(contexto(env)).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
