import { buildPushHTTPRequest } from "@pushforge/builder";
import type { EnviarPush } from "./servico";

/**
 * Web Push padrão (VAPID + criptografia aes128gcm) direto para o serviço do navegador:
 * Apple no iPhone, Google no Android. Sem intermediário.
 */
export function criarEnvioPush(chavePrivadaJwk: string, contato: string): EnviarPush {
  return async (inscricao, aviso) => {
    const { endpoint, headers, body } = await buildPushHTTPRequest({
      privateJWK: chavePrivadaJwk,
      subscription: inscricao,
      message: {
        payload: { titulo: aviso.titulo, corpo: aviso.corpo, url: aviso.url, tag: aviso.tag, motivo: aviso.motivo ?? "" },
        adminContact: contato,
        options: { ttl: 900, urgency: "high" },
      },
    });
    const resposta = await fetch(endpoint, { method: "POST", headers, body });
    if (resposta.status === 404 || resposta.status === 410) return "expirada";
    if (!resposta.ok) {
      console.warn("push recusado", resposta.status, await resposta.text().catch(() => ""));
      return "falhou";
    }
    return "ok";
  };
}
