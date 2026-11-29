import type { Chamada, Motivo, TipoResposta } from "../../shared/dominio";
import type { Identidade } from "./identidade";

/** Erro que a API explicou: a mensagem já está pronta para a tela. */
export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

async function pedir<T>(caminho: string, corpo?: Record<string, unknown>): Promise<T> {
  const resposta = await fetch(caminho, {
    method: corpo ? "POST" : "GET",
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: "no-store",
  });
  const dados = (await resposta.json().catch(() => null)) as (T & { erro?: string }) | null;
  if (!resposta.ok) throw new ErroApi(resposta.status, dados?.erro ?? "Algo deu errado. Tente de novo.");
  return dados as T;
}

const q = (id: Identidade) => `f=${encodeURIComponent(id.familia)}&d=${encodeURIComponent(id.dispositivo)}`;
const base = (id: Identidade) => ({ familia: id.familia, dispositivo: id.dispositivo });

export const api = {
  familia: (familia: string) => pedir<{ nomeDono: string }>(`/api/familia?f=${encodeURIComponent(familia)}`),
  chamadas: (id: Identidade) => pedir<{ chamadas: Chamada[] }>(`/api/chamadas?${q(id)}`),
  entrar: (id: Identidade, nome?: string) =>
    pedir<{ nomeDono: string; papel: "familia" | "dono"; nome: string }>("/api/entrar", {
      ...base(id),
      ...(nome ? { nome } : {}),
      ...(id.dono ? { dono: id.dono } : {}),
    }),
  salvarPush: (id: Identidade, inscricao: PushSubscriptionJSON) => pedir("/api/push", { ...base(id), inscricao }),
  chamar: (id: Identidade, motivo: Motivo, texto: string | null) =>
    pedir<{ id: string }>("/api/chamar", { ...base(id), motivo, texto }),
  marcarVista: (id: Identidade, chamada: string) => pedir("/api/vista", { familia: id.familia, dono: id.dono, chamada }),
  responder: (id: Identidade, chamada: string, tipo: TipoResposta, texto: string | null) =>
    pedir("/api/responder", { familia: id.familia, dono: id.dono, chamada, tipo, texto }),
  cancelar: (id: Identidade, chamada: string) => pedir("/api/cancelar", { ...base(id), chamada }),
};

/** Mensagem de erro para mostrar na tela. */
export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroApi) return erro.message;
  if (!navigator.onLine) return "Sem internet. Conecte e tente de novo.";
  return "Sem conexão com o servidor. Confira a internet e tente de novo.";
}
