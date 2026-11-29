import { api } from "./api";
import type { Identidade } from "./identidade";

const CHAVE_PUBLICA: string | undefined = import.meta.env.VITE_VAPID_PUBLIC_KEY || undefined;

export const ehIphone =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const estaInstalado =
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export type EstadoPush =
  | "precisa-instalar" // iPhone fora da Tela de Início: push não existe
  | "sem-suporte"
  | "perguntar"
  | "negado"
  | "ativo";

export async function estadoPush(): Promise<EstadoPush> {
  if (ehIphone && !estaInstalado) return "precisa-instalar";
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window) || !CHAVE_PUBLICA) {
    return "sem-suporte";
  }
  if (Notification.permission === "denied") return "negado";
  if (Notification.permission === "granted") return "ativo";
  return "perguntar";
}

/** Pede permissão (precisa vir de um toque) e registra a inscrição no servidor. */
export async function ativarPush(id: Identidade): Promise<EstadoPush> {
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return permissao === "denied" ? "negado" : "perguntar";
  await registrarPush(id);
  return "ativo";
}

/** Garante a inscrição e manda para o servidor a cada abertura: o navegador pode trocá-la sem avisar. */
export async function registrarPush(id: Identidade) {
  if (!CHAVE_PUBLICA || !("serviceWorker" in navigator) || Notification.permission !== "granted") return;
  const registro = await navigator.serviceWorker.ready;
  const inscricao =
    (await registro.pushManager.getSubscription()) ??
    (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: CHAVE_PUBLICA }));
  await api.salvarPush(id, inscricao.toJSON());
}
