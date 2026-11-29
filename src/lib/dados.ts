import { useCallback, useEffect, useRef, useState } from "react";
import { STATUS_ABERTOS, type Chamada } from "../../shared/dominio";
import { api, ErroApi } from "./api";
import type { Identidade } from "./identidade";

/** Com alguma chamada aberta, atualiza rápido; sem nada acontecendo, devagar. */
const RAPIDO_MS = 3_000;
const DEVAGAR_MS = 15_000;

/**
 * Chamadas das últimas 24h, mais recentes primeiro.
 * Consulta a API enquanto a tela está visível, e de novo assim que o app volta para a frente.
 */
export function useChamadas(id: Identidade) {
  const [chamadas, setChamadas] = useState<Chamada[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atualizarAgora = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abertas = false;

    const ciclo = async () => {
      clearTimeout(timer);
      if (!vivo || document.visibilityState !== "visible") return;
      try {
        const { chamadas: lista } = await api.chamadas(id);
        if (!vivo) return;
        setChamadas(lista);
        setErro(null);
        abertas = lista.some((c) => STATUS_ABERTOS.includes(c.status));
      } catch (e) {
        if (!vivo) return;
        setErro(e instanceof ErroApi ? e.message : "Não deu para carregar as chamadas. Confira a internet.");
      }
      clearTimeout(timer);
      timer = setTimeout(ciclo, abertas ? RAPIDO_MS : DEVAGAR_MS);
    };

    const aoVoltar = () => {
      if (document.visibilityState === "visible") ciclo();
    };
    atualizarAgora.current = ciclo;
    ciclo();
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => {
      vivo = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [id]);

  /** Atualiza já, sem esperar a próxima consulta (depois de chamar, responder ou cancelar). */
  const atualizar = useCallback(() => atualizarAgora.current(), []);

  return { chamadas, erro, atualizar };
}

/** Re-renderiza a cada 30s, para "há 2 min" ficar certo. */
export function useRelogio(intervalo = 30_000) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervalo);
    return () => clearInterval(t);
  }, [intervalo]);
  return agora;
}
