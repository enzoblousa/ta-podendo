import { FirebaseError } from "firebase/app";
import { httpsCallable } from "firebase/functions";
import type { Motivo, TipoResposta } from "../../functions/src/dominio";
import { functions } from "./firebase";
import type { Identidade } from "./identidade";

function chamarFuncao<E, S = { ok: true }>(nome: string) {
  const fn = httpsCallable<E, S>(functions, nome);
  return async (dados: E) => (await fn(dados)).data;
}

const fns = {
  entrar: chamarFuncao<
    { familia: string; dispositivo: string; nome?: string; dono?: string },
    { nomeDono: string; papel: "familia" | "dono"; nome: string }
  >("entrar"),
  salvarToken: chamarFuncao<{ familia: string; dispositivo: string; token: string }>("salvarToken"),
  chamar: chamarFuncao<{ familia: string; dispositivo: string; motivo: Motivo; texto: string | null }, { id: string }>(
    "chamar",
  ),
  marcarVista: chamarFuncao<{ familia: string; dono: string; chamada: string }>("marcarVista"),
  responder: chamarFuncao<{ familia: string; dono: string; chamada: string; tipo: TipoResposta; texto: string | null }>(
    "responder",
  ),
  cancelar: chamarFuncao<{ familia: string; dispositivo: string; chamada: string }>("cancelar"),
};

export const api = {
  entrar: (id: Identidade, nome?: string) =>
    fns.entrar({
      familia: id.familia,
      dispositivo: id.dispositivo,
      ...(nome ? { nome } : {}),
      ...(id.dono ? { dono: id.dono } : {}),
    }),
  salvarToken: (id: Identidade, token: string) =>
    fns.salvarToken({ familia: id.familia, dispositivo: id.dispositivo, token }),
  chamar: (id: Identidade, motivo: Motivo, texto: string | null) =>
    fns.chamar({ familia: id.familia, dispositivo: id.dispositivo, motivo, texto }),
  marcarVista: (id: Identidade, chamada: string) =>
    fns.marcarVista({ familia: id.familia, dono: id.dono ?? "", chamada }),
  responder: (id: Identidade, chamada: string, tipo: TipoResposta, texto: string | null) =>
    fns.responder({ familia: id.familia, dono: id.dono ?? "", chamada, tipo, texto }),
  cancelar: (id: Identidade, chamada: string) =>
    fns.cancelar({ familia: id.familia, dispositivo: id.dispositivo, chamada }),
};

/** Mensagem de erro para mostrar na tela. */
export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof FirebaseError) {
    if (erro.code === "functions/unavailable" || erro.code === "functions/internal") {
      return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    }
    if (erro.message) return erro.message;
  }
  if (!navigator.onLine) return "Sem internet. Conecte e tente de novo.";
  return "Algo deu errado. Tente de novo.";
}
