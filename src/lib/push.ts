import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { api } from "./api";
import { app, VAPID_KEY } from "./firebase";
import type { Identidade } from "./identidade";

export const ehIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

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
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !(await isSupported())) {
    return "sem-suporte";
  }
  if (Notification.permission === "denied") return "negado";
  if (Notification.permission === "granted") return "ativo";
  return "perguntar";
}

/** Pede permissão (precisa vir de um toque) e registra o token no servidor. */
export async function ativarPush(id: Identidade): Promise<EstadoPush> {
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return permissao === "denied" ? "negado" : "perguntar";
  await registrarToken(id);
  return "ativo";
}

/** Atualiza o token a cada abertura: o FCM pode trocá-lo sem avisar. */
export async function registrarToken(id: Identidade) {
  if (!VAPID_KEY || Notification.permission !== "granted") return;
  const registro = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registro });
  if (token) await api.salvarToken(id, token);
}
