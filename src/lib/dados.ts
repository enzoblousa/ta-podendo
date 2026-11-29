import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { HISTORICO_MS, type Chamada } from "../../functions/src/dominio";
import { db } from "./firebase";

/** Chamadas das últimas 24h, mais recentes primeiro, ao vivo. */
export function useChamadas(familia: string) {
  const [chamadas, setChamadas] = useState<Chamada[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const desde = Date.now() - HISTORICO_MS;
    const q = query(
      collection(db, "familias", familia, "chamadas"),
      where("criadaEm", ">=", desde),
      orderBy("criadaEm", "desc"),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        setErro(null);
        // O TTL do Firestore pode demorar para apagar: filtra de novo aqui.
        const limite = Date.now() - HISTORICO_MS;
        setChamadas(snap.docs.map((d) => ({ ...(d.data() as Chamada), id: d.id })).filter((c) => c.criadaEm >= limite));
      },
      () => setErro("Não deu para carregar as chamadas. Confira a internet."),
    );
  }, [familia]);

  return { chamadas, erro };
}

export async function nomeDoDono(familia: string): Promise<string | null> {
  const snap = await getDoc(doc(db, "familias", familia));
  return snap.exists() ? String(snap.get("nomeDono")) : null;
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
