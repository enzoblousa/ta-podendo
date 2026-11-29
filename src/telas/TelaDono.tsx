import { useEffect, useRef, useState } from "react";
import { STATUS_ABERTOS, type Chamada } from "../../shared/dominio";
import type { Sessao } from "../App";
import { Alerta } from "../components/Alerta";
import { AvisoNotificacoes } from "../components/AvisoNotificacoes";
import { Historico } from "../components/Historico";
import { Ilustracao } from "../components/Ilustracao";
import { api } from "../lib/api";
import { tituloDoMotivo } from "../lib/apresentacao";
import { useChamadas, useRelogio } from "../lib/dados";
import { haQuanto } from "../lib/tempo";

/** Id da chamada pedida pela URL (?chamada=) ou por um toque na notificação com o app já aberto. */
function useChamadaPedida() {
  const [pedida, setPedida] = useState<string | null>(() => new URLSearchParams(location.search).get("chamada"));

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const ouvir = (e: MessageEvent) => {
      const dados = e.data as { tipo?: string; url?: string } | undefined;
      if (dados?.tipo !== "abrir" || !dados.url) return;
      const id = new URL(dados.url, location.origin).searchParams.get("chamada");
      if (id) setPedida(id);
    };
    navigator.serviceWorker.addEventListener("message", ouvir);
    return () => navigator.serviceWorker.removeEventListener("message", ouvir);
  }, []);

  const limpar = () => {
    setPedida(null);
    if (location.search.includes("chamada=")) history.replaceState(null, "", location.pathname);
  };
  return [pedida, setPedida, limpar] as const;
}

/** Dois toques curtos, para quando a chamada chega com o app aberto. O navegador pode bloquear: tudo bem. */
function tocarCampainha() {
  try {
    const ctx = new AudioContext();
    [0, 0.22].forEach((inicio, i) => {
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      osc.frequency.value = i === 0 ? 880 : 660;
      vol.gain.setValueAtTime(0.0001, ctx.currentTime + inicio);
      vol.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + inicio + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + inicio + 0.2);
      osc.connect(vol).connect(ctx.destination);
      osc.start(ctx.currentTime + inicio);
      osc.stop(ctx.currentTime + inicio + 0.22);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    // sem áudio
  }
}

export function TelaDono({ sessao }: { sessao: Sessao }) {
  const { id, nomeDono } = sessao;
  const { chamadas, erro, atualizar } = useChamadas(id);
  const agora = useRelogio();
  const [pedida, setPedida, limparPedida] = useChamadaPedida();
  const conhecidas = useRef<Set<string> | null>(null);

  const abertas = (chamadas ?? []).filter((c) => STATUS_ABERTOS.includes(c.status));
  const alerta = pedida ? (chamadas?.find((c) => c.id === pedida) ?? null) : null;

  // Chamada nova com o app aberto: abre o alerta e toca.
  useEffect(() => {
    if (!chamadas) return;
    const ids = new Set(chamadas.map((c) => c.id));
    if (conhecidas.current) {
      const nova = chamadas.find((c) => c.status === "pendente" && !conhecidas.current!.has(c.id));
      if (nova && document.visibilityState === "visible") {
        setPedida(nova.id);
        tocarCampainha();
        navigator.vibrate?.([200, 100, 200]);
      }
    }
    conhecidas.current = ids;
  }, [chamadas, setPedida]);

  // Abriu o alerta: avisa quem chamou que você viu.
  useEffect(() => {
    if (alerta?.status === "pendente") api.marcarVista(id, alerta.id).then(atualizar, () => undefined);
  }, [alerta?.id, alerta?.status, id, atualizar]);

  // Número no ícone do app.
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (abertas.length > 0) nav.setAppBadge?.(abertas.length).catch(() => undefined);
    else nav.clearAppBadge?.().catch(() => undefined);
  }, [abertas.length]);

  if (alerta) {
    return (
      <Alerta
        chamada={alerta}
        agora={agora}
        onResponder={async (tipo, texto) => {
          await api.responder(id, alerta.id, tipo, texto);
          await atualizar();
        }}
        onFechar={limparPedida}
      />
    );
  }

  return (
    <main className="pagina">
      <AvisoNotificacoes id={id} papel="dono" nomeDono={nomeDono} />

      {abertas.length === 0 ? (
        <section className="vazio">
          <Ilustracao nome="porta" className="ilustracao ilustracao--grande" />
          <h1 className="titulo">Ninguém bateu na porta</h1>
          <p className="texto">Quando alguém da família chamar, a chamada aparece aqui e no seu celular.</p>
        </section>
      ) : (
        <section>
          <h1 className="titulo">{tituloPendentes(abertas)}</h1>
          <ul className="pendentes">
            {abertas.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={`pendente ${c.motivo === "urgente" ? "pendente--urgente" : ""}`}
                  onClick={() => setPedida(c.id)}
                >
                  <Ilustracao nome={c.motivo} className="pendente__desenho" />
                  <span className="pendente__meio">
                    <span className="pendente__motivo">{tituloDoMotivo(c)}</span>
                    <span className="pendente__quem">
                      {c.deNome}, {haQuanto(c.criadaEm, agora)}
                    </span>
                  </span>
                  <span className="pendente__acao">Responder</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}

      {chamadas && <Historico chamadas={chamadas.filter((c) => !STATUS_ABERTOS.includes(c.status))} mostrarQuem />}

      <ConvidarFamilia familia={id.familia} />
    </main>
  );
}

function tituloPendentes(abertas: Chamada[]) {
  const nomes = [...new Set(abertas.map((c) => c.deNome))];
  if (nomes.length === 1) return `${nomes[0]} bateu na porta`;
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]} bateram na porta`;
  return `${nomes.length} pessoas bateram na porta`;
}

function ConvidarFamilia({ familia }: { familia: string }) {
  const [copiado, setCopiado] = useState(false);
  const link = `${location.origin}/?f=${familia}`;
  return (
    <section className="convite" aria-labelledby="titulo-convite">
      <h2 className="subtitulo" id="titulo-convite">
        Link da família
      </h2>
      <p className="texto texto--pequeno">
        Mande este link para quem pode bater na sua porta. Não mande o seu link de dono, porque ele recebe as chamadas.
      </p>
      <button
        type="button"
        className="botao botao--secundario"
        onClick={async () => {
          const dados = { title: "Tá Podendo?", text: "Antes de bater na porta, chama por aqui:", url: link };
          try {
            if (navigator.share) await navigator.share(dados);
            else {
              await navigator.clipboard.writeText(link);
              setCopiado(true);
            }
          } catch {
            // compartilhamento cancelado
          }
        }}
      >
        {copiado ? "Link copiado" : "Compartilhar link"}
      </button>
    </section>
  );
}
